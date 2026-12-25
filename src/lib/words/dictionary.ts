"use client";

import { useEffect, useState } from "react";
import { Trie } from "./bot";

let dictPromise: Promise<Set<string>> | null = null;
let triePromise: Promise<Trie> | null = null;

export function loadDictionary() {
  dictPromise ??= fetch("/words.txt")
    .then((r) => {
      if (!r.ok) throw new Error("Could not load the dictionary");
      return r.text();
    })
    .then((t) => new Set(t.toUpperCase().split(/\r?\n/).filter(Boolean)))
    .catch((e) => {
      dictPromise = null;
      throw e;
    });
  return dictPromise;
}

/** The move-finding trie for computer opponents (built on first use). */
export function loadTrie() {
  triePromise ??= loadDictionary().then((d) => new Trie(d));
  return triePromise;
}

/** Dictionary for live move previews; null while it's downloading (or when disabled). */
export function useDictionary(enabled = true) {
  const [dict, setDict] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadDictionary()
      .then((d) => alive && setDict(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);
  return enabled ? dict : null;
}
