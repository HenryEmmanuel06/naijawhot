"use client";

import { useSyncExternalStore } from "react";

const NAME_KEY = "whot-name";
const EVENT = "whot-storage";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function usePlayerName() {
  const name = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(NAME_KEY) ?? "",
    () => "",
  );
  const setName = (v: string) => {
    localStorage.setItem(NAME_KEY, v.slice(0, 16));
    window.dispatchEvent(new Event(EVENT));
  };
  return [name, setName] as const;
}

export interface StoredCreds {
  playerId: string;
  token: string;
}

const credKey = (code: string) => `whot-room-${code.toUpperCase()}`;

export function saveCreds(code: string, creds: StoredCreds) {
  localStorage.setItem(credKey(code), JSON.stringify(creds));
  window.dispatchEvent(new Event(EVENT));
}

export function clearCreds(code: string) {
  localStorage.removeItem(credKey(code));
  window.dispatchEvent(new Event(EVENT));
}

export function useCreds(code: string): StoredCreds | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(credKey(code)),
    () => null,
  );
  return raw ? (JSON.parse(raw) as StoredCreds) : null;
}

export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data as T;
}
