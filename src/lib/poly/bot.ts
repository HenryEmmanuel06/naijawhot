import { GROUPS, SHOP_COST, SPACES } from "./board";
import { canBuild, canSell, JAIL_FINE, MIN_BID, PURCHASABLE } from "./engine";
import type { PolyAction, PolyPlayer, PolyState } from "./types";

const CASH_BUFFER = 120;

/** Who must act next – a pending trade answer, then the auction bidder, then the turn player. */
export const polyActor = (s: PolyState): PolyPlayer => {
  if (s.trade) return s.players.find((p) => p.id === s.trade!.to) ?? s.players[s.turn];
  if (s.phase === "auction") return s.players[s.auction!.next];
  return s.players[s.turn];
};

/** Rough market value of a side of a trade: cash + free cards + list price of properties. */
const sideWorth = (cash: number, spaces: number[], jailFree = 0) => cash + jailFree * 50 + spaces.reduce((t, i) => t + (SPACES[i].price ?? 0), 0);

/** One bot step: answer trades, bid in auctions, build/sell/mortgage, roll / jail options, buy, end. */
export function choosePolyAction(s: PolyState): PolyAction {
  const p = polyActor(s);

  // Answer a trade offer aimed at us: accept only if we come out clearly ahead.
  if (s.trade) {
    const mine = sideWorth(s.trade.takeCash, s.trade.take, s.trade.takeJailFree);
    const theirs = sideWorth(s.trade.giveCash, s.trade.give, s.trade.giveJailFree);
    // Finishing a colour set is worth a premium.
    const completes = s.trade.give.some((i) => {
      const g = SPACES[i].group;
      return g != null && GROUPS[g].filter((j) => s.owners[j] === p.id).length === GROUPS[g].length - 1;
    });
    return { type: "tradeAnswer", accept: theirs > mine * (completes ? 0.85 : 1.15) };
  }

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

  if (s.phase === "roll" || s.phase === "done" || s.phase === "buy") {
    // In debt (normal mode): sell buildings then mortgage until cash is back above zero.
    if (p.cash < 0) {
      const sellable = SPACES.findIndex((_, i) => canSell(s, p.id, i));
      if (sellable >= 0) return { type: "sell", space: sellable };
      const m = SPACES.findIndex(
        (_, i) =>
          PURCHASABLE(i) &&
          s.owners[i] === p.id &&
          !s.mortgaged[i] &&
          !(SPACES[i].group && GROUPS[SPACES[i].group].some((g) => s.shops[g] > 0)),
      );
      if (m >= 0) return { type: "mortgage", space: m };
    }
    // Build a building when we hold a colour set and can comfortably afford it.
    const buildable = SPACES.map((sp, i) => ({ sp, i }))
      .filter(({ i }) => canBuild(s, p.id, i))
      .sort((a, b) => s.shops[a.i] - s.shops[b.i] || (SHOP_COST[a.sp.group!] ?? 0) - (SHOP_COST[b.sp.group!] ?? 0));
    const best = buildable[0];
    if (best && p.cash - (SHOP_COST[best.sp.group!] ?? 0) >= CASH_BUFFER * 2) return { type: "build", space: best.i };
    // In trouble? Sell buildings, then mortgage.
    if (s.phase !== "roll" && p.cash < CASH_BUFFER / 2) {
      const sellable = SPACES.findIndex((_, i) => canSell(s, p.id, i));
      if (sellable >= 0) return { type: "sell", space: sellable };
      const i = SPACES.findIndex(
        (sp, j) =>
          (sp.kind === "property" || sp.kind === "railroad" || sp.kind === "utility") &&
          s.owners[j] === p.id &&
          !s.mortgaged[j] &&
          !GROUPS[sp.group ?? "brown"].some((g) => s.shops[g] > 0),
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
    const completes = sp.group != null && GROUPS[sp.group].filter((i) => s.owners[i] === p.id).length === GROUPS[sp.group].length - 1;
    // Always finish a colour set we can afford; otherwise keep a cash buffer.
    if (completes && p.cash >= price) return { type: "buy" };
    return p.cash - price >= CASH_BUFFER ? { type: "buy" } : { type: "skip" };
  }
  return { type: "end" };
}
