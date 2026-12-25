import type { TableTheme } from "../whot/types";
import {
  BINGO_BONUS,
  CENTER,
  MAX_SCORELESS,
  RACK_SIZE,
  SIZE,
  type MoveRecord,
  type Placement,
  type Premium,
  type Tile,
  type WordsAction,
  type WordsPlayer,
  type WordsState,
  type WordsView,
} from "./types";

/** One quarter-ish of the standard board; rows 8–14 mirror rows 6–0. */
const LAYOUT = [
  "T..d...T...d..T",
  ".D...t...t...D.",
  "..D...d.d...D..",
  "d..D...d...D..d",
  "....D.....D....",
  ".t...t...t...t.",
  "..d...d.d...d..",
  "T..d...*...d..T",
];
const PREMIUM_CODE: Record<string, Premium> = { T: "TW", D: "DW", "*": "DW", t: "TL", d: "DL" };

export const PREMIUMS: Premium[] = Array.from({ length: SIZE * SIZE }, (_, i) => {
  const r = Math.floor(i / SIZE);
  return PREMIUM_CODE[LAYOUT[r <= 7 ? r : 14 - r][i % SIZE]] ?? null;
});

export const LETTER_VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};
const DISTRIBUTION = "A9B2C2D4E12F2G3H2I9J1K1L4M2N6O8P2Q1R6S4T6U4V2W2X1Y2Z1";
const BLANKS = 2;

export class WordsError extends Error {}

export type IsWord = (word: string) => boolean;

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function makeBag(): Tile[] {
  const tiles: Tile[] = [];
  for (const [, letter, n] of DISTRIBUTION.matchAll(/([A-Z])(\d+)/g))
    for (let i = 0; i < Number(n); i++) tiles.push({ id: `t${tiles.length}`, letter, value: LETTER_VALUES[letter] });
  for (let i = 0; i < BLANKS; i++) tiles.push({ id: `t${tiles.length}`, letter: "", value: 0, blank: true });
  return tiles;
}

const rowOf = (i: number) => Math.floor(i / SIZE);
const colOf = (i: number) => i % SIZE;

export interface PlacedLetter {
  index: number;
  letter: string;
  value: number;
}

export interface PlayResult {
  words: { word: string; score: number }[];
  score: number;
  bingo: boolean;
}

/**
 * Validates a set of newly placed letters against the board and scores it.
 * Premium squares only count for newly placed tiles. Pass `isWord` to check the dictionary.
 */
export function evaluatePlay(board: (Tile | null)[], placed: PlacedLetter[], isWord?: IsWord): PlayResult {
  if (!placed.length) throw new WordsError("Place at least one tile");
  const map = new Map<number, PlacedLetter>();
  for (const p of placed) {
    if (p.index < 0 || p.index >= SIZE * SIZE || !Number.isInteger(p.index)) throw new WordsError("Tile is off the board");
    if (board[p.index]) throw new WordsError("That square is already taken");
    if (map.has(p.index)) throw new WordsError("Two tiles on one square");
    map.set(p.index, p);
  }
  const sameRow = placed.every((p) => rowOf(p.index) === rowOf(placed[0].index));
  const sameCol = placed.every((p) => colOf(p.index) === colOf(placed[0].index));
  if (!sameRow && !sameCol) throw new WordsError("Tiles must be in a single row or column");

  const letterAt = (i: number) => map.get(i)?.letter ?? board[i]?.letter;
  const has = (i: number) => !!letterAt(i);

  const sorted = [...placed].sort((a, b) => a.index - b.index);
  const step = sameRow && placed.length > 1 ? 1 : sameCol && placed.length > 1 ? SIZE : 1;
  for (let i = sorted[0].index; i <= sorted[sorted.length - 1].index; i += step)
    if (!has(i)) throw new WordsError("Tiles must be connected with no gaps");

  const firstMove = board.every((t) => !t);
  if (firstMove) {
    if (!map.has(CENTER)) throw new WordsError("The first word must cover the centre star");
    if (placed.length < 2) throw new WordsError("The first word needs at least two letters");
  } else {
    const touches = placed.some((p) => {
      const r = rowOf(p.index);
      const c = colOf(p.index);
      return (
        (c > 0 && board[p.index - 1]) ||
        (c < SIZE - 1 && board[p.index + 1]) ||
        (r > 0 && board[p.index - SIZE]) ||
        (r < SIZE - 1 && board[p.index + SIZE])
      );
    });
    if (!touches) throw new WordsError("Your word must connect to tiles already on the board");
  }

  const wordAt = (start: number, horizontal: boolean) => {
    const d = horizontal ? 1 : SIZE;
    const canBack = (i: number) => (horizontal ? colOf(i) > 0 : i - SIZE >= 0);
    const canFwd = (i: number) => (horizontal ? colOf(i) < SIZE - 1 : i + SIZE < SIZE * SIZE);
    let s = start;
    while (canBack(s) && has(s - d)) s -= d;
    const cells: number[] = [];
    for (let i = s; ; i += d) {
      cells.push(i);
      if (!canFwd(i) || !has(i + d)) break;
    }
    return cells;
  };

  const mainHorizontal = placed.length > 1 ? sameRow : wordAt(placed[0].index, true).length >= 2;
  const lines: number[][] = [];
  const main = wordAt(placed[0].index, mainHorizontal);
  if (main.length >= 2) lines.push(main);
  for (const p of placed) {
    const cross = wordAt(p.index, !mainHorizontal);
    if (cross.length >= 2) lines.push(cross);
  }
  if (!lines.length) throw new WordsError("Words must be at least two letters");

  const words = lines.map((cells) => {
    let sum = 0;
    let mult = 1;
    for (const i of cells) {
      const fresh = map.get(i);
      const value = fresh ? fresh.value : board[i]!.value;
      const prem = fresh ? PREMIUMS[i] : null;
      sum += value * (prem === "DL" ? 2 : prem === "TL" ? 3 : 1);
      if (prem === "DW") mult *= 2;
      if (prem === "TW") mult *= 3;
    }
    return { word: cells.map(letterAt).join(""), score: sum * mult };
  });

  if (isWord) {
    const bad = words.filter((w) => !isWord(w.word)).map((w) => w.word);
    if (bad.length) throw new WordsError(`Not in the dictionary: ${[...new Set(bad)].join(", ")}`);
  }
  const bingo = placed.length === RACK_SIZE;
  return { words, score: words.reduce((s, w) => s + w.score, 0) + (bingo ? BINGO_BONUS : 0), bingo };
}

