"use client";

import { useEffect, useRef, useState } from "react";
import { GROUP_HEX, SHOP_COST, SPACES, type Space } from "@/lib/poly/board";
import { canBuild, JAIL_FINE, LAST_STOP, rentOf } from "@/lib/poly/engine";
import type { PolyAction, PolyView } from "@/lib/poly/types";
import { installAudioUnlock, say, sfx, useSoundEnabled } from "@/lib/sound";
import { KICK_AFTER_SECONDS } from "@/lib/whot/types";
import { BusyButton } from "./Btn";
import { Modal, WifiOff } from "./GameTable";
import { THEME_CLASS } from "./Shell";

const TOKEN = ["bg-rose-500", "bg-sky-500", "bg-emerald-500", "bg-violet-500"];
const DICE_FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

interface Props {
  view: PolyView;
  onAction: (a: PolyAction) => void;
  onLeave: () => void;
  onChat?: () => void;
  busy?: boolean;
  error?: string;
  extras?: React.ReactNode;
  gameOverActions?: React.ReactNode;
  offline?: Record<string, number>;
  selfOffline?: boolean;
}

/** Board index -> grid position (8x8 grid, spaces on the perimeter). */
function cellOf(i: number): { row: number; col: number; side: "b" | "l" | "t" | "r" } {
  if (i <= 7) return { row: 7, col: 7 - i, side: "b" };
  if (i <= 14) return { row: 14 - i, col: 0, side: "l" };
  if (i <= 21) return { row: 0, col: i - 14, side: "t" };
  return { row: i - 21, col: 7, side: "r" };
}

function usePolySounds(view: PolyView, enabled: boolean) {
  const prev = useRef<PolyView | null>(null);
  useEffect(() => installAudioUnlock(), []);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!p || !enabled || view.seq === p.seq) return;
    const nameOf = (id: string) => (id === view.you ? "You" : (view.players.find((x) => x.id === id)?.name ?? "Player"));
    const lines: string[] = [];
    if (view.dice && view.dice !== p.dice) sfx.card();
    if (view.card && view.card !== p.card) sfx.shuffle();
    const busted = view.eliminated.filter((id) => !p.eliminated.includes(id));
    if (busted.length) {
      sfx.lose();
      lines.push(`${nameOf(busted[0])} is out!`);
    }
    if (view.winnerId && !p.winnerId) {
      (view.winnerId === view.you ? sfx.win : sfx.lose)();
      lines.push(view.winnerId === view.you ? "You win!" : `${nameOf(view.winnerId)} wins!`);
    } else if (view.turnPlayerId === view.you && p.turnPlayerId !== view.you) {
      setTimeout(sfx.turn, 300);
    }
    say(lines);
  }, [view, enabled]);
}

