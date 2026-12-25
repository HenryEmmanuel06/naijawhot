"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { usePlayerName } from "@/lib/storage";
import type { TableTheme } from "@/lib/whot/types";
import { chooseWordsMove, type Trie, type WordsDifficulty } from "@/lib/words/bot";
import { loadTrie, useDictionary } from "@/lib/words/dictionary";
import { applyWordsAction, currentWordsPlayer, newWordsGame, toWordsView } from "@/lib/words/engine";
import type { WordsAction, WordsState } from "@/lib/words/types";
import { btn, Choice, Panel, Screen, ThemeChoice, WordsLogo } from "./Shell";
import WordsTable from "./WordsTable";

const BOT_NAMES = ["Musa", "Tunde", "Chioma"];
const ME = "me";

export default function WordsComputer() {
  const router = useRouter();
  const [name] = usePlayerName();
  const [opponents, setOpponents] = useState(1);
  const [difficulty, setDifficulty] = useState<WordsDifficulty>("hard");
  const [theme, setTheme] = useState<TableTheme>("wood");
  const [game, setGame] = useState<WordsState | null>(null);
  const [trie, setTrie] = useState<Trie | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const dict = useDictionary();

  useEffect(() => {
    loadTrie()
      .then(setTrie)
      .catch((e) => setLoadError((e as Error).message));
  }, []);

  const start = () => {
    setError("");
    setGame(
      newWordsGame(
        [
          { id: ME, name: name || "You" },
          ...BOT_NAMES.slice(0, opponents).map((n, i) => ({ id: `bot-${i}`, name: n, isBot: true })),
        ],
        theme,
      ),
    );
  };

  // Bot turns: give the UI a moment to show "thinking…", then find and play the move.
  useEffect(() => {
    if (!game || game.over || !trie || !currentWordsPlayer(game).isBot) return;
    const t = setTimeout(() => {
      const id = currentWordsPlayer(game).id;
      const isWord = (w: string) => trie.has(w);
      try {
        setGame(applyWordsAction(game, id, chooseWordsMove(game, trie, difficulty), isWord));
      } catch {
        setGame(applyWordsAction(game, id, { type: "pass" }, isWord));
      }
    }, 900);
    return () => clearTimeout(t);
  }, [game, trie, difficulty]);

  const act = (a: WordsAction) => {
    if (!game || !trie) return;
    try {
      setGame(applyWordsAction(game, ME, a, (w) => trie.has(w)));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!game) {
    return (
      <Screen back>
        <WordsLogo />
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
            label="Difficulty"
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: "easy", label: "Easy" },
              { value: "hard", label: "Hard" },
            ]}
          />
          <ThemeChoice value={theme} onChange={setTheme} />
          {loadError && <p className="text-red-700 text-sm text-center">{loadError}</p>}
          <button onClick={start} disabled={!trie} className={btn.primary}>
            {trie ? "Start Game" : "Loading dictionary…"}
          </button>
        </Panel>
      </Screen>
    );
  }

  return (
    <WordsTable
      view={toWordsView(game, ME)}
      dict={dict}
      error={error}
      onAction={act}
      onLeave={() => router.push("/words")}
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