/** Turns rack tile placements into letters, checking the tiles belong to the rack. */
export function resolvePlacements(rack: Tile[], placements: Placement[]): PlacedLetter[] {
  const used = new Set<string>();
  return placements.map((p) => {
    const tile = rack.find((t) => t.id === p.tileId);
    if (!tile) throw new WordsError("That tile isn't on your rack");
    if (used.has(tile.id)) throw new WordsError("Each tile can only be placed once");
    used.add(tile.id);
    let letter = tile.letter;
    if (tile.blank) {
      letter = String(p.letter ?? "").toUpperCase();
      if (!/^[A-Z]$/.test(letter)) throw new WordsError("Choose a letter for the blank tile");
    }
    return { index: Number(p.index), letter, value: tile.value };
  });
}

export function rackValue(rack: Tile[]) {
  return rack.reduce((s, t) => s + t.value, 0);
}

export const activePlayers = (s: WordsState) => s.players.filter((p) => !s.left.includes(p.id));
export const currentWordsPlayer = (s: WordsState) => s.players[s.turn];

function draw(s: WordsState, playerId: string) {
  const rack = s.racks[playerId];
  while (rack.length < RACK_SIZE && s.bag.length) rack.push(s.bag.pop()!);
}

function advance(s: WordsState) {
  for (let i = 1; i <= s.players.length; i++) {
    const next = (s.turn + i) % s.players.length;
    if (!s.left.includes(s.players[next].id)) {
      s.turn = next;
      return;
    }
  }
}

const nameOf = (s: WordsState, id: string) => s.players.find((p) => p.id === id)?.name ?? "Player";

function finish(s: WordsState, reason: "out" | "scoreless" | "forfeit", outId?: string) {
  const active = activePlayers(s);
  const adjustments: Record<string, number> = {};
  if (reason !== "forfeit") {
    let others = 0;
    for (const p of active) {
      const v = rackValue(s.racks[p.id]);
      adjustments[p.id] = -v;
      others += v;
    }
    if (outId) adjustments[outId] = others;
    for (const [id, a] of Object.entries(adjustments)) s.scores[id] += a;
  }
  const best = Math.max(...active.map((p) => s.scores[p.id]));
  const winners = active.filter((p) => s.scores[p.id] === best).map((p) => p.id);
  s.over = { reason, adjustments, winners };
  const who = winners.map((id) => nameOf(s, id)).join(" & ");
  s.message =
    reason === "out"
      ? `${nameOf(s, outId!)} used every tile! ${winners.length > 1 ? `It's a tie: ${who}` : `${who} wins`}`
      : reason === "scoreless"
        ? `Six scoreless turns – game over. ${winners.length > 1 ? `It's a tie: ${who}` : `${who} wins`}`
        : `${who} wins – everyone else left`;
}

export function newWordsGame(players: WordsPlayer[], theme: TableTheme = "wood"): WordsState {
  if (players.length < 2 || players.length > 4) throw new WordsError("Naija Words needs 2–4 players");
  const s: WordsState = {
    kind: "words",
    theme,
    players,
    left: [],
    board: Array(SIZE * SIZE).fill(null),
    bag: shuffle(makeBag()),
    racks: {},
    scores: {},
    turn: Math.floor(Math.random() * players.length),
    scoreless: 0,
    history: [],
    lastPlay: [],
    over: null,
    message: "",
    seq: 1,
  };
  for (const p of players) {
    s.racks[p.id] = [];
    s.scores[p.id] = 0;
    draw(s, p.id);
  }
  s.message = `${players[s.turn].name} goes first`;
  return s;
}

