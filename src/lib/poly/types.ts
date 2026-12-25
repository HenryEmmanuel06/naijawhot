import type { TableTheme } from "../whot/types";

export interface PolyPlayerInfo {
  id: string;
  name: string;
  isBot?: boolean;
}

export interface PolyPlayer extends PolyPlayerInfo {
  pos: number;
  cash: number;
  inJail: boolean;
  jailTurns: number;
  /** "Get out of Kirikiri free" cards held. */
  jailFree: number;
  /** Bankrupt or forfeited – out of the game but may keep watching. */
  out: boolean;
  /** Completed trips past GO – the game ends when the leader reaches the lap limit. */
  laps: number;
}

export type PolyPhase = "roll" | "buy" | "done" | "over";

export type PolyAction =
  | { type: "roll" } // roll dice (in jail: roll for doubles)
  | { type: "jailPay" } // pay the fine, then roll
  | { type: "jailCard" } // use a get-out-of-jail card, then roll
  | { type: "buy" }
  | { type: "skip" }
  | { type: "build"; space: number } // build a shop on a completed colour set
  | { type: "end" };

export interface DrawnCard {
  deck: "surprise" | "blessing";
  text: string;
}

export interface PolyState {
  kind: "poly";
  theme: TableTheme;
  players: PolyPlayer[];
  /** Owner id per space index, or null when for sale. */
  owners: (string | null)[];
  /** Shops built per space index (0–3, only on completed colour sets). */
  shops: number[];
  turn: number;
  phase: PolyPhase;
  dice: [number, number] | null;
  /** Space index awaiting a buy/skip decision. */
  pendingBuy: number | null;
  card: DrawnCard | null;
  surpriseDeck: number[];
  blessingDeck: number[];
  log: string[];
  winnerId: string | null;
  seq: number;
}

export interface PolyView {
  kind: "poly";
  you: string;
  theme: TableTheme;
  players: PolyPlayer[];
  owners: (string | null)[];
  shops: number[];
  turnPlayerId: string | null;
  phase: PolyPhase;
  dice: [number, number] | null;
  pendingBuy: number | null;
  card: DrawnCard | null;
  log: string[];
  /** Players who are bankrupt/left – kept for parity with the other games. */
  eliminated: string[];
  winnerId: string | null;
  seq: number;
}
