"use client";

import { useEffect, useRef, useState } from "react";
import { installAudioUnlock, say, sfx, useSoundEnabled } from "@/lib/sound";
import { KICK_AFTER_SECONDS } from "@/lib/whot/types";
import { evaluatePlay, PREMIUMS, resolvePlacements } from "@/lib/words/engine";
import { CENTER, RACK_SIZE, SIZE, type Placement, type Premium, type Tile, type WordsAction, type WordsView } from "@/lib/words/types";
import { BusyButton } from "./Btn";
import { Modal, WifiOff } from "./GameTable";
import { btn, THEME_CLASS } from "./Shell";

const PREMIUM_STYLE: Record<Exclude<Premium, null>, string> = {
  TW: "bg-[#d9473f] text-white",
  DW: "bg-[#f2a59c] text-[#7a1d17]",
  TL: "bg-[#2f7fc1] text-white",
  DL: "bg-[#a9d3ee] text-[#174a6e]",
};
const AVATAR = ["bg-rose-500", "bg-sky-500", "bg-emerald-500", "bg-violet-500"];
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

interface Props {
  view: WordsView;
  dict: Set<string> | null;
  onAction: (a: WordsAction) => void;
  onLeave: () => void;
  onChat?: () => void;
  busy?: boolean;
  error?: string;
  extras?: React.ReactNode;
  gameOverActions?: React.ReactNode;
  offline?: Record<string, number>;
  selfOffline?: boolean;
}

function TileFace({ tile, letter, highlight }: { tile: Tile; letter?: string; highlight?: "pending" | "last" | "selected" }) {
  const ring =
    highlight === "pending"
      ? "ring-2 ring-amber-400 -translate-y-px"
      : highlight === "selected"
        ? "ring-4 ring-amber-400 -translate-y-1"
        : highlight === "last"
          ? "ring-2 ring-emerald-500"
          : "";
  const shown = letter ?? tile.letter;
  return (
    <span
      className={`relative w-full h-full rounded-[16%] bg-gradient-to-b from-[#fcf0cf] to-[#e6c98a] border border-[#b8934f] shadow-[0_2px_0_#9c7a3c] flex items-center justify-center font-bold leading-none select-none transition ${ring} ${tile.blank ? "text-[#a0472d]" : "text-stone-900"}`}
      style={{ fontSize: "calc(var(--cell) * 0.58)" }}
    >
      {shown || ""}
      {!tile.blank && (
        <span className="absolute bottom-[6%] right-[9%] font-semibold" style={{ fontSize: "calc(var(--cell) * 0.24)" }}>
          {tile.value}
        </span>
      )}
    </span>
  );
}

function useWordsSounds(view: WordsView, enabled: boolean) {
  const prev = useRef<WordsView | null>(null);
  useEffect(() => installAudioUnlock(), []);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!p || !enabled || view.seq === p.seq) return;
    const nameOf = (id: string) => (id === view.you ? "You" : (view.players.find((x) => x.id === id)?.name ?? "Player"));
    const lines: string[] = [];
    // Every move bumps seq by one, so the newest (seq difference) history entries are new.
    const fresh = Math.max(0, Math.min(view.seq - p.seq, view.history.length));
    for (const m of fresh ? view.history.slice(-fresh) : []) {
      if (m.type === "play") {
        sfx.card();
        if (m.bingo) {
          sfx.win();
          lines.push(m.playerId === view.you ? "Bingo!" : `${nameOf(m.playerId)}, bingo!`);
        }
      } else if (m.type === "exchange") sfx.shuffle();
    }
    if (view.over && !p.over) {
      const w = view.over.winners;
      const won = w.includes(view.you);
      (won ? sfx.win : sfx.lose)();
      lines.push(w.length > 1 ? "It's a tie!" : won ? "You win!" : `${nameOf(w[0])} wins!`);
    } else if (view.turnPlayerId === view.you && p.turnPlayerId !== view.you) setTimeout(sfx.turn, 300);
    say(lines);
  }, [view, enabled]);
}

