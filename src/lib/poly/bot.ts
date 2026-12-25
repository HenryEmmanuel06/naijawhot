import { GROUPS, SHOP_COST, SPACES } from "./board";
import { canBuild, JAIL_FINE } from "./engine";
import type { PolyAction, PolyState } from "./types";

const CASH_BUFFER = 120;

/** One bot step: build on complete sets, roll / pay-or-roll in jail, buy sensible properties, end the turn. */
export function choosePolyAction(s: PolyState): PolyAction {
  const p = s.players[s.turn];

  // Build a shop when we hold a colour set and can comfortably afford it –
  // spread evenly by always building on the least-built member.
  if (s.phase === "roll" || s.phase === "done" || s.phase === "buy") {
    const buildable = SPACES.map((sp, i) => ({ sp, i }))
      .filter(({ i }) => canBuild(s, p.id, i))
      .sort((a, b) => s.shops[a.i] - s.shops[b.i] || (SHOP_COST[a.sp.group!] ?? 0) - (SHOP_COST[b.sp.group!] ?? 0));
    const best = buildable[0];
    if (best && p.cash - (SHOP_COST[best.sp.group!] ?? 0) >= CASH_BUFFER * 2) return { type: "build", space: best.i };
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
