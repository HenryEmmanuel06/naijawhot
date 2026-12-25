import type { GameAction, GameView, SeatStatus } from "./types";

/** The non-secret part of a game view, broadcast to the other players after each move. */
export type PublicUpdate = Pick<
  GameView,
  | "seq"
  | "round"
  | "top"
  | "marketCount"
  | "turnPlayerId"
  | "requestedShape"
  | "pending"
  | "roundOver"
  | "winnerId"
  | "eliminated"
  | "message"
> & { counts: Record<string, number>; statuses: Record<string, SeatStatus> };

export function publicUpdate(v: GameView): PublicUpdate {
  const counts: Record<string, number> = { [v.you]: v.hand.length };
  const statuses: Record<string, SeatStatus> = { [v.you]: v.youStatus };
  for (const o of v.opponents) {
    counts[o.id] = o.count;
    statuses[o.id] = o.status;
  }
  const { seq, round, top, marketCount, turnPlayerId, requestedShape, pending, roundOver, winnerId, eliminated, message } = v;
  return { seq, round, top, marketCount, turnPlayerId, requestedShape, pending, roundOver, winnerId, eliminated, message, counts, statuses };
}

/** Apply another player's move to our view. Returns null when a full refetch is required (e.g. a new deal). */
export function mergePublic(v: GameView, p: PublicUpdate): { view: GameView; refetch: boolean } | null {
  if (p.round !== v.round) return null;
  const { counts, statuses, ...rest } = p;
  return {
    view: {
      ...v,
      ...rest,
      youStatus: statuses[v.you] ?? v.youStatus,
      opponents: v.opponents.map((o) => ({ ...o, count: counts[o.id] ?? o.count, status: statuses[o.id] ?? o.status })),
    },
    // Our own hand changed (e.g. General Market) – fetch it, but show the move right away.
    refetch: counts[v.you] !== undefined && counts[v.you] !== v.hand.length,
  };
}

/** What our own view looks like immediately after we act, before the server confirms. */
export function optimisticView(v: GameView, action: GameAction): GameView {
  if (action.type === "draw") return { ...v, turnPlayerId: null, message: "Going to market…" };
  const card = v.hand.find((c) => c.id === action.cardId);
  if (!card) return v;
  return {
    ...v,
    hand: v.hand.filter((c) => c.id !== card.id),
    top: card,
    requestedShape: action.requestShape ?? null,
    pending: null,
    turnPlayerId: null,
    message: `You played ${card.number} ${card.shape}`,
  };
}
