"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Credentials, GameKind } from "@/lib/rooms";
import { api, saveCreds, usePlayerName } from "@/lib/storage";
import { BusyLink, Spinner } from "./Btn";
import ResumeBanner from "./ResumeBanner";
import { btn, NameInput, Panel } from "./Shell";

const BASE: Record<GameKind, string> = { whot: "", words: "/words", poly: "/poly" };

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
  const pathname = usePathname();
  const [name, setName] = usePlayerName();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showRules, setShowRules] = useState(false);
  const [polyMode, setPolyMode] = useState<"quick" | "normal">("quick");

  // Clear the spinner as soon as navigation happens (the menu can stay mounted in the router cache).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setBusy(false);
  }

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
      const c = await api<Credentials>("/api/quickplay", { name: name || "Player", kind, mode: polyMode });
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
      {kind === "poly" && (
        <div className="grid grid-cols-2 gap-2">
          {(["quick", "normal"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setPolyMode(m)}
              className={`py-2 rounded-xl font-bold border-2 text-sm ${polyMode === m ? "bg-maroon text-white border-maroon" : "bg-white text-stone-600 border-stone-300"}`}
            >
              {m === "quick" ? "Quick" : "Normal"}
            </button>
          ))}
        </div>
      )}
      <button onClick={quickPlay} disabled={busy} className={btn.gold}>
        {busy ? (
          <span className="inline-flex items-center justify-center gap-2">
            <Spinner className="w-4 h-4" /> Finding a match…
          </span>
        ) : (
          "Quick Play"
        )}
      </button>
      <BusyLink href={`${BASE[kind]}/computer`} className={`${btn.primary} text-center`}>
        Play vs Computer
      </BusyLink>
      <BusyLink href={`${BASE[kind]}/multiplayer`} className={`${btn.sky} text-center`}>
        Multiplayer
      </BusyLink>
      {error && <p className="text-red-700 text-sm text-center">{error}</p>}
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
          <p>Tap a tile on your rack, then tap a square to place it. Tap a placed tile to take it back.</p>
          <p>To arrange your rack, tap two tiles to swap them – or drag a tile onto another one. Shuffle mixes them randomly.</p>
        </div>
      )}
      {showRules && kind === "poly" && (
        <div className="text-sm text-stone-700 flex flex-col gap-1.5">
          <p>Roll the dice, move around Lagos and beyond, and buy every property you can. Last player with cash wins.</p>
          <p>Unowned property can be bought for its price – or sent to auction where everyone bids. Landing on someone else&apos;s property costs you rent.</p>
          <p>Own every property in a colour set and rent doubles – then build shops on it for much more (build evenly across the set).</p>
          <p>Roll doubles to roll again – but three doubles in a row lands you in Kirikiri!</p>
          <p>
            <b>Surprise</b> and <b>Blessing</b> cards move you, pay you, cost you – or send you to Kirikiri. In Kirikiri you can pay ₦50, use a free card, or try to roll doubles (3 attempts max).
          </p>
          <p>Short on cash? Mortgage a property for half its price – it collects no rent until you unmortgage it (pay the mortgage +10%).</p>
          <p>If you can&apos;t pay, you&apos;re bankrupt and out – owed properties go to your creditor, the rest return to the bank.</p>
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
