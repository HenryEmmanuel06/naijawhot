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

export type PolyPhase = "roll" | "buy" | "done" | "auction" | "over";

export type PolyAction =
  | { type: "roll" } // roll dice (in jail: roll for doubles)
  | { type: "jailPay" } // pay the fine, then roll
  | { type: "jailCard" } // use a get-out-of-jail card, then roll
  | { type: "buy" }
  | { type: "skip" } // decline to buy -> the property goes to auction
  | { type: "bid"; amount: number }
  | { type: "fold" } // drop out of the auction
  | { type: "build"; space: number } // build a shop on a completed colour set
  | { type: "mortgage"; space: number }
  | { type: "unmortgage"; space: number }
  | { type: "end" };

export interface DrawnCard {
  deck: "surprise" | "blessing";
  text: string;
}

export interface Auction {
  space: number;
  highBid: number;
  highBidder: string | null;
  /** Players who dropped out of bidding. */
  passed: string[];
  /** Index into `players` – who must bid or fold next. */
  next: number;
}

export interface PolyState {
  kind: "poly";
  theme: TableTheme;
  players: PolyPlayer[];
  /** Owner id per space index, or null when for sale. */
  owners: (string | null)[];
  /** Shops built per space index (0–3, only on completed colour sets). */
  shops: number[];
  /** Mortgaged properties pay no rent until unmortgaged. */
  mortgaged: boolean[];
  turn: number;
  phase: PolyPhase;
  dice: [number, number] | null;
  /** Space index awaiting a buy/skip decision. */
  pendingBuy: number | null;
  auction: Auction | null;
  /** Consecutive doubles this turn – the third sends you to Kirikiri. */
  doubles: number;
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
  mortgaged: boolean[];
  turnPlayerId: string | null;
  phase: PolyPhase;
  dice: [number, number] | null;
  pendingBuy: number | null;
  auction: (Auction & { nextId: string }) | null;
  card: DrawnCard | null;
  log: string[];
  /** Players who are bankrupt/left – kept for parity with the other games. */
  eliminated: string[];
  winnerId: string | null;
  seq: number;
}