function SpaceCell({
  i,
  side,
  tokens,
  shops,
  groupOwned,
}: {
  i: number;
  side: "b" | "l" | "t" | "r";
  tokens: { id: string; name: string; color: string; out: boolean }[];
  shops: number;
  groupOwned: boolean;
}) {
  const sp: Space = SPACES[i];
  const band = sp.group ? (
    <span
      style={{ background: GROUP_HEX[sp.group] }}
      className={`relative shrink-0 ${side === "l" || side === "r" ? "w-[22%] h-full" : "h-[22%] w-full"} border-b border-black/20 ${groupOwned ? "ring-2 ring-inset ring-white/70" : ""}`}
    >
      {shops > 0 && (
        <span className={`absolute flex gap-px ${side === "l" || side === "r" ? "flex-col inset-y-0 justify-center left-1/2 -translate-x-1/2" : "inset-x-0 justify-center top-1/2 -translate-y-1/2"}`}>
          {Array.from({ length: shops }, (_, n) => (
            <span key={n} className="bg-[#0d7a3f] border border-white rounded-[1px]" style={{ width: "calc(var(--cell) * 0.12)", height: "calc(var(--cell) * 0.12)" }} />
          ))}
        </span>
      )}
    </span>
  ) : null;
  const label =
    sp.kind === "go"
      ? "GO →"
      : sp.kind === "jail"
        ? "KIRIKIRI"
        : sp.kind === "parking"
          ? "FREE PARKING"
          : sp.kind === "gotojail"
            ? "GO TO KIRI"
            : sp.name;
  const sub =
    sp.kind === "property"
      ? `₦${sp.price}`
      : sp.kind === "tax"
        ? `Pay ₦${sp.amount}`
        : sp.kind === "surprise"
          ? "?"
          : sp.kind === "blessing"
            ? "☆"
            : sp.kind === "go"
              ? `+₦200`
              : sp.kind === "jail"
                ? "Just visiting"
                : "";
  return (
    <>
      {band}
      <div className="flex-1 flex flex-col items-center justify-center text-center leading-tight overflow-hidden px-px">
        <span className="font-bold text-stone-800 w-full truncate" style={{ fontSize: "calc(var(--cell) * 0.16)" }}>
          {label}
        </span>
        <span className="text-stone-600" style={{ fontSize: "calc(var(--cell) * 0.14)" }}>
          {sub}
        </span>
        <span className="flex gap-[2px] mt-[2px] items-end pb-[4%]">
          {tokens.map((p) => (
            <span
              key={p.id}
              className={`rounded-full border border-white text-white font-bold flex items-center justify-center ${p.color} ${p.out ? "opacity-40" : ""}`}
              style={{ width: "calc(var(--cell) * 0.24)", height: "calc(var(--cell) * 0.24)", fontSize: "calc(var(--cell) * 0.15)" }}
            >
              {p.name[0]?.toUpperCase()}
            </span>
          ))}
        </span>
      </div>
    </>
  );
}