export default function WordsTable({
  view,
  dict,
  onAction,
  onLeave,
  onChat,
  busy,
  error,
  extras,
  gameOverActions,
  offline = {},
  selfOffline,
}: Props) {
  const [soundOn, toggleSound] = useSoundEnabled();
  useWordsSounds(view, soundOn);
  const [items, setItems] = useState<Placement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const rackDrag = useRef<{ id: string; sx: number; sy: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const [blankAt, setBlankAt] = useState<{ index: number; tileId: string } | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapSel, setSwapSel] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<"leave" | "pass" | null>(null);
  const [hideOver, setHideOver] = useState(false);

  const myTurn = view.turnPlayerId === view.you && !view.over;
  const watching = view.eliminated.includes(view.you) || !view.players.some((p) => p.id === view.you);
  const nameOf = (id: string | null) => (id === view.you ? "You" : (view.players.find((p) => p.id === id)?.name ?? ""));

  // Keep planned tiles across opponents' moves, dropping any that are no longer valid.
  const pending = items.filter((p) => !view.board[p.index] && view.rack.some((t) => t.id === p.tileId));
  const pendingAt = new Map(pending.map((p) => [p.index, p]));
  const pendingIds = new Set(pending.map((p) => p.tileId));
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? 999 : i;
  };
  const rack = view.rack.filter((t) => !pendingIds.has(t.id)).sort((a, b) => rank(a.id) - rank(b.id));
  const tileById = (id: string) => view.rack.find((t) => t.id === id)!;
  const canEditBoard = myTurn && !busy;

  let preview: { ok: true; score: number; words: string[]; bingo: boolean } | { ok: false; error: string } | null = null;
  if (pending.length) {
    try {
      const r = evaluatePlay(view.board, resolvePlacements(view.rack, pending), dict ? (w) => dict.has(w) : undefined);
      preview = { ok: true, score: r.score, words: r.words.map((w) => w.word), bingo: r.bingo };
    } catch (e) {
      preview = { ok: false, error: (e as Error).message };
    }
  }

  const place = (tileId: string, index: number) => {
    if (!canEditBoard || view.board[index] || (pendingAt.has(index) && pendingAt.get(index)?.tileId !== tileId) || view.over || watching) return;
    const tile = tileById(tileId);
    if (!tile) return;
    const existing = pending.find((p) => p.tileId === tileId);
    if (tile.blank && !existing?.letter) {
      setBlankAt({ index, tileId });
      return;
    }
    setItems([
      ...pending.filter((p) => p.tileId !== tileId),
      { tileId, index, ...(existing?.letter ? { letter: existing.letter } : {}) },
    ]);
    setSelected(null);
    if (soundOn) sfx.card();
  };

  const clickCell = (index: number) => {
    if (!canEditBoard) return;
    const p = pendingAt.get(index);
    if (p) {
      setSelected((current) => (current === p.tileId ? null : p.tileId));
      return;
    }
    if (selected) place(selected, index);
  };

  const recall = () => {
    if (!canEditBoard) return;
    setItems([]);
    setSelected(null);
  };

  const returnToRack = (tileId: string) => {
    if (!canEditBoard) return;
    setItems(pending.filter((p) => p.tileId !== tileId));
    setSelected((current) => (current === tileId ? null : current));
  };

  const shuffle = () => {
    const ids = view.rack.map((t) => t.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setOrder(ids);
  };

  /** Move `fromId` to sit just before `toId` in the rack's display order. */
  const reorder = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const ids = rack.map((t) => t.id).filter((x) => x !== fromId);
    ids.splice(ids.indexOf(toId), 0, fromId);
    setOrder(ids);
  };

  /** Swap two tiles' positions in the rack's display order. */
  const swap = (aId: string, bId: string) => {
    const ids = rack.map((t) => t.id);
    const ia = ids.indexOf(aId);
    const ib = ids.indexOf(bId);
    if (ia < 0 || ib < 0) return;
    [ids[ia], ids[ib]] = [ids[ib], ids[ia]];
    setOrder(ids);
  };

  const clickRackTile = (tileId: string) => {
    // A second tap on another rack tile swaps their positions so you can arrange the rack.
    if (selected && selected !== tileId) {
      swap(selected, tileId);
      setSelected(null);
      return;
    }
    setSelected((s) => (s === tileId ? null : tileId));
  };

  const play = () => {
    if (!myTurn || busy || !preview?.ok) return;
    onAction({ type: "play", placements: pending });
    setSelected(null);
  };

  const offlineNow = Object.entries(offline).filter(([id, s]) => !view.eliminated.includes(id) && s >= 15);
  const turnName = view.turnPlayerId ? nameOf(view.turnPlayerId) : "";
  const turnIsBot = view.players.find((p) => p.id === view.turnPlayerId)?.isBot;
  const status = view.over
    ? "Game over"
    : myTurn
      ? "Your turn"
      : turnIsBot
        ? `${turnName} is thinking…`
        : `${turnName}'s turn`;

  const boardStyle = {
    "--board": "min(97vw, calc(100dvh - 270px), 900px)",
    "--cell": "calc(var(--board) / 15)",
  } as React.CSSProperties;

  return (
    <div className={`${THEME_CLASS[view.theme ?? "wood"]} relative min-h-dvh w-full overflow-hidden flex flex-col items-center gap-2 pb-3`} style={boardStyle}>
      <div className="w-full flex items-center justify-between gap-2 px-3 pt-3">
        <button
          onClick={() => setConfirm("leave")}
          className="px-3 py-1.5 rounded-full bg-black/35 text-white text-sm font-semibold border border-white/30 shrink-0"
          aria-label="Leave"
        >
          ←<span className="hidden sm:inline"> Leave</span>
        </button>
        <div className="flex gap-1.5 overflow-x-auto min-w-0">
          {view.players.map((p, i) => {
            const out = view.eliminated.includes(p.id);
            const active = view.turnPlayerId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border-2 shrink-0 ${active ? "bg-amber-50 border-gold animate-glow" : "bg-black/35 border-white/20 text-white"} ${out ? "opacity-50 line-through" : ""}`}
              >
                <span className={`w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center ${AVATAR[i % 4]}`}>
                  {p.name[0]?.toUpperCase()}
                </span>
                <span className={`text-xs font-semibold max-w-16 truncate ${active ? "text-stone-800" : ""}`}>
                  {p.id === view.you ? "You" : p.name}
                </span>
                {(offline[p.id] ?? 0) >= 15 && !out && (
                  <span className="text-red-400" title="Connection issue">
                    <WifiOff />
                  </span>
                )}
                <span className={`text-sm font-bold ${active ? "text-maroon" : "text-gold"}`}>{view.scores[p.id] ?? 0}</span>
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
        <span className={`px-3 py-1 rounded-full font-bold ${myTurn ? "bg-gold text-maroon-dark" : "bg-black/35 text-white"}`}>{status}</span>
        <span className="px-3 py-1 rounded-full bg-black/35 text-white font-semibold">Bag: {view.bagCount}</span>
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
        <div
          className="grid gap-px bg-[#1d4d3a]"
          style={{
            gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`,
            width: "var(--board)",
            height: "var(--board)",
          }}
        >
          {view.board.map((tile, i) => {
            const p = pendingAt.get(i);
            const prem = PREMIUMS[i];
            const content = tile ? (
              <TileFace tile={tile} highlight={view.lastPlay.includes(i) ? "last" : undefined} />
            ) : p ? (
              <TileFace tile={tileById(p.tileId)} letter={p.letter} highlight={selected === p.tileId ? "selected" : "pending"} />
            ) : i === CENTER ? (
              <span style={{ fontSize: "calc(var(--cell) * 0.62)" }}>★</span>
            ) : prem ? (
              <span className="font-bold leading-none" style={{ fontSize: "calc(var(--cell) * 0.3)" }}>
                {prem}
              </span>
            ) : null;
            return (
              <button
                key={i}
                onClick={() => clickCell(i)}
                onDragOver={(e) => canEditBoard && !tile && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!canEditBoard || tile) return;
                  const id = e.dataTransfer.getData("text/plain");
                  if (id) place(id, i);
                }}
                disabled={!canEditBoard || !!tile}
                draggable={!!p && canEditBoard}
                onDragStart={(e) => p && canEditBoard && e.dataTransfer.setData("text/plain", p.tileId)}
                className={`relative flex items-center justify-center p-[6%] ${prem ? PREMIUM_STYLE[prem] : "bg-[#e9dfc4] text-stone-500"} ${canEditBoard && !tile ? "hover:brightness-110 cursor-pointer" : ""}`}
                aria-label={tile ? tile.letter : prem ?? "square"}
              >
                {content}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-10 px-3 text-center flex flex-col items-center gap-0.5">
        {preview ? (
          preview.ok ? (
            <p className="text-sm font-semibold text-emerald-200 text-outline">
              {preview.words.join(", ")} · <span className="text-gold">{preview.score} pts</span>
              {preview.bingo && " · BINGO +50"}
              {!dict && " (checking dictionary…)"}
            </p>
          ) : (
            <p className="text-sm font-semibold text-red-200 text-outline">{preview.error}</p>
          )
        ) : (
          <p className="text-sm text-amber-100 text-outline">{view.message}</p>
        )}
        {error && <p className="text-xs font-semibold text-red-200 text-outline">{error}</p>}
      </div>

      {!watching && (
        <div
          className="flex gap-1 sm:gap-1.5 p-1.5 rounded-xl bg-[#6b4423] shadow-inner"
          style={{ "--cell": "min(12.5vw, 54px)" } as React.CSSProperties}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!canEditBoard) return;
            const id = e.dataTransfer.getData("text/plain");
            if (id) returnToRack(id);
          }}
        >
          {rack.map((t) => (
            <button
              key={t.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const id = e.dataTransfer.getData("text/plain");
                if (!canEditBoard || !id) return;
                if (pendingIds.has(id)) returnToRack(id);
                else reorder(id, t.id);
              }}
              onPointerDown={(e) => {
                if (e.pointerType !== "mouse") rackDrag.current = { id: t.id, sx: e.clientX, sy: e.clientY, moved: false };
              }}
              onPointerMove={(e) => {
                const d = rackDrag.current;
                if (!d || d.id !== t.id) return;
                const dx = e.clientX - d.sx;
                if (!d.moved) {
                  if (Math.abs(dx) < 9 || Math.abs(dx) <= Math.abs(e.clientY - d.sy)) return;
                  d.moved = true;
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                }
                const el = e.currentTarget as HTMLElement;
                el.style.transform = `translateX(${dx}px)`;
                el.style.zIndex = "20";
              }}
              onPointerUp={(e) => {
                const d = rackDrag.current;
                rackDrag.current = null;
                if (!d || d.id !== t.id) return;
                const el = e.currentTarget as HTMLElement;
                el.style.transform = "";
                el.style.zIndex = "";
                if (!d.moved) return;
                skipClick.current = true;
                const siblings = Array.from(el.parentElement!.querySelectorAll("button[aria-label]")).filter((b) => b !== el);
                const idx = siblings.filter((b) => b.getBoundingClientRect().left + b.clientWidth / 2 < e.clientX).length;
                const ids = rack.map((x) => x.id).filter((x) => x !== d.id);
                ids.splice(Math.min(idx, ids.length), 0, d.id);
                setOrder(ids);
              }}
              onPointerCancel={() => {
                rackDrag.current = null;
              }}
              onClick={() => {
                if (skipClick.current) {
                  skipClick.current = false;
                  return;
                }
                clickRackTile(t.id);
              }}
              style={{ width: "var(--cell)", height: "var(--cell)", touchAction: "pan-y" }}
              aria-label={t.blank ? "Blank tile" : t.letter}
            >
              <TileFace tile={t} highlight={selected === t.id ? "selected" : undefined} />
            </button>
          ))}
          {Array.from({ length: Math.max(0, RACK_SIZE - view.rack.length) }, (_, i) => (
            <span key={`e${i}`} className="rounded-md bg-black/20" style={{ width: "var(--cell)", height: "var(--cell)" }} />
          ))}
        </div>
      )}
      {!watching && <p className="text-xs text-amber-100/80 text-outline -mt-1">Arrange: drag a tile along the rack, or tap two tiles to swap</p>}

      {!watching && !view.over && (
        <div className="flex flex-wrap justify-center gap-2 px-3">
          {selected && pendingIds.has(selected) && (
            <button
              onClick={() => returnToRack(selected)}
              disabled={!canEditBoard}
              className="px-4 py-2.5 rounded-xl bg-stone-200 text-stone-800 font-semibold disabled:opacity-50"
            >
              Move to rack
            </button>
          )}
          {pending.length ? (
            <>
              <button onClick={recall} className="px-4 py-2.5 rounded-xl bg-stone-200 text-stone-800 font-semibold">
                Recall
              </button>
              <button
                onClick={play}
                disabled={!myTurn || busy || !preview?.ok || !dict}
                className="px-6 py-2.5 rounded-xl bg-gold text-maroon-dark font-bold shadow-[0_3px_0_#b38f0e] disabled:opacity-50"
              >
                {busy ? "…" : myTurn ? `Play${preview?.ok ? ` ${preview.score}` : ""}` : "Wait for your turn"}
              </button>
            </>
          ) : (
            <>
              <button onClick={shuffle} className="px-4 py-2.5 rounded-xl bg-stone-200 text-stone-800 font-semibold">
                Shuffle
              </button>
              <button
                onClick={() => {
                  setSwapSel([]);
                  setSwapOpen(true);
                }}
                disabled={!myTurn || busy}
                className="px-4 py-2.5 rounded-xl bg-sky-500 text-white font-semibold disabled:opacity-50"
              >
                Swap
              </button>
              <button
                onClick={() => setConfirm("pass")}
                disabled={!myTurn || busy}
                className="px-4 py-2.5 rounded-xl bg-maroon text-white font-semibold disabled:opacity-50"
              >
                Pass
              </button>
            </>
          )}
        </div>
      )}
      {watching && !view.over && <p className="text-sm text-amber-100 text-outline">You are watching this game</p>}
      {view.over && hideOver && (
        <button onClick={() => setHideOver(false)} className="px-5 py-2 rounded-xl bg-gold text-maroon-dark font-bold">
          Show results
        </button>
      )}

      {extras}

      {blankAt && (
        <Modal>
          <h2 className="text-xl font-bold mb-3">Choose a letter for the blank</h2>
          <div className="grid grid-cols-6 gap-1.5">
            {LETTERS.map((l) => (
              <button
                key={l}
                onClick={() => {
                  if (!canEditBoard || view.board[blankAt.index] || pendingAt.has(blankAt.index)) {
                    setBlankAt(null);
                    return;
                  }
                  setItems([...pending.filter((p) => p.tileId !== blankAt.tileId), { tileId: blankAt.tileId, index: blankAt.index, letter: l }]);
                  setBlankAt(null);
                  setSelected(null);
                  if (soundOn) sfx.card();
                }}
                className="aspect-square rounded-lg bg-gradient-to-b from-[#fcf0cf] to-[#e6c98a] border border-[#b8934f] font-bold text-lg text-[#a0472d]"
              >
                {l}
              </button>
            ))}
          </div>
          <button onClick={() => setBlankAt(null)} className="mt-4 text-sm text-stone-500 underline">
            Cancel
          </button>
        </Modal>
      )}

      {swapOpen && (
        <Modal>
          <h2 className="text-xl font-bold mb-1">Swap tiles</h2>
          {view.bagCount < RACK_SIZE ? (
            <p className="text-sm text-red-700 mb-3">You can only swap when there are at least 7 tiles in the bag.</p>
          ) : (
            <p className="text-sm text-stone-600 mb-3">Pick the tiles to put back. Swapping uses your turn.</p>
          )}
          <div className="flex flex-wrap justify-center gap-1.5 mb-4" style={{ "--cell": "44px" } as React.CSSProperties}>
            {view.rack.map((t) => (
              <button
                key={t.id}
                onClick={() => setSwapSel((s) => (s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id]))}
                style={{ width: "var(--cell)", height: "var(--cell)" }}
              >
                <TileFace tile={t} highlight={swapSel.includes(t.id) ? "selected" : undefined} />
              </button>
            ))}
          </div>
          <div className="flex gap-2 justify-center">
            <button onClick={() => setSwapOpen(false)} className="px-5 py-2 rounded-xl bg-stone-200 font-semibold">
              Cancel
            </button>
            <button
              disabled={!myTurn || !!busy || !swapSel.length || view.bagCount < RACK_SIZE}
              onClick={() => {
                if (!myTurn || busy) return;
                recall();
                onAction({ type: "exchange", tileIds: swapSel });
                setSwapOpen(false);
              }}
              className="px-5 py-2 rounded-xl bg-sky-500 text-white font-semibold disabled:opacity-50"
            >
              Swap {swapSel.length || ""}
            </button>
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal>
          <h2 className="text-xl font-bold mb-2">{confirm === "leave" ? "Leave the game?" : "Pass your turn?"}</h2>
          <p className="text-sm text-stone-600 mb-4">
            {confirm === "leave"
              ? view.over || watching
                ? "You'll go back to the menu."
                : "Leaving counts as forfeiting the game."
              : "Six scoreless turns in a row end the game."}
          </p>
          <div className="flex gap-2 justify-center">
            <button onClick={() => setConfirm(null)} className="px-5 py-2 rounded-xl bg-stone-200 font-semibold">
              Cancel
            </button>
            <BusyButton
              onClick={async () => {
                const c = confirm;
                setConfirm(null);
                if (c === "leave") await onLeave();
                else {
                  recall();
                  onAction({ type: "pass" });
                }
              }}
              className="px-5 py-2 rounded-xl bg-maroon text-white font-semibold"
            >
              {confirm === "leave" ? "Leave" : "Pass"}
            </BusyButton>
          </div>
        </Modal>
      )}

      {view.over && !hideOver && (
        <Modal>
          <h2 className="text-2xl font-bold mb-1">
            {view.over.winners.length > 1
              ? "It's a tie!"
              : view.over.winners[0] === view.you
                ? "You win!"
                : `${nameOf(view.over.winners[0])} wins!`}
          </h2>
          <p className="text-sm text-stone-600 mb-3">{view.message}</p>
          <ol className="text-left bg-amber-100 rounded-xl p-3 text-sm mb-4">
            {[...view.players]
              .sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0))
              .map((p, i) => {
                const adj = view.over!.adjustments[p.id];
                return (
                  <li key={p.id} className={`flex justify-between py-0.5 ${view.over!.winners.includes(p.id) ? "font-bold" : ""}`}>
                    <span>
                      {i + 1}. {nameOf(p.id)}
                      {view.eliminated.includes(p.id) && " (left)"}
                    </span>
                    <span>
                      {view.scores[p.id] ?? 0}
                      {adj ? <span className="text-xs text-stone-500"> ({adj > 0 ? `+${adj}` : adj} tiles)</span> : null}
                    </span>
                  </li>
                );
              })}
          </ol>
          <div className="flex flex-wrap gap-3 justify-center">
            {gameOverActions}
            <button onClick={() => setHideOver(true)} className={`${btn.ghost} w-auto! px-6`}>
              View board
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
