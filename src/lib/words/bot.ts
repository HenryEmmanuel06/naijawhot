import { evaluatePlay, LETTER_VALUES } from "./engine";
import { CENTER, RACK_SIZE, SIZE, type Placement, type Tile, type WordsAction, type WordsState } from "./types";

const A = 65;
const ALL = (1 << 26) - 1;
const BLANK = 26;

/** Compact first-child / next-sibling trie in typed arrays (~4 MB for the full word list). */
export class Trie {
  letter: Uint8Array;
  child: Int32Array;
  sibling: Int32Array;
  term: Uint8Array;
  size = 1;

  constructor(words: Iterable<string>) {
    let cap = 1 << 19;
    this.letter = new Uint8Array(cap);
    this.child = new Int32Array(cap).fill(-1);
    this.sibling = new Int32Array(cap).fill(-1);
    this.term = new Uint8Array(cap);
    const grow = () => {
      cap *= 2;
      const l = new Uint8Array(cap);
      l.set(this.letter);
      const c = new Int32Array(cap).fill(-1);
      c.set(this.child);
      const s = new Int32Array(cap).fill(-1);
      s.set(this.sibling);
      const t = new Uint8Array(cap);
      t.set(this.term);
      Object.assign(this, { letter: l, child: c, sibling: s, term: t });
    };
    for (const w of words) {
      let node = 0;
      for (let i = 0; i < w.length; i++) {
        const ch = w.charCodeAt(i) - A;
        let next = this.next(node, ch);
        if (next < 0) {
          if (this.size >= cap) grow();
          next = this.size++;
          this.letter[next] = ch;
          this.sibling[next] = this.child[node];
          this.child[node] = next;
        }
        node = next;
      }
      this.term[node] = 1;
    }
  }

  next(node: number, ch: number) {
    for (let c = this.child[node]; c >= 0; c = this.sibling[c]) if (this.letter[c] === ch) return c;
    return -1;
  }

  has(word: string) {
    let node = 0;
    for (let i = 0; i < word.length && node >= 0; i++) node = this.next(node, word.charCodeAt(i) - A);
    return node >= 0 && this.term[node] === 1;
  }
}

interface Candidate {
  cells: { index: number; letter: string; blank: boolean }[];
}

