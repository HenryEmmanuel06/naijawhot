"use client";

import { useEffect, useRef, useState } from "react";
import { BOARD_SIZE, GO, GROUP_HEX, GROUPS, JAIL, RAILROAD_RENT, SHOP_COST, SHOP_RENT, SPACES, UTILITY_MULT, type Space } from "@/lib/poly/board";
import { canBuild, canSell, JAIL_FINE, LAST_STOP, MIN_BID, ownsGroup, PURCHASABLE as IS_BUYABLE_IDX, rentOf } from "@/lib/poly/engine";
import type { PolyAction, PolyView } from "@/lib/poly/types";
import { installAudioUnlock, say, sfx, useSoundEnabled } from "@/lib/sound";
import { KICK_AFTER_SECONDS } from "@/lib/whot/types";
import { BusyButton } from "./Btn";
import { Modal, WifiOff } from "./GameTable";
import { THEME_CLASS } from "./Shell";

const TOKEN_HEX = ["#e11d48", "#0284c7", "#059669", "#7c3aed"];
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [27, 27],
    [73, 73],
  ],
  3: [
    [24, 24],
    [50, 50],
    [76, 76],
  ],
  4: [
    [30, 30],
    [70, 30],
    [30, 70],
    [70, 70],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [30, 24],
    [30, 50],
    [30, 76],
    [70, 24],
    [70, 50],
    [70, 76],
  ],
};

/** A ₦ coin that flies from one board cell to another (rent, trades, salary). */
function FlyCoin({ from, to }: { from: number; to: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)));
    return () => cancelAnimationFrame(r);
  }, []);
  const cell = cellOf(on ? to : from);
  return (
    <span
      className="absolute z-30 pointer-events-none transition-all duration-700 ease-in-out"
      style={{ left: `calc(var(--cell) * ${cell.col + 0.5})`, top: `calc(var(--cell) * ${cell.row + 0.5})`, transform: `translate(-50%,-50%) scale(${on ? 1 : 0.4})`, opacity: on ? 1 : 0 }}
    >
      <span className="flex items-center justify-center rounded-full bg-[#f5c518] border-2 border-[#b38f0e] text-[#5e1013] font-black shadow-lg" style={{ width: "calc(var(--cell) * 0.5)", height: "calc(var(--cell) * 0.5)", fontSize: "calc(var(--cell) * 0.3)" }}>
        ₦
      </span>
    </span>
  );
}

/** A little house (or red hotel) sitting on a property's colour band. */
function HouseSvg({ hotel = false, size }: { hotel?: boolean; size: string }) {
  const c = hotel ? "#d92b21" : "#0d7a3f";
  const stroke = hotel ? "#7f1d1d" : "#064e3b";
  return (
    <svg viewBox="0 0 24 22" style={{ width: size, height: size, filter: "drop-shadow(0 1px 1px rgba(0,0,0,.4))" }}>
      <path d="M2 11 L12 2 L22 11" fill={c} stroke={stroke} strokeWidth="1.5" />
      <rect x="5" y="11" width="14" height="9" fill={c} stroke={stroke} strokeWidth="1.5" />
    </svg>
  );
}

