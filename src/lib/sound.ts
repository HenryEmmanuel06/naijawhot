"use client";

import { useSyncExternalStore } from "react";

const KEY = "whot-sound";
const EVENT = "whot-sound-change";

let ctx: AudioContext | null = null;
let unlocked = false;

function audio() {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Browsers (especially iOS) only allow audio after a user gesture – unlock on the first tap. */
export function installAudioUnlock() {
  if (typeof window === "undefined" || unlocked) return;
  const unlock = () => {
    unlocked = true;
    audio();
    if ("speechSynthesis" in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
    window.removeEventListener("pointerdown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.2) {
  const a = audio();
  const t = a.currentTime + at;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(at: number, dur: number, freq: number, vol = 0.4, sweepTo?: number) {
  const a = audio();
  const t = a.currentTime + at;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freq, t);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(a.destination);
  src.start(t);
}

export const sfx = {
  card() {
    noise(0, 0.07, 2600, 0.6);
    tone(170, 0, 0.06, "triangle", 0.15);
  },
  draw(count = 1) {
    for (let i = 0; i < Math.min(count, 3); i++) noise(i * 0.13, 0.12, 900, 0.35, 3500);
  },
  shuffle() {
    for (let i = 0; i < 6; i++) noise(i * 0.06, 0.05, 2000 + i * 200, 0.3);
  },
  turn() {
    tone(880, 0.05, 0.25, "sine", 0.15);
    tone(1320, 0.12, 0.3, "sine", 0.1);
  },
  /** Cash register when money moves – bright on gain, dull on spending. */
  cash(gain: boolean) {
    if (gain) {
      tone(988, 0, 0.1, "triangle", 0.15);
      tone(1319, 0.08, 0.12, "triangle", 0.18);
      tone(1760, 0.18, 0.2, "sine", 0.14);
    } else {
      tone(330, 0, 0.12, "square", 0.1);
      tone(247, 0.09, 0.14, "square", 0.08);
      tone(165, 0.2, 0.18, "triangle", 0.12);
    }
  },
  special() {
    tone(660, 0, 0.12, "square", 0.06);
    tone(990, 0.08, 0.15, "square", 0.06);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.35, "triangle", 0.2));
  },
  lose() {
    [440, 370, 294, 220].forEach((f, i) => tone(f, i * 0.16, 0.35, "sawtooth", 0.07));
  },
};

function pickVoice() {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "en-NG") ??
    voices.find((v) => v.lang === "en-GB") ??
    voices.find((v) => v.lang.startsWith("en"))
  );
}

/** Speak call-outs in order, dropping anything still queued from earlier moves. */
export function say(lines: string[]) {
  if (!lines.length || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const voice = pickVoice();
  for (const line of lines) {
    const u = new SpeechSynthesisUtterance(line);
    if (voice) u.voice = voice;
    u.rate = 1.05;
    u.pitch = 1.05;
    synth.speak(u);
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSoundEnabled() {
  const on = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY) !== "off",
    () => true,
  );
  const toggle = () => {
    localStorage.setItem(KEY, on ? "off" : "on");
    if (on && "speechSynthesis" in window) window.speechSynthesis.cancel();
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, toggle] as const;
}
