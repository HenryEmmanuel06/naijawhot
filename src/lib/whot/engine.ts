import type {
  Card,
  GameAction,
  GameState,
  GameView,
  PlayerInfo,
  RoundResult,
  SeatStatus,
  Shape,
  TableTheme,
  Variant,
} from "./types";

const NUMBERS: Record<Shape, number[]> = {
  circle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  triangle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  cross: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  square: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  star: [1, 2, 3, 4, 5, 7, 8],
  whot: [20, 20, 20, 20, 20],
};

export const HAND_SIZE = 5;
const SPECIAL = new Set([1, 2, 5, 8, 14, 20]);

export const CARD_LABELS: Record<number, string> = {
  1: "Hold On",
  2: "Pick Two",
  5: "Pick Three",
  8: "Suspension",
  14: "General Market",
  20: "Whot",
};

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const [shape, nums] of Object.entries(NUMBERS) as [Shape, number[]][]) {
    nums.forEach((n, i) => deck.push({ id: `${shape}-${n}-${i}`, shape, number: n }));
  }
  return deck;
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const cardValue = (c: Card) => (c.shape === "star" ? c.number * 2 : c.number);
export const handValue = (hand: Card[]) => hand.reduce((t, c) => t + cardValue(c), 0);

export const isAlive = (s: GameState, id: string) => !s.eliminated.includes(id);
export const isActive = (s: GameState, id: string) => isAlive(s, id) && !s.safe.includes(id);
export const alivePlayers = (s: GameState) => s.players.filter((p) => isAlive(s, p.id));
export const activePlayers = (s: GameState) => s.players.filter((p) => isActive(s, p.id));

function dealRound(s: GameState) {
  const deck = shuffle(createDeck());
  s.hands = {};
  for (const p of s.players) s.hands[p.id] = isAlive(s, p.id) ? deck.splice(0, HAND_SIZE) : [];
  const [start] = deck.splice(
    deck.findIndex((c) => !SPECIAL.has(c.number)),
    1,
  );
  s.market = deck;
  s.pile = [start];
  s.safe = [];
  s.pending = null;
  s.requestedShape = null;
  s.roundOver = null;
  const alive = alivePlayers(s);
  s.turn = s.players.indexOf(alive[Math.floor(Math.random() * alive.length)]);
  s.message = s.round === 1 ? "Game started" : `Round ${s.round} started`;
}

export function newGame(players: PlayerInfo[], variant: Variant = "check", theme: TableTheme = "wood"): GameState {
  const s: GameState = {
    variant,
    theme,
    round: 1,
    players,
    eliminated: [],
    safe: [],
    hands: {},
    market: [],
    pile: [],
    turn: 0,
    requestedShape: null,
    pending: null,
    roundOver: null,
    winnerId: null,
    message: "",
    seq: 0,
  };
  dealRound(s);
  return s;
}

export function nextRound(state: GameState): GameState {
  if (!state.roundOver || state.winnerId) throw new Error("Round is still in progress");
  const s: GameState = structuredClone(state);
  s.seq++;
  s.round++;
  dealRound(s);
  return s;
}

export const topCard = (s: GameState) => s.pile[s.pile.length - 1];
export const currentPlayer = (s: GameState) => s.players[s.turn];
const nameOf = (s: GameState, id: string) => s.players.find((p) => p.id === id)?.name ?? "Player";

export function canPlay(s: Pick<GameState, "pending" | "requestedShape" | "pile">, card: Card): boolean {
  if (s.pending) return card.number === s.pending.number;
  if (card.shape === "whot") return true;
  if (s.requestedShape) return card.shape === s.requestedShape;
  const top = s.pile[s.pile.length - 1];
  return card.shape === top.shape || card.number === top.number;
}

function advance(s: GameState, steps = 1) {
  let i = s.turn;
  for (let n = 0; n < steps; n++) {
    for (let k = 0; k < s.players.length; k++) {
      i = (i + 1) % s.players.length;
      if (isActive(s, s.players[i].id)) break;
    }
  }
  s.turn = i;
}

export function advanceTarget(s: GameState) {
  const probe = { ...s };
  advance(probe);
  return s.players[probe.turn].id;
}

function drawCards(s: GameState, playerId: string, count: number) {
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (s.market.length === 0) {
      if (s.variant === "highest" || s.pile.length < 2) break;
      const top = s.pile.pop()!;
      s.market = shuffle(s.pile);
      s.pile = [top];
    }
    s.hands[playerId].push(s.market.pop()!);
    drawn++;
  }
  return drawn;
}

function eliminate(s: GameState, loserId: string) {
  s.eliminated.push(loserId);
  const alive = alivePlayers(s);
  if (alive.length === 1) s.winnerId = alive[0].id;
}

function endRound(s: GameState, reason: RoundResult["reason"], checkedId: string | null = null) {
  const candidates = s.players.filter((p) => isActive(s, p.id) && p.id !== checkedId);
  const scores: Record<string, number> = {};
  for (const p of candidates) scores[p.id] = handValue(s.hands[p.id]);
  const loser = [...candidates].sort(
    (a, b) => scores[b.id] - scores[a.id] || s.hands[b.id].length - s.hands[a.id].length,
  )[0];
  s.roundOver = {
    round: s.round,
    reason,
    checkedId,
    loserId: loser.id,
    scores,
    hands: Object.fromEntries(candidates.map((p) => [p.id, [...s.hands[p.id]]])),
  };
  s.pending = null;
  eliminate(s, loser.id);
  const lead =
    reason === "check"
      ? `${nameOf(s, checkedId!)} checked up!`
      : reason === "market"
        ? "Market finished!"
        : `${loser.name} is the last one holding cards.`;
  s.message = s.winnerId
    ? `${lead} ${loser.name} is out. ${nameOf(s, s.winnerId)} wins the game!`
    : `${lead} ${loser.name} is out with ${scores[loser.id]}.`;
}

