"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { choosePolyAction, polyActor } from "@/lib/poly/bot";
import { applyPolyAction, newPolyGame, toPolyView } from "@/lib/poly/engine";
import type { PolyAction, PolyState } from "@/lib/poly/types";
import { usePlayerName } from "@/lib/storage";
import type { TableTheme } from "@/lib/whot/types";
import PolyTable from "./PolyTable";
import { btn, Choice, Panel, PolyLogo, Screen, ThemeChoice } from "./Shell";

const BOT_NAMES = ["Musa", "Tunde", "Chioma"];
const ME = "me";

export default function PolyComputer() {
  const router = useRouter();
  const [name] = usePlayerName();
  const [opponents, setOpponents] = useState(1);
  const [theme, setTheme] = useState<TableTheme>("wood");
  const [mode, setMode] = useState<"quick" | "normal">("quick");
  const [game, setGame] = useState<PolyState | null>(null);

  const start = () =>
    setGame(
      newPolyGame(
        [
          { id: ME, name: name || "You" },
          ...BOT_NAMES.slice(0, opponents).map((n, i) => ({ id: `bot-${i}`, name: n, isBot: true })),
        ],
        theme,
        mode,
      ),
    );

  // Bot steps: each action (roll, buy/skip, bid/fold, build, end) is one action with a small delay.
  useEffect(() => {
    if (!game || game.winnerId || !polyActor(game).isBot) return;
    const t = setTimeout(() => {
      setGame((g) => (g && !g.winnerId && polyActor(g).isBot ? applyPolyAction(g, polyActor(g).id, choosePolyAction(g)) : g));
    }, 800);
    return () => clearTimeout(t);
  }, [game]);

  const act = (a: PolyAction) => {
    if (!game) return;
    try {
      setGame(applyPolyAction(game, ME, a));
    } catch {
      /* invalid move — ignore */
    }
  };

  if (!game) {
    return (
      <Screen back>
        <PolyLogo />
        <Panel>
          <h2 className="text-2xl font-bold text-center">Play vs Computer</h2>
          <Choice
            label="Opponents"
            value={opponents}
            onChange={setOpponents}
            options={[
              { value: 1, label: "1" },
              { value: 2, label: "2" },
              { value: 3, label: "3" },
            ]}
          />
          <Choice
            label="Rules"
            value={mode}
            onChange={setMode}
            options={[
              { value: "quick" as const, label: "Quick – richest wins" },
              { value: "normal" as const, label: "Normal – till bankruptcies" },
            ]}
          />
          <ThemeChoice value={theme} onChange={setTheme} />
          <button onClick={start} className={btn.primary}>
            Start Game
          </button>
        </Panel>
      </Screen>
    );
  }

  return (
    <PolyTable
      view={toPolyView(game, ME)}
      onAction={act}
      onLeave={() => {
        setGame(null);
        router.push("/poly");
      }}
      gameOverActions={
        <>
          <button onClick={start} className={`${btn.primary} w-auto! px-6`}>
            Play again
          </button>
          <button onClick={() => setGame(null)} className={`${btn.ghost} w-auto! px-6`}>
            Change setup
          </button>
        </>
      }
    />
  );
}
