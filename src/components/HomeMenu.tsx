"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Credentials, GameKind } from "@/lib/rooms";
import { api, saveCreds, usePlayerName } from "@/lib/storage";
import ResumeBanner from "./ResumeBanner";
import { btn, NameInput, Panel } from "./Shell";

const BASE: Record<GameKind, string> = { whot: "", words: "/words" };

const RULES = [
  ["1", "Hold On – you continue playing (go market if you can't)"],
  ["2", "Pick Two – next player picks 2, or defends with a 2 to cancel it"],
  ["5", "Pick Three – next player picks 3, or defends with a 5 to cancel it"],
  ["8", "Suspension – the next player's turn is skipped"],
  ["14", "General Market – everyone else picks 1"],
  ["20", "Whot – play on anything and request a shape"],
];

export default function HomeMenu({ kind = "whot" }: { kind?: GameKind }) {
  const router = useRouter();
  const [name, setName] = usePlayerName();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showRules, setShowRules] = useState(false);

  // Re-enable the button when the user comes back here after leaving a match.
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    window.addEventListener("focus", reset);
    return () => {
      window.removeEventListener("pageshow", reset);
      window.removeEventListener("focus", reset);
    };
  }, []);

  const quickPlay = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const c = await api<Credentials>("/api/quickplay", { name: name || "Player", kind });
      saveCreds(c.code, { playerId: c.playerId, token: c.token });
      router.push(`/room/${c.code}`);
      setTimeout(() => setBusy(false), 3000);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Panel>
      <ResumeBanner />
      <NameInput value={name} onChange={setName} />
      <button onClick={quickPlay} disabled={busy} className={btn.gold}>
        {busy ? "Finding a match…" : "Quick Play"}
      </button>
      <Link href={`${BASE[kind]}/computer`} className={`${btn.primary} text-center`}>
        Play vs Computer
      </Link>
      <Link href={`${BASE[kind]}/multiplayer`} className={`${btn.sky} text-center`}>
        Multiplayer
      </Link>
      {error && <p className="text-red-700 text-sm text-center">{error}</p>}
      <Link
        href={kind === "whot" ? "/words" : "/"}
        className="w-full py-3 rounded-2xl bg-emerald-600 text-white font-bold text-center shadow-[0_4px_0_#065f46] active:translate-y-1 active:shadow-none transition"
      >
        {kind === "whot" ? "Play Naija Words (word game) →" : "← Back to Naija Whot"}
      </Link>
      <button onClick={() => setShowRules((v) => !v)} className="text-sm font-semibold text-maroon underline">
        {showRules ? "Hide rules" : "How to play"}
      </button>
      {showRules && kind === "words" && (
        <div className="text-sm text-stone-700 flex flex-col gap-1.5">
          <p>Everyone gets 7 tiles. Take turns making words on the board, crossword style – every word formed must be in the dictionary.</p>
          <p>The first word must cover the centre star. After that, new words must connect to tiles already on the board.</p>
          <p>
            <b className="text-[#d9473f]">TW</b> triple word · <b className="text-[#c76b61]">DW</b> double word ·{" "}
            <b className="text-[#2f7fc1]">TL</b> triple letter · <b className="text-[#4f93bf]">DL</b> double letter. Premium squares only
            count the turn they are covered.
          </p>
          <p>Use all 7 tiles in one turn for a 50-point bingo. Blank tiles can be any letter but score 0.</p>
          <p>Instead of playing you can swap tiles (if 7+ are left in the bag) or pass.</p>
          <p>
            The game ends when someone uses their last tile after the bag is empty (they gain everyone else&apos;s leftover tile points), or
            after six scoreless turns in a row. Leftover tiles are subtracted from each score.
          </p>
          <p>Tap a tile on your rack, then tap a square to place it. Tap a placed tile to take it back. On a computer you can drag tiles too.</p>
        </div>
      )}
      {showRules && kind === "whot" && (
        <div className="text-sm text-stone-700 flex flex-col gap-1.5">
          <p>Match the top card by shape or number. Emptying your hand is called checking up. Card counts add up the numbers on your cards (stars count double).</p>
          <p>
            <b>Till someone checks:</b> when a player checks up, everyone else counts – the highest count is out.
          </p>
          <p>
            <b>Highest number out:</b> players who check up are safe; when the market finishes, the highest count is out.
          </p>
          <p>Players who are out keep watching. Rounds continue until one player is left.</p>
          {RULES.map(([n, t]) => (
            <p key={n}>
              <span className="inline-block w-8 font-bold text-maroon">{n}</span>
              {t}
            </p>
          ))}
        </div>
      )}
    </Panel>
  );
}
