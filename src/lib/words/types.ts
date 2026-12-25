import type { TableTheme } from "../whot/types";

export const SIZE = 15;
export const CENTER = 7 * SIZE + 7;
export const RACK_SIZE = 7;
export const BINGO_BONUS = 50;
/** Tournament rule: the game ends after six successive scoreless turns. */
export const MAX_SCORELESS = 6;

export type Premium = "TW" | "DW" | "TL" | "DL" | null;

export interface Tile {
  id: string;
  /** Letter shown on the tile. Blanks have "" on the rack and get a letter when played. */
  letter: string;
  value: number;
  blank?: boolean;
}

export interface WordsPlayer {
  id: string;
  name: string;
  isBot?: boolean;
}

export interface Placement {
  tileId: string;
  index: number;
  /** Required for blank tiles: the letter it stands for. */
  letter?: string;
}

export type WordsAction =
  | { type: "play"; placements: Placement[] }
  | { type: "exchange"; tileIds: string[] }
  | { type: "pass" };

export interface MoveRecord {
  playerId: string;
  type: "play" | "exchange" | "pass" | "left";
  words?: string[];
  score: number;
  count?: number;
  bingo?: boolean;
}

export interface WordsOver {
  reason: "out" | "scoreless" | "forfeit";
  /** End-of-game rack adjustments per player (negative = unplayed tiles subtracted). */
  adjustments: Record<string, number>;
  winners: string[];
}

export interface WordsState {
  kind: "words";
  theme: TableTheme;
  players: WordsPlayer[];
  /** Players who left or were kicked – skipped and can't win. */
  left: string[];
  board: (Tile | null)[];
  bag: Tile[];
  racks: Record<string, Tile[]>;
  scores: Record<string, number>;
  turn: number;
  scoreless: number;
  history: MoveRecord[];
  lastPlay: number[];
  over: WordsOver | null;
  message: string;
  seq: number;
}

export interface WordsView {
  kind: "words";
  you: string;
  theme: TableTheme;
  players: WordsPlayer[];
  eliminated: string[];
  board: (Tile | null)[];
  bagCount: number;
  rack: Tile[];
  rackCounts: Record<string, number>;
  scores: Record<string, number>;
  turnPlayerId: string | null;
  scoreless: number;
  history: MoveRecord[];
  lastPlay: number[];
  over: WordsOver | null;
  /** Single winner, or null for a tie / game in progress (kept for parity with Whot views). */
  winnerId: string | null;
  message: string;
  seq: number;
}
