#!/usr/bin/env node
/**
 * Local WebSocket echo server for testing the realtime audio pipe without any API.
 *   npm run ws:echo            -> ws://localhost:8787
 *   PORT=9000 DELAY_MS=500 npm run ws:echo
 *
 * Binary frames (PCM16) are echoed back after DELAY_MS, so you hear yourself with a delay
 * (use headphones!). JSON text frames are echoed with { type: "echo", ... }.
 * Swap the URL in the Voice page for the real speech-to-speech endpoint at the hackathon.
 */
import { WebSocketServer } from "ws";

const port = Number(process.env.PORT ?? 8787);
const delay = Number(process.env.DELAY_MS ?? 300);
const wss = new WebSocketServer({ port });

wss.on("connection", (socket, req) => {
  let frames = 0;
  let bytes = 0;
  console.log(`[ws-echo] client connected from ${req.socket.remoteAddress}`);
  socket.send(JSON.stringify({ type: "hello", message: "echo server ready", delayMs: delay }));
  const stats = setInterval(() => {
    if (frames) console.log(`[ws-echo] ${frames} frames / ${(bytes / 1024).toFixed(1)} KiB in the last 5s`);
    frames = 0;
    bytes = 0;
  }, 5000);

  socket.on("message", (data, isBinary) => {
    if (isBinary) {
      frames++;
      bytes += data.length;
      setTimeout(() => socket.readyState === socket.OPEN && socket.send(data, { binary: true }), delay);
      return;
    }
    let payload;
    try {
      payload = JSON.parse(data.toString());
    } catch {
      payload = { text: data.toString() };
    }
    socket.send(JSON.stringify({ type: "echo", received: payload, at: Date.now() }));
  });
  socket.on("close", () => {
    clearInterval(stats);
    console.log("[ws-echo] client disconnected");
  });
});

wss.on("listening", () => console.log(`[ws-echo] listening on ws://localhost:${port} (echo delay ${delay} ms)`));
