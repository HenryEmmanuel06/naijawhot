"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { CARD_LABELS, cardValue, playableIds } from "@/lib/whot/engine";
import type { Card, GameView, OpponentView, PlayShape, SeatStatus } from "@/lib/whot/types";
import { PLAY_SHAPES, VARIANT_LABELS } from "@/lib/whot/types";
import { useSoundEnabled } from "@/lib/sound";
import { KICK_AFTER_SECONDS } from "@/lib/whot/types";
import { BusyButton } from "./Btn";
import { CardBack, CardFace, ShapeIcon } from "./Card";
import { Choice, THEME_CLASS } from "./Shell";
import { useGameSounds } from "./useGameSounds";

const AVATAR_COLORS = ["bg-sky-500", "bg-emerald-500", "bg-fuchsia-500", "bg-orange-500"];
const NEXT_ROUND_SECONDS = 6;

function StatusBadge({ status }: { status: SeatStatus }) {
  if (status === "playing") return null;
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border border-white ${status === "safe" ? "bg-emerald-500 text-white" : "bg-red-600 text-white"}`}
    >
      {status === "safe" ? "SAFE" : "OUT"}
    </span>
  );
}

export function WifiOff() {
  return (
    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M5 9a11 11 0 0 1 4.5-2.2M19 9a11 11 0 0 0-3.5-1.9M8.5 12.5a6.5 6.5 0 0 1 4.5-1.7M12 16h.01M3 3l18 18" />
    </svg>
  );
}

function Avatar({
  name,
  count,
  active,
  idx,
  status = "playing",
  offline = false,
}: {
  name: string;
  count: number;
  active: boolean;
  idx: number;
  status?: SeatStatus;
  offline?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center gap-0.5 ${status === "out" ? "opacity-60 grayscale" : ""}`}>
      <div
        className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 border-gold flex items-center justify-center text-lg font-bold text-white ${AVATAR_COLORS[idx % 4]} ${active ? "animate-glow" : ""} ${offline ? "opacity-60" : ""}`}
      >
        {name.slice(0, 1).toUpperCase()}
        <span className="absolute -top-2 -right-2 min-w-6 h-6 px-1 rounded-full bg-gold text-maroon-dark text-sm font-bold flex items-center justify-center border-2 border-white">
          {count}
        </span>
      </div>
      <span className="text-sm font-semibold text-cyan-200 text-outline max-w-24 truncate flex items-center gap-1">
        {offline && (
          <span className="text-red-300" title="Connection issue">
            <WifiOff />
          </span>
        )}
        {name}
      </span>
      <StatusBadge status={status} />
    </div>
  );
}

function Opponent({
  opp,
  active,
  idx,
  vertical,
  offline,
}: {
  opp: OpponentView;
  active: boolean;
  idx: number;
  vertical?: boolean;
  offline?: boolean;
}) {
  const shown = Math.min(opp.count, vertical ? 6 : 8);
  return (
    <div data-card-source={opp.id} className={`flex items-center gap-2 ${vertical ? "flex-col" : "flex-col-reverse sm:flex-row"}`}>
      <div className={`flex ${vertical ? "flex-col -space-y-10" : "-space-x-6 sm:-space-x-5"}`}>
        {Array.from({ length: shown }, (_, i) => (
          <CardBack key={i} size="sm" />
        ))}
      </div>
      <Avatar name={opp.name} count={opp.count} active={active} idx={idx} status={opp.status} offline={offline} />
    </div>
  );
}

type CardPoint = { x: number; y: number };
type CardFlight =
  | { id: number; kind: "play"; card: Card; requestedShape: PlayShape | null; from: CardPoint; to: CardPoint; delay: number }
  | { id: number; kind: "draw"; from: CardPoint; to: CardPoint; delay: number };

function FlyingCard({ flight, onComplete }: { flight: CardFlight; onComplete: (flight: CardFlight) => void }) {
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => setMoving(true));
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
    };
  }, []);

  const dx = flight.to.x - flight.from.x;
  const dy = flight.to.y - flight.from.y;
  const scale = flight.kind === "draw" ? 0.62 : 1;
  return (
    <div
      aria-hidden="true"
      className={`fixed z-[40] pointer-events-none ${flight.kind === "play" ? "whot-play-flight" : ""}`}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === "transform") onComplete(flight);
      }}
      style={{
        left: flight.from.x,
        top: flight.from.y,
        transform: moving
          ? `translate(${dx}px, ${dy}px) translate(-50%, -50%) scale(${scale}) rotate(0deg)`
          : `translate(-50%, -50%) scale(${flight.kind === "draw" ? 0.9 : 0.82}) rotate(-8deg)`,
        transition: `transform 680ms cubic-bezier(0.2, 0.75, 0.25, 1) ${flight.delay}ms`,
      }}
    >
      {flight.kind === "play" ? (
        <div className="relative">
          <CardFace card={flight.card} size="md" />
          {flight.requestedShape && (
            <div className="absolute -top-3 -right-3 z-10 bg-gold text-maroon rounded-full p-1.5 border-2 border-white shadow flex items-center gap-1">
              <ShapeIcon shape={flight.requestedShape} className="w-6 h-6" />
            </div>
          )}
        </div>
      ) : (
        <CardBack size="lg" />
      )}
    </div>
  );
}

interface Props {
  view: GameView;
  onPlay: (cardId: string, requestShape?: PlayShape) => void;
  onDraw: () => void;
  onLeave: () => void;
  onNextRound: () => void;
  onChat?: () => void;
  busy?: boolean;
  extras?: React.ReactNode;
  gameOverActions?: React.ReactNode;
  computerSpeed?: "slow" | "normal" | "fast";
  onComputerSpeedChange?: (speed: "slow" | "normal" | "fast") => void;
  /** playerId -> seconds since their last heartbeat */
  offline?: Record<string, number>;
  /** This device lost connection to the server */
  selfOffline?: boolean;
}

export default function GameTable({
  view,
  onPlay,
  onDraw,
  onLeave,
  onNextRound,
  onChat,
  busy,
  extras,
  gameOverActions,
  computerSpeed,
  onComputerSpeedChange,
  offline = {},
  selfOffline,
}: Props) {
  const tableRef = useRef<HTMLDivElement>(null);
  const previousView = useRef<GameView | null>(null);
  const flightId = useRef(0);
  const [cardFlights, setCardFlights] = useState<CardFlight[]>([]);
  const [priorPileCards, setPriorPileCards] = useState<Card[]>([]);
  const [flyingTopId, setFlyingTopId] = useState<string | null>(null);
  const [whotCard, setWhotCard] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [showCardHints, setShowCardHints] = useState(true);
  const [soundOn, toggleSound] = useSoundEnabled();
  useGameSounds(view, soundOn);
  const myTurn = view.turnPlayerId === view.you;
  const playable = myTurn ? playableIds(view) : new Set<string>();
  const nameOf = (id: string | null) => (id === view.you ? "You" : (view.players.find((p) => p.id === id)?.name ?? ""));
  const opps = view.opponents;
  const top = opps.length === 1 ? opps[0] : opps.length === 3 ? opps[1] : undefined;
  const left = opps.length >= 2 ? opps[0] : undefined;
  const right = opps.length === 2 ? opps[1] : opps.length === 3 ? opps[2] : undefined;
  const idxOf = (id: string) => view.players.findIndex((p) => p.id === id);
  const watching = view.youStatus !== "playing";

  useEffect(() => {
    const previous = previousView.current;
    previousView.current = view;
    if (!previous) return;
    if (previous.round !== view.round) {
      const frame = requestAnimationFrame(() => {
        setCardFlights([]);
        setPriorPileCards([]);
        setFlyingTopId(null);
      });
      return () => cancelAnimationFrame(frame);
    }
    if (previous.seq === view.seq || !previous.turnPlayerId) return;

    const root = tableRef.current;
    if (!root) return;
    const pointAt = (selector: string, attribute?: string, value?: string): CardPoint | null => {
      const elements = Array.from(root.querySelectorAll<HTMLElement>(selector));
      const element = elements.find((candidate) => !attribute || candidate.getAttribute(attribute) === value);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    const sourceFor = (id: string) =>
      pointAt("[data-card-source]", "data-card-source", id) ??
      pointAt("[data-card-source-fallback]", "data-card-source-fallback", id);
    const countOf = (snapshot: GameView, id: string) =>
      id === snapshot.you ? snapshot.hand.length : (snapshot.opponents.find((opp) => opp.id === id)?.count ?? 0);

    const flights: CardFlight[] = [];
    let nextFlyingTopId: string | null = null;
    let cardToStack: Card | null = null;
    const pile = pointAt("[data-card-pile]");
    if (view.top.id !== previous.top.id) {
      cardToStack = previous.top;
      const from = pile ? sourceFor(previous.turnPlayerId) : null;
      if (from && pile) {
        flights.push({
          id: ++flightId.current,
          kind: "play",
          card: view.top,
          requestedShape: view.requestedShape,
          from,
          to: pile,
          delay: 0,
        });
        nextFlyingTopId = view.top.id;
      }
    }

    const market = pointAt("[data-card-market]");
    if (market) {
      let drawIndex = 0;
      for (const player of previous.players) {
        const gained = countOf(view, player.id) - countOf(previous, player.id);
        const to = gained > 0 ? sourceFor(player.id) : null;
        if (!to) continue;
        for (let n = 0; n < gained; n++) {
          flights.push({ id: ++flightId.current, kind: "draw", from: market, to, delay: drawIndex++ * 80 });
        }
      }
    }
    let frame: number | null = null;
    if (flights.length || cardToStack) {
      frame = requestAnimationFrame(() => {
        if (cardToStack) setPriorPileCards((current) => [...current, cardToStack].slice(-3));
        if (flights.length) setCardFlights((current) => [...current, ...flights]);
        if (nextFlyingTopId) setFlyingTopId(nextFlyingTopId);
      });
    }
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [view]);

  const finishFlight = (flight: CardFlight) => {
    setCardFlights((current) => current.filter((item) => item.id !== flight.id));
    if (flight.kind === "play") setFlyingTopId((current) => (current === flight.card.id ? null : current));
  };

  const clickCard = (id: string) => {
    if (!playable.has(id) || busy) return;
    const card = view.hand.find((c) => c.id === id)!;
    if (card.shape === "whot") setWhotCard(id);
    else onPlay(id);
  };

  const status = view.winnerId
    ? `${nameOf(view.winnerId)} won!`
    : view.roundOver
      ? `Round ${view.round} over`
      : myTurn
        ? view.pending
          ? `Pick ${view.pending.amount} or defend with a ${view.pending.number}`
          : "Your turn"
        : view.turnPlayerId
          ? `${nameOf(view.turnPlayerId)}'s turn`
          : "…";

  const offlineNow = Object.entries(offline).filter(([id]) => !view.eliminated.includes(id));
  const kicking = offlineNow.filter(([, s]) => s >= 15);

  return (
    <div ref={tableRef} className={`${THEME_CLASS[view.theme ?? "wood"]} whot-table relative h-dvh min-h-0 w-full overflow-hidden flex flex-col`}>
      <div className="absolute top-3 left-3 z-20">
        <button
          onClick={() => setConfirmLeave(true)}
          className="w-12 h-12 rounded-full bg-gradient-to-b from-sky-400 to-sky-600 border-2 border-white shadow-lg flex flex-col items-center justify-center gap-1"
          aria-label="Menu"
        >
          {[0, 1, 2].map((i) => (
            <span key={i} className="block w-5 h-0.5 bg-white rounded" />
          ))}
        </button>
      </div>

      <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-1 text-right">
        <button
          onClick={toggleSound}
          aria-label={soundOn ? "Mute sounds" : "Turn sounds on"}
          title={soundOn ? "Mute sounds" : "Turn sounds on"}
          className={`w-10 h-10 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white ${soundOn ? "bg-gradient-to-b from-orange-400 to-orange-600" : "bg-stone-500"}`}
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
            {soundOn ? (
              <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
            ) : (
              <path d="M17 9l5 6M22 9l-5 6" />
            )}
          </svg>
        </button>
        {onChat && (
          <button
            onClick={onChat}
            aria-label="Quick chat"
            title="Quick chat"
            className="w-10 h-10 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white bg-gradient-to-b from-emerald-400 to-emerald-600"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
            </svg>
          </button>
        )}
        <span className="px-3 py-1 rounded-full bg-black/35 text-white text-xs sm:text-sm font-semibold border border-white/30">
          Round {view.round} · {VARIANT_LABELS[view.variant]}
        </span>
        {view.eliminated.length > 0 && (
          <span className="px-3 py-1 rounded-full bg-red-900/60 text-red-100 text-xs font-semibold max-w-56 truncate">
            Out: {view.eliminated.map(nameOf).join(", ")}
          </span>
        )}
        {kicking.map(([id, s]) => (
          <span
            key={id}
            className={`px-3 py-1 rounded-full text-xs font-semibold border ${s >= KICK_AFTER_SECONDS ? "bg-red-700 text-white border-red-400" : "bg-black/40 text-amber-200 border-amber-400/50"}`}
          >
            {s >= KICK_AFTER_SECONDS
              ? `Kicking ${nameOf(id)} out…`
              : `${nameOf(id)}: internet issue – kicking out in ${KICK_AFTER_SECONDS - s}s`}
          </span>
        ))}
      </div>

      <div className="whot-top-opponent flex justify-center pt-3 min-h-28">
        {top && <Opponent opp={top} active={view.turnPlayerId === top.id} idx={idxOf(top.id)} offline={offline[top.id] >= 15} />}
      </div>

      <div className="whot-play-area flex-1 min-h-0 flex items-center justify-between px-2 sm:px-6">
        <div className="w-20 flex justify-center">
          {left && <Opponent opp={left} active={view.turnPlayerId === left.id} idx={idxOf(left.id)} vertical offline={offline[left.id] >= 15} />}
        </div>

        <div className="whot-play-center flex flex-col items-center gap-3">
          <div className="whot-center-cards flex items-center gap-6 sm:gap-16">
            <button
              onClick={() => myTurn && !busy && onDraw()}
              disabled={!myTurn || busy}
              data-card-market
              className={`relative transition ${myTurn ? "hover:-translate-y-1 cursor-pointer" : "cursor-default"}`}
              aria-label="Draw from market"
            >
              <CardBack size="lg">
                <span className="min-w-[2em] rounded-full border border-white/80 bg-gold px-1 py-0.5 text-lg font-bold text-maroon-dark shadow sm:text-xl">
                  {view.marketCount}
                </span>
              </CardBack>
              {myTurn && (
                <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-semibold text-gold text-outline">
                  {view.pending ? `Pick ${view.pending.amount}` : "Go market"}
                </span>
              )}
            </button>
            <div className="relative" key={view.top.id} data-card-pile>
              {priorPileCards.map((card, index) => {
                const scale = 1 + (index + 1) * 0.025;
                return (
                  <div
                    key={`${card.id}-${index}`}
                    className="absolute inset-0"
                    style={{ transform: `scale(${scale})`, transformOrigin: "center", zIndex: index }}
                  >
                    <CardFace card={card} size="md" />
                  </div>
                );
              })}
              <div
                className="animate-pop relative z-10"
                style={{ visibility: flyingTopId === view.top.id ? "hidden" : "visible" }}
              >
                <CardFace card={view.top} size="md" />
              </div>
              {view.requestedShape && (
                <div className="absolute -top-3 -right-3 z-20 bg-gold text-maroon rounded-full p-1.5 border-2 border-white shadow animate-pop flex items-center gap-1">
                  <ShapeIcon shape={view.requestedShape} className="w-6 h-6" />
                </div>
              )}
            </div>
          </div>
          <div className="mt-4 text-center">
            <p className="text-2xl sm:text-3xl font-bold text-white text-outline">{status}</p>
            <p className="text-sm sm:text-base text-amber-100 text-outline min-h-6">
              {view.message}
              {view.requestedShape && !view.roundOver && ` · Needs ${view.requestedShape}`}
            </p>
            {selfOffline && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-700/80 text-white text-xs font-semibold border border-red-400 animate-pulse">
                <WifiOff /> No connection – reconnecting…
              </span>
            )}
          </div>
        </div>

        <div className="w-20 flex justify-center">
          {right && <Opponent opp={right} active={view.turnPlayerId === right.id} idx={idxOf(right.id)} vertical offline={offline[right.id] >= 15} />}
        </div>
      </div>

      <div className="whot-hand-zone relative pb-4 pt-8 min-h-44">
        <div data-card-source-fallback={view.you} className="absolute left-1/2 -translate-x-1/2 -top-4 z-10">
          <Avatar name="Me" count={view.hand.length} active={myTurn} idx={idxOf(view.you)} status={view.youStatus} />
        </div>
        {watching && !view.roundOver && !view.winnerId ? (
          <p className="pt-14 text-center text-lg font-semibold text-white text-outline">
            {view.youStatus === "out" ? "You're out – watching the game" : "You checked up and you're safe – watching the round"}
          </p>
        ) : (
          <div className="whot-hand-scroll flex justify-center overflow-x-auto px-4 pt-6 pb-2">
            <div data-card-source={view.hand.length > 0 ? view.you : undefined} className="flex -space-x-6 sm:-space-x-4">
              {view.hand.map((c) => {
                const ok = playable.has(c.id);
                const highlight = showCardHints && ok;
                return (
                  <button
                    key={c.id}
                    onClick={() => clickCard(c.id)}
                    title={CARD_LABELS[c.number]}
                    className={`shrink-0 transition-transform duration-150 ${
                      highlight
                        ? "-translate-y-3 hover:-translate-y-6 cursor-pointer"
                        : ok
                          ? "cursor-pointer"
                          : showCardHints && myTurn
                            ? "opacity-60 cursor-not-allowed"
                            : "cursor-default"
                    }`}
                  >
                    <div className={`rounded-lg ${highlight ? "ring-4 ring-gold" : ""}`}>
                      <CardFace card={c} size="md" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="whot-extras">{extras}</div>

      {whotCard && (
        <Modal>
          <h2 className="text-2xl font-bold mb-1">I need…</h2>
          <p className="text-sm text-stone-600 mb-4">Pick the shape the next player must play</p>
          <div className="grid grid-cols-5 gap-2">
            {PLAY_SHAPES.map((s) => (
              <button
                key={s}
                onClick={() => {
                  onPlay(whotCard, s);
                  setWhotCard(null);
                }}
                className="aspect-square rounded-xl bg-white border-2 border-maroon/30 hover:border-maroon hover:bg-maroon/5 p-2 text-maroon flex flex-col items-center gap-1"
              >
                <ShapeIcon shape={s} className="w-full h-full" />
                <span className="text-[10px] font-semibold capitalize">{s}</span>
              </button>
            ))}
          </div>
          <button onClick={() => setWhotCard(null)} className="mt-4 text-sm text-stone-500 underline">
            Cancel
          </button>
        </Modal>
      )}

      {confirmLeave && (
        <Modal>
          <h2 className="text-2xl font-bold mb-1">Game menu</h2>
          <div className="flex items-center justify-between gap-4 rounded-xl bg-stone-100 p-3 my-4 text-left">
            <div>
              <p className="font-semibold">Playable-card hints</p>
              <p className="text-sm text-stone-600">Highlight cards you can play</p>
            </div>
            <button
              type="button"
              aria-label="Playable-card hints"
              aria-pressed={showCardHints}
              onClick={() => setShowCardHints((current) => !current)}
              className={`min-w-16 rounded-full px-4 py-2 font-bold ${showCardHints ? "bg-emerald-600 text-white" : "bg-stone-300 text-stone-700"}`}
            >
              {showCardHints ? "On" : "Off"}
            </button>
          </div>
          {onComputerSpeedChange && (
            <div className="mb-4 rounded-xl bg-stone-100 p-3 text-left">
              <Choice
                label="Computer speed"
                value={computerSpeed ?? "normal"}
                onChange={onComputerSpeedChange}
                options={[
                  { value: "slow", label: "Slow" },
                  { value: "normal", label: "Normal" },
                  { value: "fast", label: "Fast" },
                ]}
              />
            </div>
          )}
          {!watching && !view.winnerId && <p className="text-sm text-stone-600 mb-4">Leaving counts as losing this round.</p>}
          <div className="flex gap-3 justify-center mt-3">
            <button onClick={() => setConfirmLeave(false)} className="px-5 py-2 rounded-xl bg-stone-200 font-semibold">
              Continue playing
            </button>
            <BusyButton onClick={onLeave} className="px-5 py-2 rounded-xl bg-maroon text-white font-semibold">
              Leave
            </BusyButton>
          </div>
        </Modal>
      )}

      {view.roundOver && !view.winnerId && (
        <RoundOver key={view.round} view={view} nameOf={nameOf} onNext={onNextRound} onLeave={() => setConfirmLeave(true)} />
      )}

      {view.winnerId && (
        <Modal>
          <h2 className="text-3xl font-bold mb-1">{view.winnerId === view.you ? "You won!" : `${nameOf(view.winnerId)} won`}</h2>
          <p className="text-stone-600 mb-4">{view.message}</p>
          {view.roundOver && Object.keys(view.roundOver.scores).length > 0 &&
            (view.roundOver.hands ? (
              <RoundScoreReveal view={view} nameOf={nameOf} />
            ) : (
              <Scores view={view} nameOf={nameOf} />
            ))}
          <Standings view={view} nameOf={nameOf} />
          <div className="flex flex-wrap gap-3 justify-center">{gameOverActions}</div>
        </Modal>
      )}

      {cardFlights.map((flight) => (
        <FlyingCard key={flight.id} flight={flight} onComplete={finishFlight} />
      ))}
    </div>
  );
}

function Scores({ view, nameOf }: { view: GameView; nameOf: (id: string | null) => string }) {
  const r = view.roundOver!;
  const rows = Object.entries(r.scores).sort((a, b) => b[1] - a[1]);
  return (
    <ul className="mb-4 text-left bg-stone-100 rounded-xl p-3 text-sm">
      {r.checkedId && (
        <li className="flex justify-between py-0.5 text-emerald-700 font-semibold">
          <span>{nameOf(r.checkedId)}</span>
          <span>checked up</span>
        </li>
      )}
      {rows.map(([id, score]) => (
        <li key={id} className={`flex justify-between py-0.5 ${id === r.loserId ? "text-red-700 font-bold" : ""}`}>
          <span>
            {nameOf(id)}
            {id === r.loserId && " – OUT"}
          </span>
          <span className="font-bold">{score}</span>
        </li>
      ))}
    </ul>
  );
}

function RoundScoreReveal({
  view,
  nameOf,
  onComplete,
}: {
  view: GameView;
  nameOf: (id: string | null) => string;
  onComplete?: () => void;
}) {
  const result = view.roundOver!;
  const [progress, setProgress] = useState({ row: 0, shown: 0, total: 0, done: false });
  const getRows = useEffectEvent(() =>
    Object.entries(result.scores)
      .sort((a, b) => b[1] - a[1])
      .map(([id, score]) => ({ id, score, cards: result.hands?.[id] ?? [] })),
  );
  const finish = useEffectEvent(() => onComplete?.());

  useEffect(() => {
    const rows = getRows();
    let row = 0;
    let cardIndex = 0;
    let total = 0;
    let timer: ReturnType<typeof setTimeout>;

    const step = () => {
      const current = rows[row];
      if (!current || row >= rows.length) {
        setProgress({ row: rows.length, shown: 0, total: 0, done: true });
        finish();
        return;
      }
      if (cardIndex >= current.cards.length) {
        row++;
        cardIndex = 0;
        total = 0;
        if (row >= rows.length) {
          setProgress({ row: rows.length, shown: 0, total: 0, done: true });
          finish();
          return;
        }
        setProgress({ row, shown: 0, total: 0, done: false });
        timer = setTimeout(step, 300);
        return;
      }
      total += cardValue(current.cards[cardIndex]);
      cardIndex++;
      setProgress({ row, shown: cardIndex, total, done: false });
      timer = setTimeout(step, 400);
    };

    timer = setTimeout(step, 250);
    return () => clearTimeout(timer);
  }, [result.round, result.loserId, onComplete]);

  const rows = Object.entries(result.scores).sort((a, b) => b[1] - a[1]);
  const active = rows[progress.row];
  const activeCards = active ? (result.hands?.[active[0]] ?? []) : [];

  return (
    <div className="mb-4 rounded-xl bg-stone-100 p-3 text-left">
      <p className="mb-2 text-center text-xs font-bold uppercase tracking-wider text-stone-500">
        {progress.done ? "Card totals" : "Counting cards"}
      </p>
      {!progress.done && active && (
        <div className="mb-3 rounded-xl bg-emerald-900 p-3 text-center text-white">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">{nameOf(active[0])}</span>
            <span className="rounded-full bg-gold px-3 py-1 font-black text-maroon-dark animate-money-flash">
              {progress.total} pts
            </span>
          </div>
          <div className="flex min-h-16 items-center justify-center overflow-hidden py-1" aria-live="polite">
            <div className="flex -space-x-5">
              {activeCards.slice(0, progress.shown).map((card, index) => (
                <div
                  key={card.id}
                  className="score-card-enter"
                  style={{ animationDelay: `${Math.min(index * 25, 150)}ms` }}
                >
                  <CardFace card={card} size="sm" />
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-emerald-100">
            {progress.shown} of {activeCards.length} cards · total {progress.total} of {active[1]}
          </p>
        </div>
      )}
      <ul className="text-sm">
        {result.checkedId && (
          <li className="flex justify-between gap-3 border-b border-stone-200 py-1 font-semibold text-emerald-700">
            <span>{nameOf(result.checkedId)}</span>
            <span>checked up</span>
          </li>
        )}
        {rows.map(([id, score], index) => {
          const counted = progress.done || index < progress.row;
          const counting = !progress.done && index === progress.row;
          return (
            <li
              key={id}
              className={`flex justify-between gap-3 border-b border-stone-200 py-1 last:border-0 ${id === result.loserId ? "font-bold text-red-700" : ""} ${counting ? "text-emerald-800" : ""}`}
            >
              <span>{nameOf(id)}{id === result.loserId && " – OUT"}</span>
              <span className="font-bold">{counted ? score : counting ? progress.total : "—"}{counted || counting ? " pts" : ""}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Standings({ view, nameOf }: { view: GameView; nameOf: (id: string | null) => string }) {
  const order = [view.winnerId!, ...[...view.eliminated].reverse()];
  return (
    <>
      {order.length > 2 && (
        <ol className="mb-4 text-left bg-amber-100 rounded-xl p-3 text-sm">
          {order.map((id, i) => (
            <li key={id} className="flex gap-2 py-0.5">
              <span className="w-6 font-bold text-maroon">{i + 1}.</span>
              <span className={i === 0 ? "font-bold" : ""}>{nameOf(id)}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function RoundOver({
  view,
  nameOf,
  onNext,
  onLeave,
}: {
  view: GameView;
  nameOf: (id: string | null) => string;
  onNext: () => void;
  onLeave: () => void;
}) {
  const [left, setLeft] = useState(NEXT_ROUND_SECONDS);
  const [hidden, setHidden] = useState(false);
  const [revealDone, setRevealDone] = useState(!view.roundOver?.hands);
  const r = view.roundOver!;
  const youLost = r.loserId === view.you;
  const out = view.youStatus === "out";

  const onRevealComplete = useCallback(() => setRevealDone(true), []);
  const fireNext = useEffectEvent(() => onNext());

  useEffect(() => {
    if (!revealDone) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    const go = setTimeout(fireNext, NEXT_ROUND_SECONDS * 1000);
    return () => {
      clearInterval(t);
      clearTimeout(go);
    };
  }, [revealDone]);

  if (hidden) return null;

  return (
    <Modal>
      <p className="text-sm font-semibold text-stone-500">Round {r.round}</p>
      <h2 className="text-2xl font-bold mb-1">{youLost ? "You're out!" : r.loserId ? `${nameOf(r.loserId)} is out` : "Round over"}</h2>
      <p className="text-stone-600 mb-4 text-sm">{view.message}</p>
      {Object.keys(r.scores).length > 0 &&
        (r.hands ? (
          <RoundScoreReveal view={view} nameOf={nameOf} onComplete={onRevealComplete} />
        ) : (
          <Scores view={view} nameOf={nameOf} />
        ))}
      <p className="text-sm text-stone-600 mb-3">{revealDone ? `Next round starts in ${left}s` : "Counting each player’s cards…"}</p>
      <div className="flex flex-wrap gap-3 justify-center">
        {out ? (
          <>
            <button onClick={() => setHidden(true)} className="px-5 py-2 rounded-xl bg-sky-500 text-white font-semibold">
              Keep watching
            </button>
            <button onClick={onLeave} className="px-5 py-2 rounded-xl bg-stone-200 font-semibold">
              Leave
            </button>
          </>
        ) : (
          <button onClick={onNext} disabled={!revealDone} className="px-5 py-2 rounded-xl bg-maroon text-white font-semibold disabled:opacity-50">
            {revealDone ? "Start next round" : "Counting cards…"}
          </button>
        )}
      </div>
    </Modal>
  );
}

export function Modal({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="game-modal-content animate-pop bg-amber-50 text-stone-900 rounded-2xl shadow-2xl p-6 w-full max-w-sm text-center max-h-[90dvh] overflow-y-auto">
        {children}
      </div>
    </div>
  );
}