export default function PolyTable({ view, onAction, onLeave, onChat, busy, error, extras, gameOverActions, offline = {}, selfOffline }: Props) {
  const [soundOn, toggleSound] = useSoundEnabled();
  usePolySounds(view, soundOn);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [building, setBuilding] = useState(false);
  const me = view.players.find((p) => p.id === view.you);
  const myTurn = view.turnPlayerId === view.you && !view.winnerId;
  const watching = !me || me.out;
  const nameOf = (id: string | null) => (id === view.you ? "You" : (view.players.find((p) => p.id === id)?.name ?? ""));
  const idxOf = (id: string) => view.players.findIndex((p) => p.id === id);
  const pendingSpace = view.pendingBuy != null ? SPACES[view.pendingBuy] : null;
  const offlineNow = Object.entries(offline).filter(([id, s]) => !view.eliminated.includes(id) && s >= 15);
  const turnName = view.turnPlayerId ? nameOf(view.turnPlayerId) : "";
  const status = view.winnerId
    ? "Game over"
    : myTurn
      ? me?.inJail
        ? "You are in Kirikiri"
        : view.phase === "roll"
          ? "Your turn – roll!"
          : view.phase === "buy"
            ? `Buy ${pendingSpace?.name}?`
            : "End your turn"
      : `${turnName}'s turn`;

  const boardStyle = {
    "--board": "min(96vw, calc(100dvh - 300px), 620px)",
    "--cell": "calc(var(--board) / 8)",
  } as React.CSSProperties;

  const act = (a: PolyAction) => !busy && myTurn && onAction(a);
  const buildable = new Set(myTurn ? SPACES.map((_, i) => i).filter((i) => canBuild(view, view.you, i) && (me?.cash ?? 0) >= SHOP_COST[SPACES[i].group ?? "brown"]) : []);
  const laps = Math.max(0, ...view.players.filter((p) => !p.out).map((p) => p.laps));

  return (
    <div className={`${THEME_CLASS[view.theme ?? "wood"]} relative min-h-dvh w-full overflow-hidden flex flex-col items-center gap-2 pb-3`} style={boardStyle}>
      <div className="w-full flex items-center justify-between gap-2 px-3 pt-3">
        <button onClick={() => setConfirmLeave(true)} className="px-3 py-1.5 rounded-full bg-black/35 text-white text-sm font-semibold border border-white/30 shrink-0" aria-label="Leave">
          ←<span className="hidden sm:inline"> Leave</span>
        </button>
        <div className="flex gap-1.5 overflow-x-auto min-w-0">
          {view.players.map((p, i) => (
            <div
              key={p.id}
              className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border-2 shrink-0 ${view.turnPlayerId === p.id ? "bg-amber-50 border-gold animate-glow" : "bg-black/35 border-white/20 text-white"} ${p.out ? "opacity-50 line-through" : ""}`}
            >
              <span className={`w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center ${TOKEN[i % 4]}`}>{p.name[0]?.toUpperCase()}</span>
              <span className={`text-xs font-semibold max-w-16 truncate ${view.turnPlayerId === p.id ? "text-stone-800" : ""}`}>{p.id === view.you ? "You" : p.name}</span>
              {(offline[p.id] ?? 0) >= 15 && !p.out && (
                <span className="text-red-400" title="Connection issue">
                  <WifiOff />
                </span>
              )}
              <span className={`text-sm font-bold ${view.turnPlayerId === p.id ? "text-maroon" : "text-gold"}`}>₦{p.cash}</span>
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 shrink-0">
          {onChat && (
            <button
              onClick={onChat}
              aria-label="Quick chat"
              className="w-9 h-9 rounded-full border-2 border-white shadow flex items-center justify-center text-white bg-gradient-to-b from-emerald-400 to-emerald-600"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
                <path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
              </svg>
            </button>
          )}
          <button
            onClick={toggleSound}
            aria-label={soundOn ? "Mute sounds" : "Turn sounds on"}
            className={`w-9 h-9 rounded-full border-2 border-white shadow flex items-center justify-center text-white ${soundOn ? "bg-gradient-to-b from-orange-400 to-orange-600" : "bg-stone-500"}`}
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
              {soundOn ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
            </svg>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap justify-center items-center gap-2 px-3 text-xs">
        <span className={`px-3 py-1 rounded-full font-bold ${myTurn ? "bg-gold text-maroon-dark" : "bg-black/35 text-white"}`}>{status}</span>
        <span className="px-3 py-1 rounded-full bg-black/35 text-white font-semibold">Lap {Math.min(laps, LAST_STOP)}/{LAST_STOP}</span>
        {offlineNow.map(([id, s]) => (
          <span
            key={id}
            className={`px-3 py-1 rounded-full font-semibold border ${s >= KICK_AFTER_SECONDS ? "bg-red-700 text-white border-red-400" : "bg-black/40 text-amber-200 border-amber-400/50"}`}
          >
            {s >= KICK_AFTER_SECONDS ? `Kicking ${nameOf(id)} out…` : `${nameOf(id)}: internet issue – kicking out in ${KICK_AFTER_SECONDS - s}s`}
          </span>
        ))}
        {selfOffline && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-700/80 text-white font-semibold border border-red-400 animate-pulse">
            <WifiOff /> No connection – reconnecting…
          </span>
        )}
      </div>

      <div className="p-1 rounded-lg bg-[#1d4d3a] shadow-2xl" style={{ width: "calc(var(--board) + 8px)" }}>
        <div className="grid gap-0" style={{ gridTemplateColumns: "repeat(8, minmax(0, 1fr))", gridTemplateRows: "repeat(8, minmax(0, 1fr))", width: "var(--board)", height: "var(--board)" }}>
          {SPACES.map((_, i) => {
            const { side } = cellOf(i);
            const oid = view.owners[i];
            const canShop = buildable.has(i);
            return (
              <div
                key={i}
                onClick={() => canShop && building && act({ type: "build", space: i })}
                role={canShop && building ? "button" : undefined}
                className={`relative overflow-hidden border border-[#9db89f] bg-[#cde6d0] flex ${side === "l" ? "flex-row-reverse" : side === "r" ? "flex-row" : side === "t" ? "flex-col-reverse" : "flex-col"} ${view.pendingBuy === i ? "ring-4 ring-inset ring-gold animate-glow" : ""} ${canShop && building ? "ring-2 ring-inset ring-emerald-500 cursor-pointer" : ""} ${i === 0 || i === 7 || i === 14 || i === 21 ? "bg-[#b9d4bc]" : ""}`}
                style={{ gridRow: cellOf(i).row + 1, gridColumn: cellOf(i).col + 1 }}
                title={SPACES[i].name}
              >
                <SpaceCell
                  i={i}
                  side={side}
                  tokens={view.players.filter((p) => p.pos === i).map((p) => ({ id: p.id, name: p.name, color: TOKEN[idxOf(p.id) % 4], out: p.out }))}
                  shops={view.shops[i] ?? 0}
                  groupOwned={!!oid && SPACES[i].group != null && rentOf(view, i) > (SPACES[i].rent ?? 0)}
                />
                {oid && <span className={`absolute bottom-0 left-0 right-0 h-1.5 ${TOKEN[idxOf(oid) % 4]}`} />}
              </div>
            );
          })}
          <div
            className="relative bg-[#cde6d0] flex flex-col items-center justify-center gap-2 p-3 overflow-hidden"
            style={{ gridRow: "2 / 8", gridColumn: "2 / 8" }}
          >
            <h1 className="font-bold text-outline tracking-tight text-center" style={{ fontSize: "calc(var(--board) * 0.07)" }}>
              <span className="text-white">Naija</span> <span className="text-gold">Poly</span>
            </h1>
            {view.dice && (
              <div className="flex gap-2 text-stone-800" style={{ fontSize: "calc(var(--board) * 0.09)", lineHeight: 1 }}>
                <span>{DICE_FACES[view.dice[0]]}</span>
                <span>{DICE_FACES[view.dice[1]]}</span>
              </div>
            )}
            {view.card && (
              <p className={`text-center font-bold rounded-lg px-2 py-1 ${view.card.deck === "surprise" ? "bg-orange-100 text-orange-800" : "bg-amber-100 text-amber-800"}`} style={{ fontSize: "calc(var(--board) * 0.026)" }}>
                {view.card.deck === "surprise" ? "SURPRISE" : "BLESSING"}: {view.card.text}
              </p>
            )}
            <div className="flex flex-col items-center gap-0.5 overflow-hidden" style={{ fontSize: "calc(var(--board) * 0.024)" }}>
              {view.log.slice(-4).map((line, i) => (
                <p key={`${view.seq}-${i}`} className={`text-center ${i === view.log.slice(-4).length - 1 ? "font-semibold text-stone-800" : "text-stone-500"}`}>
                  {line}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>

      {error && <p className="text-xs font-semibold text-red-200 text-outline px-3">{error}</p>}

      {!view.winnerId && !watching && (
        <div className="flex flex-wrap justify-center gap-2 px-3">
          {myTurn && view.phase === "roll" && (
            <>
              <button onClick={() => act({ type: "roll" })} disabled={busy} className="px-8 py-3 rounded-2xl bg-gold text-maroon-dark text-lg font-bold shadow-[0_4px_0_#b38f0e] active:translate-y-1 active:shadow-none disabled:opacity-50">
                {busy ? "…" : me?.inJail ? "Roll for doubles" : "Roll dice"}
              </button>
              {me?.inJail && me.cash >= JAIL_FINE && (
                <button onClick={() => act({ type: "jailPay" })} disabled={busy} className="px-5 py-3 rounded-2xl bg-sky-500 text-white font-bold shadow-[0_4px_0_#0369a1] disabled:opacity-50">
                  Pay ₦{JAIL_FINE} &amp; roll
                </button>
              )}
              {me?.inJail && me.jailFree > 0 && (
                <button onClick={() => act({ type: "jailCard" })} disabled={busy} className="px-5 py-3 rounded-2xl bg-emerald-500 text-white font-bold disabled:opacity-50">
                  Use free card
                </button>
              )}
            </>
          )}
          {myTurn && view.phase === "buy" && pendingSpace && (
            <>
              <button
                onClick={() => act({ type: "buy" })}
                disabled={busy || (me?.cash ?? 0) < (pendingSpace.price ?? 0)}
                className="px-6 py-3 rounded-2xl bg-gold text-maroon-dark text-lg font-bold shadow-[0_4px_0_#b38f0e] disabled:opacity-50"
              >
                Buy {pendingSpace.name} ₦{pendingSpace.price}
              </button>
              <button onClick={() => act({ type: "skip" })} disabled={busy} className="px-5 py-3 rounded-2xl bg-stone-200 text-stone-800 font-bold disabled:opacity-50">
                Skip
              </button>
            </>
          )}
          {myTurn && view.phase === "done" && (
            <button onClick={() => act({ type: "end" })} disabled={busy} className="px-8 py-3 rounded-2xl bg-maroon text-white text-lg font-bold shadow-[0_4px_0_#5e1013] active:translate-y-1 active:shadow-none disabled:opacity-50">
              {busy ? "…" : "End turn"}
            </button>
          )}
          {myTurn && buildable.size > 0 && (
            <button
              onClick={() => setBuilding((b) => !b)}
              className={`px-5 py-3 rounded-2xl font-bold ${building ? "bg-emerald-500 text-white" : "bg-stone-200 text-stone-800"}`}
            >
              {building ? "Tap a property – or Done" : "Build shops"}
            </button>
          )}
          {!myTurn && <p className="text-sm text-amber-100 text-outline self-center">{watching ? "You are watching this game" : `Waiting for ${turnName}…`}</p>}
        </div>
      )}
      {watching && !view.winnerId && <p className="text-sm text-amber-100 text-outline">You are watching this game</p>}

      {extras}

      {confirmLeave && (
        <Modal>
          <h2 className="text-2xl font-bold mb-1">Leave this game?</h2>
          {!watching && !view.winnerId && <p className="text-sm text-stone-600 mb-4">Leaving counts as bankruptcy – your properties go back to the bank.</p>}
          <div className="flex gap-3 justify-center mt-3">
            <button onClick={() => setConfirmLeave(false)} className="px-5 py-2 rounded-xl bg-stone-200 font-semibold">
              Stay
            </button>
            <BusyButton onClick={onLeave} className="px-5 py-2 rounded-xl bg-maroon text-white font-semibold">
              Leave
            </BusyButton>
          </div>
        </Modal>
      )}

      {view.winnerId && (
        <Modal>
          <h2 className="text-3xl font-bold mb-1">{view.winnerId === view.you ? "You won!" : `${nameOf(view.winnerId)} won`}</h2>
          <p className="text-stone-600 mb-3">Last player standing takes Lagos!</p>
          <ol className="mb-4 text-left bg-amber-100 rounded-xl p-3 text-sm">
            {[...view.players]
              .sort((a, b) => Number(a.out) - Number(b.out) || b.cash - a.cash)
              .map((p, i) => (
                <li key={p.id} className="flex justify-between py-0.5">
                  <span className={i === 0 ? "font-bold" : ""}>
                    <span className="inline-block w-6 font-bold text-maroon">{i + 1}.</span>
                    {nameOf(p.id)}
                    {p.out && " (out)"}
                  </span>
                  <span className="font-bold">₦{p.cash}</span>
                </li>
              ))}
          </ol>
          <div className="flex flex-wrap gap-3 justify-center">{gameOverActions}</div>
        </Modal>
      )}
    </div>
  );
}
