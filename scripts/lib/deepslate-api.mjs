/** Small helper for Deepslate's REST API, plus the settings every script shares. */
try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local yet: practice mode */
}

export const env = (k) => process.env[k]?.trim() || undefined;
export const APP_URL = (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
export const API_URL = (env("DEEPSLATE_BASE_URL") ?? "https://app.deepslate.eu").replace(/\/$/, "");

const REQUIRED = ["DEEPSLATE_API_KEY", "DEEPSLATE_VENDOR_ID", "DEEPSLATE_ORGANIZATION_ID"];
export const missingKeys = REQUIRED.filter((k) => !env(k));
/** AI_PROVIDER=mock is the offline switch for the whole app, even with keys set. */
export const forcedPractice = env("AI_PROVIDER")?.toLowerCase() === "mock";
export const live = missingKeys.length === 0 && !forcedPractice;

const EXPLAIN = {
  401: "Deepslate did not accept the key. Check DEEPSLATE_API_KEY (no spaces, not expired).",
  403: "The key may not do this. Check its permissions in the Deepslate dashboard.",
  404: "Not found. Check DEEPSLATE_VENDOR_ID and DEEPSLATE_ORGANIZATION_ID.",
};

/** Call the REST API below your organization, for example deepslate("GET", "/voices"). */
export async function deepslate(method, path, body) {
  const base = `${API_URL}/api/v1/vendors/${env("DEEPSLATE_VENDOR_ID")}/organizations/${env("DEEPSLATE_ORGANIZATION_ID")}`;
  const res = await fetch(path.startsWith("/api/") ? API_URL + path : base + path, {
    method,
    headers: {
      authorization: `Bearer ${env("DEEPSLATE_API_KEY")}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${EXPLAIN[res.status] ?? text.slice(0, 300)} (HTTP ${res.status})`);
  return text ? JSON.parse(text) : {};
}

/** Voices that Deepslate hosts. ElevenLabs voices need your own ElevenLabs key, so they are left out. */
export async function hostedVoices() {
  const { data = [] } = await deepslate("GET", "/voices?size=100&status=READY");
  return data.filter((v) => v.type === "INTERNAL" && !v.draft);
}

/** DEEPSLATE_VOICE_ID wins. Otherwise the first hosted voice in the right language, else any. */
export async function pickVoice(language) {
  const fixed = env("DEEPSLATE_VOICE_ID");
  if (fixed) return { id: fixed, name: "from .env.local" };
  const voices = await hostedVoices();
  const v = voices.find((x) => x.locale?.toLowerCase().startsWith(language)) ?? voices[0];
  return v ? { id: v.realtimeVoiceId, name: `${v.name} (${v.locale})` } : null;
}

export async function loadScenarios() {
  const res = await fetch(`${APP_URL}/api/scenarios`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${APP_URL}/api/scenarios answered HTTP ${res.status}`);
  return res.json();
}
