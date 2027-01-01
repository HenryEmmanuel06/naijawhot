export type Shape = "circle" | "triangle" | "cross" | "square" | "star" | "whot";
export type PlayShape = Exclude<Shape, "whot">;

export const PLAY_SHAPES: PlayShape[] = ["circle", "triangle", "cross", "square", "star"];

/** check: round ends when someone checks up. highest: round ends when the market finishes. */
export type Variant = "check" | "highest";

export const VARIANT_LABELS: Record<Variant, string> = {
  check: "Till someone checks",
  highest: "Highest number out",
};

export const TABLE_THEMES = {
  wood: "Classic Wood",
  felt: "Green Felt",
  royal: "Royal Purple",
  night: "Midnight Blue",
  sand: "Desert Sand",
} as const;

export type TableTheme = keyof typeof TABLE_THEMES;

export const KICK_AFTER_SECONDS = 200;

export interface Card {
  id: string;
  shape: Shape;
  number: number;
}

export interface PlayerInfo {
  id: string;
  name: string;
  isBot?: boolean;
}

export interface PendingPick {
  number: 2 | 5;
  amount: number;
}

export interface RoundResult {
  round: number;
  reason: "check" | "market" | "last" | "left";
  checkedId: string | null;
  loserId: string;
  scores: Record<string, number>;
  hands?: Record<string, Card[]>;
}

export interface GameState {
  variant: Variant;
  theme: TableTheme;
  round: number;
  players: PlayerInfo[];
  eliminated: string[];
  safe: string[];
  hands: Record<string, Card[]>;
  market: Card[];
  pile: Card[];
  turn: number;
  requestedShape: PlayShape | null;
  pending: PendingPick | null;
  roundOver: RoundResult | null;
  winnerId: string | null;
  message: string;
  seq: number;
}

export type GameAction =
  | { type: "play"; cardId: string; requestShape?: PlayShape }
  | { type: "draw" };

export type SeatStatus = "playing" | "safe" | "out";

export interface OpponentView {
  id: string;
  name: string;
  count: number;
  isBot?: boolean;
  status: SeatStatus;
}

export interface GameView {
  you: string;
  youStatus: SeatStatus;
  variant: Variant;
  theme: TableTheme;
  round: number;
  hand: Card[];
  opponents: OpponentView[];
  top: Card;
  marketCount: number;
  turnPlayerId: string | null;
  requestedShape: PlayShape | null;
  pending: PendingPick | null;
  roundOver: RoundResult | null;
  winnerId: string | null;
  players: PlayerInfo[];
  eliminated: string[];
  message: string;
  seq: number;
}
