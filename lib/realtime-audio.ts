"use client";

/**
 * Real-time audio plumbing for speech-to-speech / voice-agent APIs over WebSocket.
 *
 *   startMicPcm({ sampleRate: 16000, frameMs: 20, onFrame })  mic -> Int16 PCM frames
 *   new PcmPlayer(24000).enqueue(int16)                         gapless playback, .interrupt() for barge-in
 *   int16ToBase64 / base64ToInt16                               for JSON-based protocols
 *
 * Most realtime voice APIs want 16 kHz or 24 kHz mono PCM16 little-endian, sent either as
 * binary frames or base64 inside JSON. Match their docs in components/voice/realtime-panel.tsx.
 */

const WORKLET_SRC = `
class PcmCapture extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("pcm-capture", PcmCapture);
`;

type AudioContextCtor = typeof AudioContext;
const getAudioContext = (): AudioContextCtor =>
  window.AudioContext ?? (window as unknown as { webkitAudioContext: AudioContextCtor }).webkitAudioContext;

/** Linear-interpolation resampler + Float32 -> Int16 conversion. */
function resampleToInt16(input: Float32Array, fromRate: number, toRate: number): Int16Array {
  const ratio = fromRate / toRate;
  const outLen = Math.floor(input.length / ratio);
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const s = input[i0] + (input[i1] - input[i0]) * (pos - i0);
    const c = Math.max(-1, Math.min(1, s));
    out[i] = c < 0 ? c * 0x8000 : c * 0x7fff;
  }
  return out;
}

export type MicPcmHandle = { stop: () => void; sampleRate: number; level: () => number };

export async function startMicPcm(opts: {
  sampleRate?: number;
  frameMs?: number;
  onFrame: (pcm: Int16Array) => void;
}): Promise<MicPcmHandle> {
  const target = opts.sampleRate ?? 16000;
  const frameSamples = Math.round((target * (opts.frameMs ?? 20)) / 1000);
  if (!window.isSecureContext) throw new Error("Microphone needs HTTPS or localhost.");

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const Ctx = getAudioContext();
  const ctx = new Ctx(); // native rate (44.1/48 kHz); we resample ourselves for Safari/Firefox safety
  await ctx.resume();
  const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);

  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "pcm-capture");
  // Keep the graph pulling without making the mic audible.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(node);
  node.connect(mute).connect(ctx.destination);

  let pending = new Int16Array(0);
  let lastLevel = 0;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const chunk = e.data;
    let sum = 0;
    for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
    lastLevel = Math.min(1, Math.sqrt(sum / chunk.length) * 3);

    const pcm = resampleToInt16(chunk, ctx.sampleRate, target);
    const merged = new Int16Array(pending.length + pcm.length);
    merged.set(pending);
    merged.set(pcm, pending.length);
    let offset = 0;
    while (merged.length - offset >= frameSamples) {
      opts.onFrame(merged.slice(offset, offset + frameSamples));
      offset += frameSamples;
    }
    pending = merged.slice(offset);
  };

  return {
    sampleRate: target,
    level: () => lastLevel,
    stop: () => {
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
    },
  };
}

/** Gapless PCM16 playback queue. Call interrupt() when the user starts talking (barge-in). */
export class PcmPlayer {
  private ctx: AudioContext;
  private nextTime = 0;
  private sources = new Set<AudioBufferSourceNode>();
  constructor(private sampleRate = 24000) {
    const Ctx = getAudioContext();
    this.ctx = new Ctx();
  }
  async resume() {
    await this.ctx.resume();
  }
  enqueue(pcm: Int16Array) {
    if (!pcm.length) return;
    const buffer = this.ctx.createBuffer(1, pcm.length, this.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) data[i] = pcm[i] / 0x8000;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.ctx.destination);
    const startAt = Math.max(this.ctx.currentTime + 0.02, this.nextTime);
    src.start(startAt);
    this.nextTime = startAt + buffer.duration;
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
  }
  get bufferedMs() {
    return Math.max(0, (this.nextTime - this.ctx.currentTime) * 1000);
  }
  interrupt() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources.clear();
    this.nextTime = 0;
  }
  close() {
    this.interrupt();
    this.ctx.close().catch(() => {});
  }
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToInt16(b64: string): Int16Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}
