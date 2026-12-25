import type { GameView } from "./types";

export type Effect = "card" | "draw" | "shuffle" | "turn" | "special" | "win" | "lose";

const CALLOUTS: Record<number, string> = {
  1: "Hold on!",
  2: "Pick two!",
  5: "Pick three!",
  8: "Suspension!",
  14: "General market!",
};

function counts(v: GameView) {
  const m: Record<string, number> = { [v.you]: v.hand.length };
  for (const o of v.opponents) if (o.status === "playing") m[o.id] = o.count;
  return m;
}

/** Work out which sounds and voice call-outs a change from `prev` to `view` should trigger. */
export function soundEvents(prev: GameView, view: GameView): { effects: Effect[]; drawn: number; lines: string[] } {
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? "Player";
  const effects: Effect[] = [];
  const lines: string[] = [];
  let drawn = 0;

  if (view.round !== prev.round) {
    effects.push("shuffle");
    if (view.turnPlayerId === view.you) effects.push("turn");
    return { effects, drawn, lines };
  }

  if (view.roundOver && !prev.roundOver) {
    const r = view.roundOver;
    if (r.checkedId) lines.push(r.checkedId === view.you ? "Check up!" : `${nameOf(r.checkedId)}, check up!`);
    else if (r.reason === "market") lines.push("Market finished!");
    if (view.winnerId) {
      effects.push(view.winnerId === view.you ? "win" : "lose");
      lines.push(view.winnerId === view.you ? "You win!" : `${nameOf(view.winnerId)} wins!`);
    } else {
      effects.push(r.loserId === view.you ? "lose" : "special");
      lines.push(r.loserId === view.you ? "You are out!" : `${nameOf(r.loserId)} is out!`);
    }
    return { effects, drawn, lines };
  }

  if (view.top.id !== prev.top.id) {
    effects.push("card");
    const n = view.top.number;
    // A "continue" play: the actor also played the previous card because it kept their turn
    // (Hold On, General Market, or Suspension when only two players are active).
    const active = (prev.youStatus === "playing" ? 1 : 0) + prev.opponents.filter((o) => o.status === "playing").length;
    const continued =
      !!prev.turnPlayerId && (prev.top.number === 1 || prev.top.number === 14 || (prev.top.number === 8 && active === 2));
    if (prev.pending && n === prev.pending.number) lines.push("Defended!");
    else if (n === 20) lines.push(view.requestedShape ? `I need ${view.requestedShape}!` : "Whot!");
    else if (CALLOUTS[n]) lines.push(CALLOUTS[n]);
    else if (continued) lines.push("Continue!");
    if (lines.length) effects.push("special");
  } else if (view.marketCount < prev.marketCount) {
    effects.push("draw");
    drawn = prev.marketCount - view.marketCount;
  }

  const now = counts(view);
  const before = counts(prev);
  for (const [id, c] of Object.entries(now)) {
    const was = before[id];
    if (was === undefined || c >= was) continue;
    const who = id === view.you ? "" : `${nameOf(id)}, `;
    if (c === 1) lines.push(`${who}last card!`);
    else if (c === 2) lines.push(`${who}semi last card!`);
  }

  if (view.turnPlayerId === view.you && prev.turnPlayerId !== view.you) effects.push("turn");
  return { effects, drawn, lines };
}
