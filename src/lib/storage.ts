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
const ACTIVE_KEY = "whot-active-room";

export function saveCreds(code: string, creds: StoredCreds) {
  localStorage.setItem(credKey(code), JSON.stringify(creds));
  localStorage.setItem(ACTIVE_KEY, code.toUpperCase());
  window.dispatchEvent(new Event(EVENT));
}

export function clearCreds(code: string) {
  localStorage.removeItem(credKey(code));
  if (localStorage.getItem(ACTIVE_KEY) === code.toUpperCase()) localStorage.removeItem(ACTIVE_KEY);
  window.dispatchEvent(new Event(EVENT));
}

/** Credentials for the room the user was most recently playing in, for resuming. */
export function activeRoomCreds(): { code: string } & StoredCreds | null {
  const code = localStorage.getItem(ACTIVE_KEY);
  if (!code) return null;
  const raw = localStorage.getItem(credKey(code));
  if (!raw) return null;
  return { code, ...(JSON.parse(raw) as StoredCreds) };
}

export function useCreds(code: string): StoredCreds | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(credKey(code)),
    () => null,
  );
  return raw ? (JSON.parse(raw) as StoredCreds) : null;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? "Request failed");
  return data as T;
}
