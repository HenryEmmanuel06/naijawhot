"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { chooseBotAction, type Difficulty } from "@/lib/whot/bot";
import { applyAction, currentPlayer, isActive, newGame, nextRound, toView } from "@/lib/whot/engine";
import type { GameAction, GameState, TableTheme, Variant } from "@/lib/whot/types";
import { usePlayerName } from "@/lib/storage";
import GameTable from "./GameTable";
import { btn, Choice, Logo, Panel, Screen, ThemeChoice, VariantChoice } from "./Shell";

const BOT_NAMES = ["Musa", "Tunde", "Chioma"];
const ME = "me";

export default function ComputerGame() {
  const router = useRouter();
  const [name] = usePlayerName();
  const [opponents, setOpponents] = useState(1);
  const [difficulty, setDifficulty] = useState<Difficulty>("hard");
  const [variant, setVariant] = useState<Variant>("check");
  const [theme, setTheme] = useState<TableTheme>("wood");
  const [game, setGame] = useState<GameState | null>(null);

  const start = () =>
    setGame(
      newGame(
        [
          { id: ME, name: name || "You" },
          ...BOT_NAMES.slice(0, opponents).map((n, i) => ({ id: `bot-${i}`, name: n, isBot: true })),
        ],
        variant,
        theme,
      ),
    );

  useEffect(() => {
    if (!game || game.winnerId || game.roundOver || !currentPlayer(game).isBot) return;
    const delay = isActive(game, ME) ? 1000 : 650;
    const t = setTimeout(() => {
      setGame((g) => (g && !g.roundOver ? applyAction(g, currentPlayer(g).id, chooseBotAction(g, difficulty)) : g));
    }, delay);
    return () => clearTimeout(t);
  }, [game, difficulty]);

  const act = (action: GameAction) => {
    if (!game) return;
    try {
      setGame(applyAction(game, ME, action));
    } catch {
      /* invalid move — ignore */
    }
  };

  if (!game) {
    return (
      <Screen back>
        <Logo />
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
          <VariantChoice value={variant} onChange={setVariant} tournament={opponents > 1} />
          <ThemeChoice value={theme} onChange={setTheme} />
          <Choice
            label="Difficulty"
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: "easy", label: "Easy" },
              { value: "hard", label: "Hard" },
            ]}
          />
          <button onClick={start} className={btn.primary}>
            Start Game
          </button>
        </Panel>
      </Screen>
    );
  }

  return (
    <GameTable
      view={toView(game, ME)}
      onPlay={(cardId, requestShape) => act({ type: "play", cardId, requestShape })}
      onDraw={() => act({ type: "draw" })}
      onNextRound={() => setGame((g) => (g?.roundOver && !g.winnerId ? nextRound(g) : g))}
      onLeave={() => router.push("/")}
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
