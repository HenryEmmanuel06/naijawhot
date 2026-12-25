import { GROUPS, SHOP_COST, SPACES } from "./board";
import { canBuild, JAIL_FINE, MIN_BID } from "./engine";
import type { PolyAction, PolyPlayer, PolyState } from "./types";

const CASH_BUFFER = 120;

/** Who must act next – in an auction it's the bidder, otherwise the turn player. */
export const polyActor = (s: PolyState): PolyPlayer => (s.phase === "auction" ? s.players[s.auction!.next] : s.players[s.turn]);

/** One bot step: bid in auctions, build on complete sets, roll / jail options, buy, end. */
export function choosePolyAction(s: PolyState): PolyAction {
  const p = polyActor(s);

  if (s.phase === "auction") {
    const a = s.auction!;
    const price = SPACES[a.space].price ?? 0;
    const owned = GROUPS[SPACES[a.space].group ?? "brown"].filter((i) => s.owners[i] === p.id).length;
    const completes = SPACES[a.space].group != null && owned === GROUPS[SPACES[a.space].group!].length - 1;
    const next = Math.max(a.highBid + MIN_BID, MIN_BID);
    // Bid up to full price to finish a colour set, ~80% for anything else.
    const cap = Math.floor(price * (completes ? 1 : 0.8));
    return next <= cap && p.cash - next >= CASH_BUFFER ? { type: "bid", amount: next } : { type: "fold" };
  }

  // Build a shop when we hold a colour set and can comfortably afford it.
  if (s.phase === "roll" || s.phase === "done" || s.phase === "buy") {
    const buildable = SPACES.map((sp, i) => ({ sp, i }))
      .filter(({ i }) => canBuild(s, p.id, i))
      .sort((a, b) => s.shops[a.i] - s.shops[b.i] || (SHOP_COST[a.sp.group!] ?? 0) - (SHOP_COST[b.sp.group!] ?? 0));
    const best = buildable[0];
    if (best && p.cash - (SHOP_COST[best.sp.group!] ?? 0) >= CASH_BUFFER * 2) return { type: "build", space: best.i };
    // In trouble? Mortgage the most expensive unmortgaged property with no shops in its set.
    if (s.phase !== "roll" && p.cash < CASH_BUFFER / 2) {
      const i = SPACES.findIndex(
        (sp, j) => sp.kind === "property" && s.owners[j] === p.id && !s.mortgaged[j] && !GROUPS[sp.group ?? "brown"].some((g) => s.shops[g] > 0),
      );
      if (i >= 0) return { type: "mortgage", space: i };
    }
  }

  if (s.phase === "roll") {
    if (p.inJail) {
      if (p.jailFree > 0) return { type: "jailCard" };
      if (p.cash >= JAIL_FINE * 3) return { type: "jailPay" };
    }
    return { type: "roll" };
  }
  if (s.phase === "buy" && s.pendingBuy != null) {
    const sp = SPACES[s.pendingBuy];
    const price = sp.price ?? 0;
    const owned = GROUPS[sp.group ?? "brown"].filter((i) => s.owners[i] === p.id).length;
    const completes = sp.group != null && owned === GROUPS[sp.group].length - 1;
    // Always finish a colour set we can afford; otherwise keep a cash buffer.
    if (completes && p.cash >= price) return { type: "buy" };
    return p.cash - price >= CASH_BUFFER ? { type: "buy" } : { type: "skip" };
  }
  return { type: "end" };
}