/** Every legal play for this rack (Appel & Jacobson, 1988), in both directions. */
export function generateMoves(board: (Tile | null)[], rackTiles: Tile[], trie: Trie): Candidate[] {
  const letters: (string | undefined)[] = board.map((t) => t?.letter);
  const rack = new Array<number>(27).fill(0);
  for (const t of rackTiles) rack[t.blank ? BLANK : t.letter.charCodeAt(0) - A]++;
  const empty = letters.every((l) => !l);
  const out: Candidate[] = [];

  for (const across of [true, false]) {
    const at = (r: number, c: number) => (across ? r * SIZE + c : c * SIZE + r);
    const get = (r: number, c: number) => (r < 0 || r >= SIZE || c < 0 || c >= SIZE ? undefined : letters[at(r, c)]);

    // Cross-checks: which letters may go on each empty square given the perpendicular word.
    const cross = new Int32Array(SIZE * SIZE).fill(ALL);
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        if (get(r, c) || (!get(r - 1, c) && !get(r + 1, c))) continue;
        let up = "";
        for (let k = r - 1; get(k, c); k--) up = get(k, c) + up;
        let down = "";
        for (let k = r + 1; get(k, c); k++) down += get(k, c);
        let mask = 0;
        for (let ch = 0; ch < 26; ch++) if (trie.has(up + String.fromCharCode(A + ch) + down)) mask |= 1 << ch;
        cross[r * SIZE + c] = mask;
      }

    const isAnchor = (r: number, c: number) =>
      !get(r, c) &&
      (empty ? at(r, c) === CENTER : !!(get(r - 1, c) || get(r + 1, c) || get(r, c - 1) || get(r, c + 1)));

    for (let r = 0; r < SIZE; r++) {
      const partial: { letter: string; blank: boolean; fresh: boolean }[] = [];

      const record = (endCol: number) => {
        const start = endCol - partial.length + 1;
        const cells = partial
          .map((p, i) => ({ ...p, index: at(r, start + i) }))
          .filter((p) => p.fresh)
          .map(({ index, letter, blank }) => ({ index, letter, blank }));
        if (cells.length && partial.length >= 2) out.push({ cells });
      };

      const tryLetters = (node: number, c: number, cont: (child: number) => void) => {
        const mask = cross[r * SIZE + c];
        for (let ch = trie.child[node]; ch >= 0; ch = trie.sibling[ch]) {
          const l = trie.letter[ch];
          if (!(mask & (1 << l))) continue;
          const letter = String.fromCharCode(A + l);
          if (rack[l] > 0) {
            rack[l]--;
            partial.push({ letter, blank: false, fresh: true });
            cont(ch);
            partial.pop();
            rack[l]++;
          }
          if (rack[BLANK] > 0) {
            rack[BLANK]--;
            partial.push({ letter, blank: true, fresh: true });
            cont(ch);
            partial.pop();
            rack[BLANK]++;
          }
        }
      };

      const extendRight = (node: number, c: number, anchor: number) => {
        const here = get(r, c);
        if (c >= SIZE || !here) {
          if (c > anchor && trie.term[node]) record(c - 1);
          if (c < SIZE) tryLetters(node, c, (child) => extendRight(child, c + 1, anchor));
          return;
        }
        const child = trie.next(node, here.charCodeAt(0) - A);
        if (child < 0) return;
        partial.push({ letter: here, blank: false, fresh: false });
        extendRight(child, c + 1, anchor);
        partial.pop();
      };

      // The prefix left of the anchor sits on non-anchor squares, which have no neighbours,
      // so any letter is allowed there (no cross-check needed).
      const leftPart = (node: number, limit: number, anchor: number) => {
        extendRight(node, anchor, anchor);
        if (limit <= 0) return;
        for (let ch = trie.child[node]; ch >= 0; ch = trie.sibling[ch]) {
          const l = trie.letter[ch];
          const letter = String.fromCharCode(A + l);
          for (const blank of [false, true]) {
            const idx = blank ? BLANK : l;
            if (rack[idx] <= 0) continue;
            rack[idx]--;
            partial.push({ letter, blank, fresh: true });
            leftPart(ch, limit - 1, anchor);
            partial.pop();
            rack[idx]++;
          }
        }
      };

      for (let c = 0; c < SIZE; c++) {
        if (!isAnchor(r, c)) continue;
        if (get(r, c - 1)) {
          let s = c - 1;
          while (get(r, s - 1)) s--;
          let node = 0;
          for (let k = s; k < c && node >= 0; k++) {
            node = trie.next(node, get(r, k)!.charCodeAt(0) - A);
            partial.push({ letter: get(r, k)!, blank: false, fresh: false });
          }
          if (node >= 0) extendRight(node, c, c);
          partial.length = 0;
        } else {
          let limit = 0;
          for (let k = c - 1; k >= 0 && !get(r, k) && !isAnchor(r, k); k--) limit++;
          leftPart(0, Math.min(limit, RACK_SIZE - 1), c);
        }
      }
    }
  }
  return out;
}

export type WordsDifficulty = "easy" | "hard";

/** Picks the bot's move: the top-scoring play on hard, a modest one on easy. */
export function chooseWordsMove(s: WordsState, trie: Trie, difficulty: WordsDifficulty = "hard"): WordsAction {
  const me = s.players[s.turn].id;
  const rack = s.racks[me];
  const scored: { placements: Placement[]; score: number }[] = [];
  const seen = new Set<string>();

  for (const cand of generateMoves(s.board, rack, trie)) {
    const key = cand.cells.map((c) => `${c.index}${c.letter}${c.blank ? "*" : ""}`).sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    let score: number;
    try {
      const placed = cand.cells.map((c) => ({ index: c.index, letter: c.letter, value: c.blank ? 0 : LETTER_VALUES[c.letter] }));
      score = evaluatePlay(s.board, placed).score;
    } catch {
      continue;
    }
    const pool = [...rack];
    const placements = cand.cells.map((c) => {
      const i = pool.findIndex((t) => (c.blank ? t.blank : !t.blank && t.letter === c.letter));
      const tile = pool.splice(i, 1)[0];
      return { tileId: tile.id, index: c.index, ...(c.blank ? { letter: c.letter } : {}) };
    });
    scored.push({ placements, score });
  }

  if (scored.length) {
    scored.sort((a, b) => b.score - a.score);
    const pick =
      difficulty === "hard" ? scored[0] : scored[Math.floor(scored.length * (0.35 + Math.random() * 0.4))] ?? scored[0];
    return { type: "play", placements: pick.placements };
  }
  if (s.bag.length >= RACK_SIZE) {
    const swap = rack.filter((t) => !t.blank && !"ESR".includes(t.letter));
    return { type: "exchange", tileIds: (swap.length ? swap : rack).map((t) => t.id) };
  }
  return { type: "pass" };
}
