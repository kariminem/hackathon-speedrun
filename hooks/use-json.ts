"use client";

import { useCallback, useEffect, useState } from "react";

type State<T> = { key: string | null; data: T | null; error: string | null };

/**
 * Tiny data-fetching hook: const { data, error, loading, reload } = useJson<T>("/api/mock-data").
 * Keeps the previous data while a new URL loads; `loading` is derived, not stored.
 */
export function useJson<T>(url: string | null) {
  const [nonce, setNonce] = useState(0);
  const key = url ? `${url}#${nonce}` : null;
  const [state, setState] = useState<State<T>>({ key: null, data: null, error: null });

  useEffect(() => {
    if (!url || !key) return;
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
        setState({ key, data: body as T, error: null });
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setState((s) => ({ key, data: s.data, error: err instanceof Error ? err.message : String(err) }));
      });
    return () => ctrl.abort();
  }, [url, key]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return {
    data: state.data,
    error: state.key === key ? state.error : null,
    loading: !!key && state.key !== key,
    reload,
  };
}

/** POST JSON and return the parsed body, throwing a readable error on failure. */
export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}