/** A real pip die, not a Unicode glyph. */
function Dice({ v, size }: { v: number; size: number }) {
  const remainingFaces = [1, 2, 3, 4, 5, 6].filter((value) => value !== v && value !== 7 - v);
  const halfSize = size / 2;
  const faces = [
    { value: v, transform: `translateZ(${halfSize}px)` },
    { value: 7 - v, transform: `rotateY(180deg) translateZ(${halfSize}px)` },
    { value: remainingFaces[0], transform: `rotateY(90deg) translateZ(${halfSize}px)` },
    { value: 7 - remainingFaces[0], transform: `rotateY(-90deg) translateZ(${halfSize}px)` },
    { value: remainingFaces[2], transform: `rotateX(90deg) translateZ(${halfSize}px)` },
    { value: 7 - remainingFaces[2], transform: `rotateX(-90deg) translateZ(${halfSize}px)` },
  ];

  return (
    <div
      className="relative"
      aria-hidden="true"
      style={{ width: size, height: size, transformStyle: "preserve-3d", filter: "drop-shadow(0 3px 3px rgba(0,0,0,.4))" }}
    >
      {faces.map((face, faceIndex) => (
        <div
          key={faceIndex}
          className="absolute inset-0 rounded-[9px] border border-stone-400"
          style={{
            transform: face.transform,
            backfaceVisibility: "hidden",
            background: "linear-gradient(145deg, #fff, #e7e5e4)",
            boxShadow: "inset 0 1px 3px rgba(255,255,255,.9)",
          }}
        >
          {(PIPS[face.value] ?? []).map(([x, y], index) => (
            <span
              key={index}
              className="absolute rounded-full bg-stone-800"
              style={{
                width: size * 0.14,
                height: size * 0.14,
                left: `${x}%`,
                top: `${y}%`,
                transform: "translate(-50%, -50%)",
                boxShadow: "inset -1px -1px 1px rgba(0,0,0,.35)",
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Player pieces, like the classic tokens: danfo bus, fila cap, agama lizard, boot. */
function Piece({ kind, color, size }: { kind: number; color: string; size: number }) {
  const shapes = [
    // danfo bus
    <path key="b" d="M2 7h2l2-3h9l3 3h4v7h-2.5a2.6 2.6 0 0 1-5.2 0H9.7a2.6 2.6 0 0 1-5.2 0H2V7zm5-1.5h3V6H8l-1 0v-.5zm5 0h4V6h-4v-.5z" />,
    // fila cap
    <path key="h" d="M4 15h16v2H4v-2zm2-2c0-4 1.5-7 6-7s6 3 6 7H6zm3-8.5L10 3h4l1 1.5c-2-.8-4-.8-6 0z" />,
    // agama lizard
    <path key="l" d="M3 15c2-1 3-4 6-5l2-4c1-2 4-2 5 0l-2 2 3 3c1 2-1 4-3 3l-3-2c-2 1-5 3-8 3v-0z" />,
    // boot
    <path key="t" d="M6 3h6v8l6 3c1.5.8 2 1.5 2 3H6V3zm0 12h14v2H6v-2z" />,
  ];
  return (
    <svg viewBox="0 0 24 22" width={size} height={size * 0.92} style={{ filter: "drop-shadow(0 1px 1px rgba(0,0,0,.4))" }}>
      <g fill={color} stroke="#fff" strokeWidth="0.8">
        {shapes[kind % shapes.length]}
      </g>
    </svg>
  );
}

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

/** Board index -> grid position (8x8 grid, spaces on the perimeter, fat corners). */
function cellOf(i: number): { row: number; col: number; side: "b" | "l" | "t" | "r" } {
  if (i <= 10) return { row: 10, col: 10 - i, side: "b" };
  if (i <= 20) return { row: 20 - i, col: 0, side: "l" };
  if (i <= 30) return { row: 0, col: i - 20, side: "t" };
  return { row: i - 30, col: 10, side: "r" };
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

/** Icon + label for a board cell; `vertical` makes side cells read along the edge like the real board. */
function CellBody({ sp, i, side }: { sp: Space; i: number; side: "b" | "l" | "t" | "r" }) {
  const vertical = side === "l" || side === "r";
  const nameSize = "calc(var(--cell) * 0.155)";
  const subSize = "calc(var(--cell) * 0.13)";
  const iconSize = "calc(var(--cell) * 0.42)";
  const wrap: React.CSSProperties = vertical
    ? { writingMode: "vertical-rl", transform: side === "l" ? "rotate(180deg)" : undefined }
    : {};

  if (i === 0)
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center" style={wrap}>
        <span className="font-black text-[#e8342e] leading-none" style={{ fontSize: "calc(var(--cell) * 0.3)" }}>
          GO
        </span>
        <span className="font-bold text-[#e8342e] leading-none" style={{ fontSize: "calc(var(--cell) * 0.34)" }}>
          ←
        </span>
        <span className="font-bold text-stone-700 leading-tight" style={{ fontSize: "calc(var(--cell) * 0.11)" }}>
          COLLECT ₦200 SALARY
        </span>
        <span className="font-bold text-stone-700 leading-tight" style={{ fontSize: "calc(var(--cell) * 0.11)" }}>
          AS YOU PASS
        </span>
      </div>
    );
  if (i === 10)
    return (
      <div className="flex-1 flex flex-col" style={wrap}>
        {/* The real board's jail corner: orange cell top-left, JUST VISITING beneath. */}
        <div className="relative rounded-sm bg-[#f7922c] border-2 border-[#9a4d00] overflow-hidden flex items-center justify-center self-start" style={{ width: "52%", height: "46%", margin: "2%" }}>
          <div className="absolute inset-0 flex justify-evenly">
            {Array.from({ length: 4 }, (_, n) => (
              <span key={n} className="h-full bg-[#9a4d00]" style={{ width: "calc(var(--cell) * 0.05)" }} />
            ))}
          </div>
          <span className="relative font-black text-white tracking-tight text-outline" style={{ fontSize: "calc(var(--cell) * 0.11)" }}>
            IN JAIL
          </span>
        </div>
        <div className="flex-1 flex items-center justify-center text-center">
          <span className="font-black text-stone-800 leading-tight" style={{ fontSize: "calc(var(--cell) * 0.14)" }}>
            JUST
            <br />
            VISITING
          </span>
        </div>
      </div>
    );
  if (i === 20)
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center" style={wrap}>
        <svg viewBox="0 0 24 22" style={{ width: iconSize, height: iconSize }} className="text-[#e8342e]" fill="currentColor">
          <path d="M3 12l2.5-5A3 3 0 0 1 8 5.5h8a3 3 0 0 1 2.5 1.5L21 12v5h-2.2a2.4 2.4 0 0 1-4.6 0H9.8a2.4 2.4 0 0 1-4.6 0H3v-5z" />
        </svg>
        <span className="font-black text-stone-800 leading-tight" style={{ fontSize: "calc(var(--cell) * 0.13)" }}>
          FREE
        </span>
        <span className="font-black text-stone-800 leading-tight" style={{ fontSize: "calc(var(--cell) * 0.13)" }}>
          PARKING
        </span>
      </div>
    );
  if (i === 30)
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center" style={wrap}>
        <span className="font-black text-stone-800 leading-tight" style={{ fontSize: "calc(var(--cell) * 0.15)" }}>
          GO TO
        </span>
        <span className="font-black text-[#e8342e] leading-tight" style={{ fontSize: "calc(var(--cell) * 0.15)" }}>
          KIRIKIRI
        </span>
        <span className="font-bold text-[#e8342e] leading-none" style={{ fontSize: "calc(var(--cell) * 0.3)" }}>
          →
        </span>
      </div>
    );
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center leading-tight overflow-hidden" style={wrap}>
      {sp.kind === "surprise" && (
        <span
          className="font-black leading-none"
          style={{
            fontSize: "calc(var(--cell) * 0.52)",
            color: "#f7922c",
            WebkitTextStroke: "1px #b45309",
            textShadow: "0 2px 0 rgba(0,0,0,.12)",
          }}
        >
          ?
        </span>
      )}
      {sp.kind === "blessing" && (
        <svg viewBox="0 0 48 36" style={{ width: iconSize, height: iconSize }}>
          {/* Community chest: blue treasure chest with a gold latch. */}
          <rect x="4" y="10" width="40" height="22" rx="4" fill="#2f7fc1" stroke="#174a6e" strokeWidth="2" />
          <path d="M4 18 Q4 6 24 6 Q44 6 44 18" fill="#4da3e8" stroke="#174a6e" strokeWidth="2" />
          <rect x="20" y="14" width="8" height="10" rx="2" fill="#fbbf24" stroke="#92610a" strokeWidth="1.5" />
        </svg>
      )}
      {sp.kind === "tax" && sp.name === "NEPA Bill" && (
        <svg viewBox="0 0 24 30" style={{ width: iconSize, height: iconSize }}>
          <circle cx="12" cy="11" r="8" fill="#fde047" stroke="#a16207" strokeWidth="1.5" />
          <rect x="9" y="18" width="6" height="3" rx="1" fill="#a8a29e" />
          <rect x="9.5" y="21" width="5" height="2.5" rx="1" fill="#a8a29e" />
          <path d="M9 8 Q12 4 15 8" fill="none" stroke="#a16207" strokeWidth="1.5" />
        </svg>
      )}
      {sp.kind === "railroad" && (
        <svg viewBox="0 0 40 28" style={{ width: iconSize, height: iconSize }}>
          {/* Locomotive like the real board's railroad art. */}
          <rect x="4" y="8" width="24" height="12" rx="2" fill="#1c1917" />
          <rect x="28" y="12" width="8" height="8" rx="1" fill="#1c1917" />
          <rect x="8" y="10" width="6" height="4" rx="1" fill="#e7e5e4" />
          <rect x="30" y="5" width="4" height="7" fill="#1c1917" />
          <circle cx="10" cy="23" r="4" fill="#1c1917" />
          <circle cx="24" cy="23" r="4" fill="#1c1917" />
          <circle cx="33" cy="23" r="3" fill="#1c1917" />
        </svg>
      )}
      {sp.kind === "utility" && sp.name === "NEPA" && (
        <svg viewBox="0 0 24 30" style={{ width: iconSize, height: iconSize }}>
          <circle cx="12" cy="11" r="8" fill="#fde047" stroke="#a16207" strokeWidth="1.5" />
          <rect x="9" y="18" width="6" height="3" rx="1" fill="#a8a29e" />
          <rect x="9.5" y="21" width="5" height="2.5" rx="1" fill="#a8a29e" />
          <path d="M9 8 Q12 4 15 8" fill="none" stroke="#a16207" strokeWidth="1.5" />
        </svg>
      )}
      {sp.kind === "utility" && sp.name !== "NEPA" && (
        <svg viewBox="0 0 28 28" style={{ width: iconSize, height: iconSize }}>
          {/* Water works tap. */}
          <rect x="10" y="3" width="8" height="6" rx="2" fill="#78716c" />
          <rect x="12" y="9" width="4" height="9" fill="#57534e" />
          <path d="M14 16 H24 V21 H17 A3 3 0 0 1 14 18 Z" fill="#57534e" />
          <path d="M22 24 c0 -2 -2 -3 -2 -3 s-2 1 -2 3 a2 2 0 0 0 4 0" fill="#38bdf8" />
        </svg>
      )}
      {sp.kind === "tax" && sp.name !== "NEPA Bill" && (
        <svg viewBox="0 0 24 24" style={{ width: iconSize, height: iconSize }}>
          <path d="M12 2 L21 12 L12 22 L3 12 Z" fill="#fde68a" stroke="#b45309" strokeWidth="1.5" />
          <text x="12" y="16" textAnchor="middle" fontSize="12" fontWeight="900" fill="#b45309">₦</text>
        </svg>
      )}
      <span className="font-bold text-stone-800 uppercase w-full" style={{ fontSize: nameSize, overflowWrap: "break-word", lineHeight: 1.1 }}>
        {sp.name}
      </span>
      <span className="font-semibold text-stone-600" style={{ fontSize: subSize }}>
        {sp.price ? `₦${sp.price}` : sp.kind === "tax" ? `PAY ₦${sp.amount}` : ""}
      </span>
    </div>
  );
}

export default function PolyTable({ view, onAction, onLeave, onChat, busy, error, extras, gameOverActions, offline = {}, selfOffline }: Props) {
  const [soundOn, toggleSound] = useSoundEnabled();
  usePolySounds(view, soundOn);
  const diceTrayRef = useRef<HTMLDivElement>(null);
  const previousDiceView = useRef<PolyView | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [bid, setBid] = useState("");
  const [tradeOpen, setTradeOpen] = useState(false);
  const [inspect, setInspect] = useState<number | null>(null);
  const [collection, setCollection] = useState(false);
  const [tradeTo, setTradeTo] = useState("");
  const [giveCash, setGiveCash] = useState("");
  const [takeCash, setTakeCash] = useState("");
  const [giveSet, setGiveSet] = useState<Set<number>>(new Set());
  const [takeSet, setTakeSet] = useState<Set<number>>(new Set());
  const [giveJail, setGiveJail] = useState(false);
  const [takeJail, setTakeJail] = useState(false);

  useEffect(() => {
    const previous = previousDiceView.current;
    previousDiceView.current = view;
    if (!previous || previous.seq === view.seq || previous.phase !== "roll") return;

    const dice = diceTrayRef.current?.querySelectorAll<HTMLElement>("[data-poly-die]");
    dice?.forEach((die, index) => {
      die.getAnimations().forEach((animation) => animation.cancel());
      const rotation = Number(die.dataset.rotation ?? 0);
      const direction = Number(die.dataset.direction ?? 1);
      const spinX = 720 + ((view.seq + index) % 2) * 360;
      const spinY = direction * (720 + ((view.seq + index + 1) % 2) * 360);
      die.animate(
        [
          {
            transform: `translate3d(0, -12px, 0) rotateX(-18deg) rotateY(12deg) rotateZ(${rotation}deg) scale(0.86)`,
            offset: 0,
          },
          {
            transform: `translate3d(${direction * 7}px, 5px, 0) rotateX(${spinX * 0.52}deg) rotateY(${spinY * 0.48}deg) rotateZ(${rotation + direction * 115}deg) scale(1.12)`,
            offset: 0.42,
          },
          {
            transform: `translate3d(${-direction * 3}px, -3px, 0) rotateX(${spinX * 0.91}deg) rotateY(${spinY * 0.9}deg) rotateZ(${rotation - direction * 32}deg) scale(0.98)`,
            offset: 0.76,
          },
          {
            transform: `translate3d(0, 0, 0) rotateX(${spinX}deg) rotateY(${spinY}deg) rotateZ(${rotation}deg) scale(1)`,
            offset: 1,
          },
        ],
        { duration: 950 + index * 70, delay: index * 55, easing: "cubic-bezier(0.16, 0.72, 0.24, 1)" },
      );
    });
  }, [view]);

  // Tokens step tile-by-tile instead of teleporting. Jail/card teleports snap instantly.
  const [disp, setDisp] = useState<number[]>([]);
  const dispRef = useRef<number[]>([]);
  const posKey = view.players.map((p) => `${p.pos}:${p.inJail}:${p.out}`).join();
  useEffect(() => {
    const step = () => {
      const d = dispRef.current.slice();
      let moved = false;
      view.players.forEach((p, i) => {
        if (d[i] == null || p.out || p.inJail || p.pos === JAIL) d[i] = p.pos;
        if (d[i] === p.pos) return;
        const fwd = (p.pos - d[i] + BOARD_SIZE) % BOARD_SIZE;
        const back = (d[i] - p.pos + BOARD_SIZE) % BOARD_SIZE;
        d[i] = fwd <= back ? (d[i] + 1) % BOARD_SIZE : (d[i] - 1 + BOARD_SIZE) % BOARD_SIZE;
        moved = true;
      });
      dispRef.current = d;
      setDisp([...d]);
      return moved;
    };
    if (!step()) return;
    const t = setInterval(() => {
      if (!step()) clearInterval(t);
    }, 170);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posKey]);

  // Floating ₦ deltas whenever a player's cash changes.
  const [floaters, setFloaters] = useState<{ key: number; player: string; amount: number }[]>([]);
  const prevCash = useRef<Record<string, number>>({});
  const floaterSeq = useRef(0);
  // Coins that fly across the board on transfers.
  const [coins, setCoins] = useState<{ key: number; from: number; to: number }[]>([]);
  const coinSeq = useRef(0);
  useEffect(() => {
    const adds: typeof floaters = [];
    for (const p of view.players) {
      const prev = prevCash.current[p.id];
      if (prev !== undefined && p.cash !== prev) {
        const d = p.cash - prev;
        if (Math.abs(d) >= 1) adds.push({ key: ++floaterSeq.current, player: p.id, amount: d });
      }
      prevCash.current[p.id] = p.cash;
    }
    if (adds.length) {
      if (soundOn) {
        const paid = adds.some((a) => a.amount < 0);
        const received = adds.some((a) => a.amount > 0);
        if (paid) sfx.cash(false);
        if (received) setTimeout(() => sfx.cash(true), paid ? 160 : 0);
      }
      // Pair losses with gains: rent/trades fly player→player, salary and bank
      // payouts fly out of the GO corner, payments to the bank fly into it.
      const posOf = (id: string) => view.players.find((p) => p.id === id)?.pos ?? GO;
      const losers = adds.filter((a) => a.amount < 0);
      const newCoins: typeof coins = [];
      for (const w of adds.filter((a) => a.amount > 0)) {
        const li = losers.findIndex((l) => l.player !== w.player);
        const from = li >= 0 ? posOf(losers[li].player) : GO;
        newCoins.push({ key: ++coinSeq.current, from, to: posOf(w.player) });
        if (li >= 0) losers.splice(li, 1);
      }
      for (const l of losers) newCoins.push({ key: ++coinSeq.current, from: posOf(l.player), to: GO });
      setTimeout(() => {
        setFloaters((f) => [...f, ...adds]);
        setCoins((c) => [...c, ...newCoins]);
        const keys = new Set(adds.map((a) => a.key));
        const ckeys = new Set(newCoins.map((c) => c.key));
        setTimeout(() => {
          setFloaters((f) => f.filter((x) => !keys.has(x.key)));
          setCoins((c) => c.filter((x) => !ckeys.has(x.key)));
        }, 1500);
      }, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.seq]);

  const me = view.players.find((p) => p.id === view.you);
  const auction = view.auction;
  const myTurn = view.turnPlayerId === view.you && !view.winnerId;
  const myBid = view.phase === "auction" && auction?.nextId === view.you;
  const watching = !me || me.out;
  const nameOf = (id: string | null) => (id === view.you ? "You" : (view.players.find((p) => p.id === id)?.name ?? ""));
  const idxOf = (id: string) => view.players.findIndex((p) => p.id === id);
  const pendingSpace = view.pendingBuy != null ? SPACES[view.pendingBuy] : null;
  const offlineNow = Object.entries(offline).filter(([id, s]) => !view.eliminated.includes(id) && s >= 15);
  const turnName = view.turnPlayerId ? nameOf(view.turnPlayerId) : "";
  const buildable = new Set(myTurn ? SPACES.map((_, i) => i).filter((i) => canBuild(view, view.you, i) && (me?.cash ?? 0) >= SHOP_COST[SPACES[i].group ?? "brown"]) : []);
  const trade = view.trade;
  const tradeForMe = trade?.to === view.you;
  const myOffer = trade?.from === view.you;
  const laps = Math.max(0, ...view.players.filter((p) => !p.out).map((p) => p.laps));
  const turnPos = view.players.find((p) => p.id === view.turnPlayerId)?.pos;
  const inDebt = !!me && me.cash < 0;
  const canRollDice = myTurn && view.phase === "roll" && !busy && !inDebt;
  const diceValues: [number, number] = view.dice ?? [1, 1];

  const status = view.winnerId
    ? "Game over"
    : view.phase === "auction"
      ? `Auction: ${SPACES[auction!.space].name}`
      : myTurn && inDebt
        ? `You owe ₦${-me!.cash} – sell or mortgage to settle`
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
    "--board": "min(94vw, calc(100dvh - 285px), 860px)",
    "--cell": "calc(var(--board) / 11.6)",
  } as React.CSSProperties;

  // Column/row centre positions in cell units (outer lanes are 1.3 cells wide).
  const lane = [1.3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.3];
  const centre = lane.map((_, i) => lane.slice(0, i).reduce((a, b) => a + b, 0) + lane[i] / 2);
  // Top edge of each row: sum of all lanes before this row (CSS grid rows 0-10)
  const rowTop = [0];
  for (let i = 1; i < lane.length; i++) {
    rowTop.push(rowTop[i - 1] + lane[i - 1]);
  }

  const act = (a: PolyAction) => !busy && onAction(a);

  const placeBid = (amount: number) => {
    act({ type: "bid", amount });
    setBid("");
  };

  return (
    <div className={`${THEME_CLASS[view.theme ?? "wood"]} relative min-h-dvh w-full overflow-hidden flex flex-col items-center gap-2 pb-3`} style={boardStyle}>
      <div className="w-full flex items-center justify-between gap-2 px-3 pt-3">
        <button onClick={() => setConfirmLeave(true)} className="px-3 py-1.5 rounded-full bg-black/35 text-white text-sm font-semibold border border-white/30 shrink-0" aria-label="Leave">
          ←<span className="hidden sm:inline"> Leave</span>
        </button>
        <div className="flex gap-1.5 overflow-x-auto min-w-0">
          {view.players.map((p, i) => {
            const flash = floaters.filter((f) => f.player === p.id);
            const flashGain = flash.some((f) => f.amount > 0);
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border-2 shrink-0 transition-colors duration-500 ${view.turnPlayerId === p.id ? "bg-amber-50 border-gold animate-glow" : "bg-black/35 border-white/20 text-white"} ${p.out ? "opacity-50 line-through" : ""} ${flash.length ? `${flashGain ? "ring-2 ring-emerald-400 bg-emerald-500/25" : "ring-2 ring-red-400 bg-red-500/25"} animate-money-flash` : ""}`}
              >
                <span className="w-6 h-6 flex items-center justify-center">
                  <Piece kind={i} color={TOKEN_HEX[i % 4]} size={18} />
                </span>
                <span className={`text-xs font-semibold max-w-16 truncate ${view.turnPlayerId === p.id ? "text-stone-800" : ""}`}>{p.id === view.you ? "You" : p.name}</span>
                {(offline[p.id] ?? 0) >= 15 && !p.out && (
                  <span className="text-red-400" title="Connection issue">
                    <WifiOff />
                  </span>
                )}
                <span className={`text-sm font-bold ${view.turnPlayerId === p.id ? "text-maroon" : "text-gold"} ${p.cash < 0 ? "text-red-400" : ""}`}>₦{p.cash}</span>
                {flash.map((f) => (
                  <span key={f.key} className={`text-[11px] font-black whitespace-nowrap animate-cash-float ${f.amount > 0 ? "text-emerald-300" : "text-red-400"}`} style={{ textShadow: "0 1px 3px rgba(0,0,0,.6)" }}>
                    {f.amount > 0 ? "+" : "−"}₦{Math.abs(f.amount)}
                  </span>
                ))}
              </div>
            );
          })}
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
        <span className={`px-3 py-1 rounded-full font-bold ${myTurn || myBid ? "bg-gold text-maroon-dark" : "bg-black/35 text-white"}`}>{status}</span>
        <span className="px-3 py-1 rounded-full bg-black/35 text-white font-semibold">
          Lap {Math.min(laps, LAST_STOP)}/{LAST_STOP}
        </span>
        {me && !me.out && me.jailFree > 0 && <span className="px-3 py-1 rounded-full bg-black/35 text-emerald-200 font-semibold">Free card ×{me.jailFree}</span>}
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

      <div className="relative" style={{ width: "calc(var(--board) + 12px)" }}>
      <div className="p-1.5 rounded-lg bg-[#14532d] shadow-2xl">
        <div
          className="grid gap-0 relative"
          style={{
            gridTemplateColumns: "1.3fr repeat(9,1fr) 1.3fr",
            gridTemplateRows: "1.3fr repeat(9,1fr) 1.3fr",
            width: "var(--board)",
            height: "var(--board)",
          }}
        >
          {SPACES.map((_, i) => {
            const { side } = cellOf(i);
            const oid = view.owners[i];
            const corner = i === 0 || i === 10 || i === 20 || i === 30;
            const tappable = buildable.has(i);
            return (
              <div
                key={i}
                onClick={() => {
                  if (IS_BUYABLE_IDX(i)) setInspect(i);
                }}
                role={IS_BUYABLE_IDX(i) ? "button" : undefined}
                className={`relative overflow-hidden border border-[#4a6b52] bg-[#cde6d0] flex ${side === "l" ? "flex-row-reverse" : side === "r" ? "flex-row" : side === "t" ? "flex-col-reverse" : "flex-col"} ${IS_BUYABLE_IDX(i) ? "cursor-pointer" : ""} ${view.pendingBuy === i ? "ring-4 ring-inset ring-gold animate-glow" : ""} ${tappable ? "ring-2 ring-inset ring-emerald-500 cursor-pointer" : ""} ${turnPos === i ? "ring-2 ring-inset ring-yellow-300 animate-pulse" : ""} ${corner ? "bg-[#b9d4bc]" : ""} ${view.mortgaged[i] ? "opacity-70" : ""}`}
                style={{ gridRow: cellOf(i).row + 1, gridColumn: cellOf(i).col + 1 }}
                title={view.mortgaged[i] ? `${SPACES[i].name} (mortgaged)` : SPACES[i].name}
              >
                {SPACES[i].group && (
                  <span
                    style={{ background: view.mortgaged[i] ? "#78716c" : GROUP_HEX[SPACES[i].group!] }}
                    className={`relative shrink-0 ${side === "l" || side === "r" ? "w-[22%] h-full" : "h-[22%] w-full"} border-b border-black/20`}
                  >
                    {(view.shops[i] ?? 0) > 0 && (
                      <span className={`absolute flex gap-[2px] ${side === "l" || side === "r" ? "flex-col inset-y-0 justify-center left-1/2 -translate-x-1/2" : "inset-x-0 justify-center top-1/2 -translate-y-1/2"}`}>
                        {view.shops[i] >= 5 ? (
                          <HouseSvg hotel size="calc(var(--cell) * 0.3)" />
                        ) : (
                          Array.from({ length: view.shops[i] }, (_, n) => <HouseSvg key={n} size="calc(var(--cell) * 0.22)" />)
                        )}
                      </span>
                    )}
                  </span>
                )}
                <CellBody sp={SPACES[i]} i={i} side={side} />
                {view.mortgaged[i] && (
                  <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span
                      className="bg-stone-700/90 text-white font-black tracking-wide px-[4%] py-[1%] rounded-sm shadow"
                      style={{ fontSize: "calc(var(--cell) * 0.15)", transform: "rotate(-22deg)" }}
                    >
                      MORTGAGED
                    </span>
                  </span>
                )}
                {oid && (
                  <>
                    {/* No tint wash inside the cell — use outer-edge indicator instead */}
                  </>
                )}
                {view.mortgaged[i] && (
                  <span
                    className="absolute inset-0 pointer-events-none"
                    style={{ background: "repeating-linear-gradient(45deg, rgba(87,83,78,.3) 0 5px, transparent 5px 10px)" }}
                  />
                )}
                {view.players.filter((_, pi) => (disp[pi] ?? view.players[pi].pos) === i).length > 0 && (
                  <span className="absolute inset-x-0 bottom-[10%] flex justify-center items-end">
                    {view.players
                      .filter((_, pi) => (disp[pi] ?? view.players[pi].pos) === i)
                      .map((p) => (
                        <span key={p.id} className={`-ml-1.5 first:ml-0 ${p.out ? "opacity-40" : ""}`}>
                          <Piece kind={idxOf(p.id)} color={TOKEN_HEX[idxOf(p.id) % 4]} size={corner ? 26 : 19} />
                        </span>
                      ))}
                  </span>
                )}
              </div>
            );
          })}
          <div className="relative bg-[#cde6d0] flex flex-col items-center justify-center gap-2 p-3 overflow-hidden" style={{ gridRow: "2 / 11", gridColumn: "2 / 11" }}>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none">
              <span
                className="font-black tracking-wide text-white px-[0.6em] py-[0.12em] rounded-lg shadow-xl"
                style={{
                  background: "linear-gradient(180deg, #e8342e, #b91c1c)",
                  fontSize: "calc(var(--board) * 0.075)",
                  transform: "rotate(-38deg)",
                  textShadow: "0 2px 0 rgba(0,0,0,.25)",
                }}
              >
                NAIJA&nbsp;POLY
              </span>
              {/* Card decks drawn on the board like the real centre squares */}
              <span className="absolute" style={{ top: "13%", left: "15%", transform: "rotate(30deg)" }}>
                <span
                  className="block rounded-md bg-white border border-stone-400"
                  style={{ width: "calc(var(--board) * 0.13)", height: "calc(var(--board) * 0.13)", transform: "translate(4px,4px)" }}
                />
                <span
                  className="absolute inset-0 rounded-md bg-[#2f7fc1] border-2 border-white shadow-md flex flex-col items-center justify-center"
                >
                  <svg viewBox="0 0 48 36" style={{ width: "60%", height: "60%" }}>
                    <rect x="4" y="10" width="40" height="22" rx="4" fill="#e8f2fb" />
                    <path d="M4 18 Q4 6 24 6 Q44 6 44 18" fill="#ffffff" />
                    <rect x="20" y="14" width="8" height="10" rx="2" fill="#fbbf24" />
                  </svg>
                  <span className="font-black text-white tracking-tight" style={{ fontSize: "calc(var(--board) * 0.018)" }}>
                    CHEST
                  </span>
                </span>
              </span>
              <span className="absolute" style={{ bottom: "20%", right: "15%", transform: "rotate(-32deg)" }}>
                <span
                  className="block rounded-md bg-white border border-stone-400"
                  style={{ width: "calc(var(--board) * 0.13)", height: "calc(var(--board) * 0.13)", transform: "translate(4px,4px)" }}
                />
                <span
                  className="absolute inset-0 rounded-md bg-[#f7922c] border-2 border-white shadow-md flex items-center justify-center"
                >
                  <span className="font-black text-white" style={{ fontSize: "calc(var(--board) * 0.08)", textShadow: "0 2px 0 rgba(0,0,0,.25)" }}>
                    ?
                  </span>
                </span>
              </span>
            </div>
            <div className="relative flex flex-col items-center gap-1.5">
              {(view.dice || (myTurn && view.phase === "roll")) && (
                <button
                  type="button"
                  onClick={() => act({ type: "roll" })}
                  disabled={!canRollDice}
                  aria-label={me?.inJail ? "Roll for doubles" : "Roll dice"}
                  title={canRollDice ? "Tap to roll the dice" : undefined}
                  className={`rounded-xl p-1 transition-transform ${canRollDice ? "cursor-pointer animate-dice-ready hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold" : "cursor-default"}`}
                >
                  <div ref={diceTrayRef} className="flex gap-3" style={{ perspective: "700px", transformStyle: "preserve-3d" }}>
                    <span
                      data-poly-die
                      data-rotation={(diceValues[0] * 37) % 14 - 7}
                      data-direction="-1"
                      style={{ transform: `rotate(${(diceValues[0] * 37) % 14 - 7}deg)`, transformStyle: "preserve-3d" }}
                    >
                      <Dice v={diceValues[0]} size={46} />
                    </span>
                    <span
                      data-poly-die
                      data-rotation={(diceValues[1] * 53) % 14 - 7}
                      data-direction="1"
                      style={{ transform: `rotate(${(diceValues[1] * 53) % 14 - 7}deg)`, transformStyle: "preserve-3d" }}
                    >
                      <Dice v={diceValues[1]} size={46} />
                    </span>
                  </div>
                </button>
              )}
              {view.card && (
                <p className={`text-center font-bold rounded-lg px-2 py-1 ${view.card.deck === "surprise" ? "bg-orange-100 text-orange-800" : "bg-amber-100 text-amber-800"}`} style={{ fontSize: "calc(var(--board) * 0.026)" }}>
                  {view.card.deck === "surprise" ? "CHANCE" : "COMMUNITY CHEST"}: {view.card.text}
                </p>
              )}
            </div>
          </div>
          {coins.map((c) => (
            <FlyCoin key={c.key} from={c.from} to={c.to} />
          ))}
        </div>
      </div>
        {/* Owner tags at the top of each owned tile, just outside the deed */}
        {SPACES.map((_, i) => {
          const oid = view.owners[i];
          if (!oid) return null;
          const { row, col, side } = cellOf(i);
          const isMine = oid === view.you;
          const at = (v: number) => `calc(6px + var(--cell) * ${v})`;
          const style: React.CSSProperties = {
            position: "absolute",
            zIndex: 10,
            display: "block",
            width: "calc(var(--cell) * 0.5)",
            height: "calc(var(--cell) * 0.18)",
            aspectRatio: "2.777",
            background: isMine ? "#dc2626" : "#2563eb",
            borderRadius: "3px",
            border: "2px solid white",
            boxShadow: "0 2px 4px rgba(0,0,0,0.3)",
            transform: "translate(-50%, -50%) rotate(0deg)",
            writingMode: "horizontal-tb",
            whiteSpace: "nowrap",
          };
          const colCentre = at(centre[col]);
          if (side === "b") {
            // Bottom row: keep the existing placement above the deed title.
            Object.assign(style, { top: at(rowTop[row] - 0.15), left: colCentre });
          } else if (side === "t") {
            // Top row: the inner edge is the bottom edge, equivalent to the bottom row's inner edge.
            Object.assign(style, { top: at(rowTop[row] + lane[row] + 0.15), left: colCentre });
          } else if (side === "l") {
            Object.assign(style, {
              top: at(rowTop[row] + 0.5),
              left: at(lane[0] + 0.15),
              transform: "translate(-50%, -50%) rotate(90deg)",
            });
          } else {
            Object.assign(style, {
              top: at(rowTop[row] + 0.5),
              left: at(rowTop[10] - 0.15),
              transform: "translate(-50%, -50%) rotate(90deg)",
            });
          }
          return <span key={i} style={style} title={nameOf(oid)} className="pointer-events-none" />;
        })}
      </div>

      {/* Game log lives under the board, not on it. */}
      <div className="w-full max-w-3xl px-3">
        <div className="bg-black/30 rounded-xl px-3 py-1.5 flex flex-col gap-0.5 max-h-20 overflow-hidden">
          {view.log.slice(-3).map((line, i) => (
            <p key={`${view.seq}-${i}`} className={`text-xs text-center ${i === view.log.slice(-3).length - 1 ? "font-semibold text-amber-100" : "text-amber-100/60"}`}>
              {line}
            </p>
          ))}
        </div>
        <p className="text-center text-[10px] text-amber-100/60 mt-1">Tap any property to open its title deed</p>
      </div>

      {error && <p className="text-xs font-semibold text-red-200 text-outline px-3">{error}</p>}

      {!view.winnerId && view.phase === "auction" && auction && (
        <div className="mx-3 w-full max-w-lg rounded-2xl bg-amber-50 text-stone-900 shadow-xl p-3 flex flex-col gap-2">
          <p className="font-bold text-center">
            AUCTION · {SPACES[auction.space].name} {SPACES[auction.space].price ? `(worth ₦${SPACES[auction.space].price})` : ""}
          </p>
          <p className="text-center text-sm">
            {auction.highBidder ? (
              <>
                Highest bid: <b className="text-maroon">₦{auction.highBid}</b> by {nameOf(auction.highBidder)}
              </>
            ) : (
              "No bids yet"
            )}{" "}
            · {myBid ? <b className="text-emerald-700">your bid</b> : `${nameOf(auction.nextId)} to bid`}
          </p>
          {myBid && (
            <>
              <div className="flex flex-wrap justify-center gap-2">
                {[MIN_BID, 50, 100].map((n) => {
                  const amount = Math.max(auction.highBid + MIN_BID, n);
                  return (
                    <button
                      key={n}
                      onClick={() => placeBid(amount)}
                      disabled={busy || amount > (me?.cash ?? 0)}
                      className="px-4 py-2 rounded-xl bg-sky-500 text-white font-bold disabled:opacity-40"
                    >
                      ₦{amount}
                    </button>
                  );
                })}
                <input
                  value={bid}
                  onChange={(e) => setBid(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={`₦${Math.max(auction.highBid + MIN_BID, MIN_BID)}+`}
                  className="w-24 px-3 py-2 rounded-xl border-2 border-stone-300 text-center font-bold"
                />
                <button
                  onClick={() => placeBid(Math.floor(Number(bid) || 0))}
                  disabled={busy || !Number(bid) || Number(bid) <= auction.highBid || Number(bid) < MIN_BID || Number(bid) > (me?.cash ?? 0)}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-white font-bold disabled:opacity-40"
                >
                  Bid
                </button>
                <button onClick={() => act({ type: "fold" })} disabled={busy} className="px-4 py-2 rounded-xl bg-stone-300 text-stone-800 font-bold">
                  Fold
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {!view.winnerId && !watching && view.phase !== "auction" && (
        <div className="flex flex-wrap justify-center gap-2 px-3">
          {myTurn && view.phase === "roll" && (
            <>
              <button onClick={() => act({ type: "roll" })} disabled={busy || inDebt} className="px-8 py-3 rounded-2xl bg-gold text-maroon-dark text-lg font-bold shadow-[0_4px_0_#b38f0e] active:translate-y-1 active:shadow-none disabled:opacity-50">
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
              <button onClick={() => act({ type: "skip" })} disabled={busy} className="px-5 py-3 rounded-2xl bg-orange-500 text-white font-bold disabled:opacity-50" title="Send it to auction">
                Auction it
              </button>
            </>
          )}
          {myTurn && view.phase === "done" && (
            <button onClick={() => act({ type: "end" })} disabled={busy || inDebt} className="px-8 py-3 rounded-2xl bg-maroon text-white text-lg font-bold shadow-[0_4px_0_#5e1013] active:translate-y-1 active:shadow-none disabled:opacity-50">
              {busy ? "…" : "End turn"}
            </button>
          )}
          {myTurn && inDebt && (
            <span className="px-4 py-2 rounded-full bg-red-500 text-white font-bold text-sm self-center">Settle your debt: tap a deed → sell or mortgage</span>
          )}
          {myTurn && buildable.size > 0 && (
            <span className="px-4 py-2 rounded-full bg-emerald-500/90 text-white font-semibold text-sm self-center">You can build – tap a highlighted property</span>
          )}
          {me && !me.out && SPACES.some((_, i) => view.owners[i] === view.you) && (
            <button onClick={() => setCollection(true)} className="px-5 py-3 rounded-2xl bg-amber-600 text-white font-bold">
              My deeds
            </button>
          )}
          {myTurn && !trade && view.players.some((p) => p.id !== view.you && !p.out) && (
            <button onClick={() => { setTradeTo(view.players.find((p) => p.id !== view.you && !p.out)!.id); setGiveSet(new Set()); setTakeSet(new Set()); setGiveCash(""); setTakeCash(""); setGiveJail(false); setTakeJail(false); setTradeOpen(true); }} className="px-5 py-3 rounded-2xl bg-indigo-500 text-white font-bold">
              Trade
            </button>
          )}
          {myOffer && (
            <span className="px-4 py-2 rounded-full bg-indigo-100 text-indigo-900 font-semibold text-sm self-center">
              Waiting for {nameOf(trade!.to)}…{" "}
              <button onClick={() => act({ type: "tradeCancel" })} disabled={busy} className="underline font-bold">
                cancel
              </button>
            </span>
          )}
          {!myTurn && <p className="text-sm text-amber-100 text-outline self-center">{watching ? "You are watching this game" : `Waiting for ${turnName}…`}</p>}
        </div>
      )}
      {watching && !view.winnerId && view.phase !== "auction" && <p className="text-sm text-amber-100 text-outline">You are watching this game</p>}

      {extras}

      {collection && (
        <Modal>
          <h2 className="text-2xl font-bold mb-3">Your deeds</h2>
          <div className="grid grid-cols-3 gap-2 max-h-[60vh] overflow-y-auto">
            {SPACES.map((sp, i) => ({ sp, i }))
              .filter(({ i }) => view.owners[i] === view.you)
              .map(({ sp, i }) => (
                <button
                  key={i}
                  onClick={() => {
                    setCollection(false);
                    setInspect(i);
                  }}
                  className="relative rounded-lg border-2 border-stone-300 bg-white overflow-hidden text-left"
                >
                  <div className="h-3" style={{ background: view.mortgaged[i] ? "#78716c" : sp.group ? GROUP_HEX[sp.group] : "#44403c" }} />
                  <div className="p-1.5">
                    <p className="text-[11px] font-bold leading-tight uppercase">{sp.name}</p>
                    <p className="text-[10px] text-stone-500">
                      {view.mortgaged[i] ? "MORTGAGED" : view.shops[i] >= 5 ? "Hotel" : view.shops[i] > 0 ? `${view.shops[i]} house${view.shops[i] > 1 ? "s" : ""}` : `₦${sp.price}`}
                    </p>
                  </div>
                  {view.mortgaged[i] && <div className="absolute inset-0 bg-stone-500/45" />}
                </button>
              ))}
          </div>
          <p className="text-xs text-stone-500 mt-2 text-center">Tap a card to see its deed – build, sell or mortgage there</p>
          <button onClick={() => setCollection(false)} className="mt-2 w-full py-2 rounded-xl bg-stone-200 font-semibold text-sm">
            Close
          </button>
        </Modal>
      )}

      {inspect != null && IS_BUYABLE_IDX(inspect) && (
        <Modal>
          {(() => {
            const sp = SPACES[inspect];
            const oid = view.owners[inspect];
            const mine = oid === view.you;
            const setOwned = sp.kind === "property" && ownsGroup(view, inspect, oid ?? "");
            const group = sp.group ? GROUPS[sp.group] : [];
            const groupShops = group.reduce((t, i) => t + view.shops[i], 0);
            const shopCost = SHOP_COST[sp.group ?? "brown"];
            const mort = view.mortgaged[inspect];
            const unmortgageCost = Math.ceil(((sp.price ?? 0) / 2) * 1.1);
            const isProp = sp.kind === "property";
            const kindCount = oid
              ? SPACES.reduce((n, s, j) => n + (s.kind === sp.kind && view.owners[j] === oid ? 1 : 0), 0)
              : 1;
            const rows: [string, number][] = isProp
              ? [
                  ["Rent", sp.rent ?? 0],
                  ["Full colour set", (sp.rent ?? 0) * 2],
                  ["1 house", (sp.rent ?? 0) * SHOP_RENT[1]],
                  ["2 houses", (sp.rent ?? 0) * SHOP_RENT[2]],
                  ["3 houses", (sp.rent ?? 0) * SHOP_RENT[3]],
                  ["4 houses", (sp.rent ?? 0) * SHOP_RENT[4]],
                  ["Hotel", (sp.rent ?? 0) * SHOP_RENT[5]],
                ]
              : sp.kind === "railroad"
                ? RAILROAD_RENT.map((r, n) => [`${n + 1} station${n ? "s" : ""} owned`, r] as [string, number])
                : UTILITY_MULT.map((m, n) => [`${n + 1} utilit${n ? "ies" : "y"} owned`, m] as [string, number]);
            const diceSum = (view.dice?.[0] ?? 0) + (view.dice?.[1] ?? 0);
            return (
              <div className="w-72">
                <div className="rounded-t-xl -m-4 mb-3 p-3 text-center" style={{ background: sp.group ? GROUP_HEX[sp.group] : "#44403c" }}>
                  <p className="text-[10px] font-bold tracking-[0.2em] text-white/80">TITLE DEED</p>
                  <h2 className="text-2xl font-black text-white uppercase">{sp.name}</h2>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {rows.map(([label, amt], n) => {
                      const active =
                        (isProp && n >= 2 && view.shops[inspect] === n - 1) ||
                        (isProp && n === 1 && setOwned && view.shops[inspect] === 0) ||
                        (!isProp && n === kindCount - 1 && oid != null);
                      return (
                        <tr key={label} className={`border-b border-stone-200 ${active ? "bg-emerald-50 font-semibold" : ""}`}>
                          <td className="py-1.5">
                            {label}
                            {isProp && n >= 2 && <span className="ml-1 inline-block w-2.5 h-2.5 rounded-sm align-middle" style={{ background: n === 6 ? "#d92b21" : "#0d7a3f" }} />}
                          </td>
                          <td className="py-1.5 text-right font-bold">{sp.kind === "utility" ? `${amt}× dice` : `₦${amt}`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {sp.kind === "utility" && <p className="text-[11px] text-stone-500 mt-1">Rent is the dice roll multiplied by this number{diceSum ? ` – last roll ${diceSum} → ₦${rentOf(view, inspect, diceSum)}` : ""}</p>}
                <div className="flex justify-between text-xs text-stone-500 mt-2">
                  <span>Price ₦{sp.price}</span>
                  {isProp && <span>Building ₦{shopCost}</span>}
                  <span>Mortgage ₦{Math.floor((sp.price ?? 0) / 2)}</span>
                </div>
                <p className="text-xs mt-2 text-stone-600">
                  {oid ? (
                    <>
                      Owned by <b>{nameOf(oid)}</b>
                      {isProp && (view.shops[inspect] >= 5 ? " · hotel" : view.shops[inspect] > 0 ? ` · ${view.shops[inspect]} house${view.shops[inspect] > 1 ? "s" : ""}` : "")}
                      {mort ? " · MORTGAGED" : ""} · rent now ₦{rentOf(view, inspect, diceSum)}
                    </>
                  ) : (
                    <>For sale · ₦{sp.price}</>
                  )}
                </p>
                {mine && myTurn && (
                  <div className="flex flex-wrap gap-2 mt-3 justify-center">
                    {isProp && (
                      <button
                        onClick={() => void act({ type: "build", space: inspect })}
                        disabled={busy || !canBuild(view, view.you, inspect) || (me?.cash ?? 0) < shopCost}
                        className="px-3 py-2 rounded-xl bg-emerald-500 text-white text-sm font-bold disabled:opacity-40"
                      >
                        {view.shops[inspect] >= 4 ? "Hotel" : "House"} ₦{shopCost}
                      </button>
                    )}
                    {isProp && view.shops[inspect] > 0 && (
                      <button
                        onClick={() => void act({ type: "sell", space: inspect })}
                        disabled={busy || !canSell(view, view.you, inspect)}
                        className="px-3 py-2 rounded-xl bg-amber-500 text-white text-sm font-bold disabled:opacity-40"
                        title="Sell back to the bank for half price"
                      >
                        Sell ₦{Math.floor(shopCost / 2)}
                      </button>
                    )}
                    <button
                      onClick={() => void act({ type: mort ? "unmortgage" : "mortgage", space: inspect })}
                      disabled={busy || (mort ? (me?.cash ?? 0) < unmortgageCost : groupShops > 0)}
                      title={!mort && groupShops > 0 ? "Sell the buildings on this colour set first" : ""}
                      className="px-3 py-2 rounded-xl bg-stone-500 text-white text-sm font-bold disabled:opacity-40"
                    >
                      {mort ? `Unmortgage ₦${unmortgageCost}` : `Mortgage ₦${Math.floor((sp.price ?? 0) / 2)}`}
                    </button>
                  </div>
                )}
                {mine && myTurn && isProp && !mort && groupShops > 0 && <p className="text-[11px] text-stone-500 mt-1 text-center">Sell all buildings on this colour set before mortgaging</p>}
                <button onClick={() => setInspect(null)} className="mt-3 w-full py-2 rounded-xl bg-stone-200 font-semibold text-sm">
                  Close
                </button>
              </div>
            );
          })()}
        </Modal>
      )}

      {tradeOpen && (
        <Modal>
          <h2 className="text-2xl font-bold mb-4 text-center">Trade with another player</h2>
          <div className="flex gap-2 mb-4 justify-center flex-wrap">
            {view.players
              .filter((p) => p.id !== view.you && !p.out)
              .map((p) => (
                <button key={p.id} onClick={() => { setTradeTo(p.id); setTakeSet(new Set()); }} className={`px-4 py-2 rounded-full font-semibold text-sm border-2 transition ${tradeTo === p.id ? "bg-indigo-500 text-white border-indigo-500" : "bg-white border-stone-300 text-stone-700 hover:border-indigo-300"}`}>
                  {p.name}
                </button>
              ))}
          </div>
          {(() => {
            const partner = view.players.find((p) => p.id === tradeTo);
            const myProps = SPACES.map((sp, i) => ({ sp, i })).filter(({ i }) => view.owners[i] === view.you && view.shops[i] === 0);
            const theirProps = SPACES.map((sp, i) => ({ sp, i })).filter(({ i }) => view.owners[i] === tradeTo && view.shops[i] === 0);
            const toggle = (set: Set<number>, i: number, fn: (s: Set<number>) => void) => {
              const n = new Set(set);
              if (n.has(i)) n.delete(i);
              else n.add(i);
              fn(n);
            };
            const chips = (list: { sp: Space; i: number }[], sel: Set<number>, on: boolean, fn: (s: Set<number>) => void) => (
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {list.length === 0 && <span className="text-xs text-stone-400 italic">No properties</span>}
                {list.map(({ sp, i }) => (
                  <button
                    key={i}
                    onClick={() => toggle(sel, i, fn)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border-2 transition ${sel.has(i) ? "border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm" : "border-stone-300 bg-white text-stone-700 hover:border-emerald-400"}`}
                  >
                    {sp.group && <span className="inline-block w-2.5 h-2.5 rounded-sm mr-1.5 align-middle" style={{ background: GROUP_HEX[sp.group] }} />}
                    {sp.name}
                  </button>
                ))}
              </div>
            );
            const send = () => {
              act({ type: "offer", to: tradeTo, giveCash: Math.floor(Number(giveCash) || 0), give: [...giveSet], takeCash: Math.floor(Number(takeCash) || 0), take: [...takeSet], giveJailFree: giveJail ? 1 : 0, takeJailFree: takeJail ? 1 : 0 });
              setTradeOpen(false);
            };
            const cardChip = (label: string, on: boolean, fn: (b: boolean) => void, disabled: boolean) => (
              <button onClick={() => fn(!on)} disabled={disabled} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border-2 transition ${on ? "border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm" : "border-stone-300 bg-white text-stone-700 hover:border-emerald-400"} disabled:opacity-40 disabled:cursor-not-allowed`}>
                🃏 {label}
              </button>
            );
            return (
              <>
                <div className="bg-indigo-50 rounded-xl p-3 mb-3 border border-indigo-200">
                  <p className="font-bold text-sm text-indigo-900 mb-2">You give:</p>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm w-12 text-stone-600">Cash</span>
                    <input value={giveCash} onChange={(e) => setGiveCash(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="0" className="flex-1 max-w-28 px-3 py-1.5 rounded-lg border-2 border-stone-300 text-center font-bold focus:border-indigo-400 outline-none" inputMode="numeric" />
                    <span className="text-xs text-stone-500">of ₦{me?.cash ?? 0}</span>
                  </div>
                  {chips(myProps, giveSet, true, setGiveSet)}
                  {(me?.jailFree ?? 0) > 0 && <div className="mt-2">{cardChip("Get-out-of-jail card", giveJail, setGiveJail, false)}</div>}
                </div>
                <div className="bg-amber-50 rounded-xl p-3 mb-4 border border-amber-200">
                  <p className="font-bold text-sm text-amber-900 mb-2">{partner?.name ?? "They"} give:</p>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm w-12 text-stone-600">Cash</span>
                    <input value={takeCash} onChange={(e) => setTakeCash(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="0" className="flex-1 max-w-28 px-3 py-1.5 rounded-lg border-2 border-stone-300 text-center font-bold focus:border-amber-400 outline-none" inputMode="numeric" />
                    <span className="text-xs text-stone-500">of ₦{partner?.cash ?? 0}</span>
                  </div>
                  {chips(theirProps, takeSet, false, setTakeSet)}
                  {(partner?.jailFree ?? 0) > 0 && <div className="mt-2">{cardChip("Get-out-of-jail card", takeJail, setTakeJail, false)}</div>}
                </div>
                <div className="flex gap-3 justify-center">
                  <button onClick={() => setTradeOpen(false)} className="px-6 py-2.5 rounded-xl bg-stone-200 font-semibold text-stone-700 hover:bg-stone-300 transition">
                    Cancel
                  </button>
                  <button
                    onClick={send}
                    disabled={
                      busy ||
                      (!giveSet.size && !Number(giveCash) && !giveJail) ||
                      (!takeSet.size && !Number(takeCash) && !takeJail) ||
                      (!giveSet.size && !takeSet.size && !giveJail && !takeJail && (!Number(giveCash) || !Number(takeCash)))
                    }
                    className="px-6 py-2.5 rounded-xl bg-indigo-500 text-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-indigo-600 transition shadow-md"
                  >
                    Send offer
                  </button>
                </div>
              </>
            );
          })()}
        </Modal>
      )}

      {tradeForMe && trade && (
        <Modal>
          <h2 className="text-2xl font-bold mb-2">{nameOf(trade.from)} offers a trade</h2>
          <div className="text-sm flex flex-col gap-2 mb-4">
            <p>
              <b>You get:</b>{" "}
              {[
                ...(trade.giveCash ? [`₦${trade.giveCash}`] : []),
                ...(trade.giveJailFree ? ["Get-out-of-jail card"] : []),
                ...trade.give.map((i) => SPACES[i].name),
              ].join(" + ") || "nothing"}
            </p>
            <p>
              <b>You give:</b>{" "}
              {[
                ...(trade.takeCash ? [`₦${trade.takeCash}`] : []),
                ...(trade.takeJailFree ? ["Get-out-of-jail card"] : []),
                ...trade.take.map((i) => SPACES[i].name),
              ].join(" + ") || "nothing"}
            </p>
          </div>
          <div className="flex gap-3 justify-center">
            <BusyButton onClick={() => void act({ type: "tradeAnswer", accept: false })} className="px-5 py-2 rounded-xl bg-stone-200 font-semibold">
              Decline
            </BusyButton>
            <BusyButton onClick={() => void act({ type: "tradeAnswer", accept: true })} className="px-5 py-2 rounded-xl bg-emerald-500 text-white font-semibold">
              Accept
            </BusyButton>
          </div>
        </Modal>
      )}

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
      {/* Mode badge in bottom-right corner */}
      <span className={`fixed bottom-3 right-3 px-3 py-1.5 rounded-full text-xs font-bold shadow-lg ${view.mode === "normal" ? "bg-indigo-500 text-white" : "bg-emerald-500 text-white"}`}>
        {view.mode === "normal" ? "Normal mode" : "Quick mode"}
      </span>
    </div>
  );
}
