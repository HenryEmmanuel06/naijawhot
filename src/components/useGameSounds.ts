"use client";

import { useEffect, useRef } from "react";
import { installAudioUnlock, say, sfx } from "@/lib/sound";
import { soundEvents } from "@/lib/whot/callouts";
import type { GameView } from "@/lib/whot/types";

/** Plays sound effects and voice call-outs by comparing each new view with the previous one. */
export function useGameSounds(view: GameView, enabled: boolean) {
  const prevRef = useRef<GameView | null>(null);

  useEffect(() => installAudioUnlock(), []);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = view;
    if (!prev || !enabled) return;
    const { effects, drawn, lines } = soundEvents(prev, view);
    for (const e of effects) {
      if (e === "turn") setTimeout(sfx.turn, 300);
      else if (e === "draw") sfx.draw(drawn);
      else sfx[e]();
    }
    say(lines);
  }, [view, enabled]);
}