export function applyAction(state: GameState, playerId: string, action: GameAction): GameState {
  if (state.winnerId || state.roundOver) throw new Error("Round is over");
  const player = currentPlayer(state);
  if (player.id !== playerId) throw new Error("Not your turn");

  const s: GameState = structuredClone(state);
  s.seq++;
  const name = player.name;

  if (action.type === "draw") {
    const amount = s.pending?.amount ?? 1;
    const got = drawCards(s, playerId, amount);
    s.message = `${name} picked ${got} card${got === 1 ? "" : "s"}`;
    s.pending = null;
    if (s.market.length === 0 && (s.variant === "highest" || got < amount)) endRound(s, "market");
    else advance(s);
    return s;
  }

  const hand = s.hands[playerId];
  const idx = hand.findIndex((c) => c.id === action.cardId);
  if (idx < 0) throw new Error("Card not in hand");
  const card = hand[idx];
  if (!canPlay(s, card)) throw new Error("You can't play that card");
  if (card.shape === "whot" && !action.requestShape) throw new Error("Choose a shape to request");

  hand.splice(idx, 1);
  s.pile.push(card);
  s.requestedShape = null;
  const label = `${card.number} ${card.shape}`;

  if (hand.length === 0 && s.variant === "check") {
    endRound(s, "check", playerId);
    return s;
  }

  switch (card.number) {
    case 1:
      s.message = `${name} played Hold On – plays again`;
      break;
    case 2:
    case 5: {
      if (s.pending) {
        // Defending cancels the pick completely – nothing is passed on.
        s.pending = null;
        advance(s);
        s.message = `${name} defended with ${label}! ${currentPlayer(s).name}'s turn`;
        break;
      }
      s.pending = { number: card.number, amount: card.number === 2 ? 2 : 3 };
      advance(s);
      s.message = `${name} played ${label} – ${currentPlayer(s).name} must pick ${s.pending.amount} or defend`;
      break;
    }
    case 8: {
      advance(s);
      const suspended = currentPlayer(s).name;
      advance(s);
      s.message = `${name} played Suspension – ${suspended} is suspended`;
      break;
    }
    case 14:
      for (const p of activePlayers(s)) if (p.id !== playerId) drawCards(s, p.id, 1);
      s.message = `${name} played General Market – everyone picks 1`;
      break;
    case 20:
      s.requestedShape = action.requestShape!;
      advance(s);
      s.message = `${name} played Whot and requested ${action.requestShape}`;
      break;
    default:
      advance(s);
      s.message = `${name} played ${label}`;
  }

  if (hand.length === 0) {
    s.safe.push(playerId);
    s.message = `${name} checked up and is safe!`;
    if (s.players[s.turn].id === playerId) {
      advance(s);
      s.pending = null;
    }
    if (activePlayers(s).length <= 1) {
      endRound(s, "last");
      return s;
    }
  }
  if (s.variant === "highest" && s.market.length === 0) endRound(s, "market");
  return s;
}

/** A player leaving counts as losing the current round. */
export function forfeit(state: GameState, playerId: string): GameState {
  if (state.winnerId || !isAlive(state, playerId)) return state;
  const s: GameState = structuredClone(state);
  s.seq++;
  const name = nameOf(s, playerId);
  if (s.roundOver) {
    eliminate(s, playerId);
  } else {
    s.market.unshift(...s.hands[playerId]);
    s.hands[playerId] = [];
    s.roundOver = { round: s.round, reason: "left", checkedId: null, loserId: playerId, scores: {} };
    s.pending = null;
    eliminate(s, playerId);
  }
  s.message = s.winnerId ? `${name} left. ${nameOf(s, s.winnerId)} wins the game!` : `${name} left the game.`;
  return s;
}

export function seatStatus(s: GameState, id: string): SeatStatus {
  return !isAlive(s, id) ? "out" : s.safe.includes(id) ? "safe" : "playing";
}

export function toView(s: GameState, you: string): GameView {
  const meIdx = s.players.findIndex((p) => p.id === you);
  const ordered = [...s.players.slice(meIdx + 1), ...s.players.slice(0, Math.max(meIdx, 0))];
  return {
    you,
    youStatus: seatStatus(s, you),
    variant: s.variant,
    theme: s.theme,
    round: s.round,
    hand: s.hands[you] ?? [],
    opponents: ordered
      .filter((p) => isAlive(s, p.id) || s.roundOver?.loserId === p.id)
      .map((p) => ({ id: p.id, name: p.name, count: s.hands[p.id]?.length ?? 0, isBot: p.isBot, status: seatStatus(s, p.id) })),
    top: topCard(s),
    marketCount: s.market.length,
    turnPlayerId: s.roundOver || s.winnerId ? null : currentPlayer(s).id,
    requestedShape: s.requestedShape,
    pending: s.pending,
    roundOver: s.roundOver,
    winnerId: s.winnerId,
    players: s.players,
    eliminated: s.eliminated,
    message: s.message,
    seq: s.seq,
  };
}

export function playableIds(v: GameView): Set<string> {
  const ctx = { pending: v.pending, requestedShape: v.requestedShape, pile: [v.top] };
  return new Set(v.hand.filter((c) => canPlay(ctx, c)).map((c) => c.id));
}