export function applyWordsAction(state: WordsState, playerId: string, action: WordsAction, isWord: IsWord): WordsState {
  if (state.over) throw new WordsError("The game is over");
  if (currentWordsPlayer(state).id !== playerId) throw new WordsError("It's not your turn");
  const s = structuredClone(state);
  const rack = s.racks[playerId];
  const name = nameOf(s, playerId);
  let record: MoveRecord;

  if (action.type === "play") {
    const placed = resolvePlacements(rack, action.placements ?? []);
    const result = evaluatePlay(s.board, placed, isWord);
    for (const [i, p] of action.placements.entries()) {
      const tile = rack.find((t) => t.id === p.tileId)!;
      s.board[placed[i].index] = { ...tile, letter: placed[i].letter };
    }
    const usedIds = new Set(action.placements.map((p) => p.tileId));
    s.racks[playerId] = rack.filter((t) => !usedIds.has(t.id));
    s.scores[playerId] += result.score;
    draw(s, playerId);
    s.lastPlay = placed.map((p) => p.index);
    s.scoreless = 0;
    const words = result.words.map((w) => w.word);
    record = { playerId, type: "play", words, score: result.score, count: placed.length, bingo: result.bingo };
    s.message = `${name} played ${words.join(", ")} for ${result.score}${result.bingo ? " – BINGO!" : ""}`;
    s.history.push(record);
    s.seq++;
    if (!s.racks[playerId].length && !s.bag.length) {
      finish(s, "out", playerId);
      return s;
    }
  } else if (action.type === "exchange") {
    const ids = [...new Set(action.tileIds ?? [])];
    if (s.bag.length < RACK_SIZE) throw new WordsError("You can only swap when there are at least 7 tiles in the bag");
    if (!ids.length) throw new WordsError("Choose tiles to swap");
    if (ids.some((id) => !rack.some((t) => t.id === id))) throw new WordsError("That tile isn't on your rack");
    const out = rack.filter((t) => ids.includes(t.id)).map((t) => (t.blank ? { ...t, letter: "" } : t));
    s.racks[playerId] = rack.filter((t) => !ids.includes(t.id));
    draw(s, playerId);
    s.bag.push(...out);
    shuffle(s.bag);
    s.scoreless++;
    s.lastPlay = [];
    record = { playerId, type: "exchange", score: 0, count: ids.length };
    s.message = `${name} swapped ${ids.length} tile${ids.length > 1 ? "s" : ""}`;
    s.history.push(record);
    s.seq++;
  } else if (action.type === "pass") {
    s.scoreless++;
    s.lastPlay = [];
    record = { playerId, type: "pass", score: 0 };
    s.message = `${name} passed`;
    s.history.push(record);
    s.seq++;
  } else {
    throw new WordsError("Unknown move");
  }

  if (s.scoreless >= MAX_SCORELESS) {
    finish(s, "scoreless");
    return s;
  }
  advance(s);
  return s;
}

/** A player left or was kicked: their tiles go back in the bag and play continues without them. */
export function forfeitWords(state: WordsState, playerId: string): WordsState {
  if (state.over || state.left.includes(playerId) || !state.players.some((p) => p.id === playerId)) return state;
  const s = structuredClone(state);
  const wasTurn = currentWordsPlayer(s).id === playerId;
  s.left.push(playerId);
  s.bag.push(...s.racks[playerId].map((t) => (t.blank ? { ...t, letter: "" } : t)));
  shuffle(s.bag);
  s.racks[playerId] = [];
  s.history.push({ playerId, type: "left", score: 0 });
  s.message = `${nameOf(s, playerId)} left the game`;
  s.seq++;
  if (activePlayers(s).length <= 1) {
    finish(s, "forfeit");
    return s;
  }
  if (wasTurn) advance(s);
  return s;
}

export function toWordsView(s: WordsState, you: string): WordsView {
  const winners = s.over?.winners ?? [];
  return {
    kind: "words",
    you,
    theme: s.theme,
    players: s.players,
    eliminated: s.left,
    board: s.board,
    bagCount: s.bag.length,
    rack: s.racks[you] ?? [],
    rackCounts: Object.fromEntries(s.players.map((p) => [p.id, s.racks[p.id]?.length ?? 0])),
    scores: s.scores,
    turnPlayerId: s.over ? null : currentWordsPlayer(s).id,
    scoreless: s.scoreless,
    history: s.history.slice(-30),
    lastPlay: s.lastPlay,
    over: s.over,
    winnerId: winners.length === 1 ? winners[0] : null,
    message: s.message,
    seq: s.seq,
  };
}
