import { advanceTarget, canPlay, cardValue, currentPlayer } from "./engine";
import type { Card, GameAction, GameState, PlayShape } from "./types";
import { PLAY_SHAPES } from "./types";

export type Difficulty = "easy" | "hard";

function bestShape(hand: Card[]): PlayShape {
  const counts = new Map<PlayShape, number>();
  for (const c of hand) if (c.shape !== "whot") counts.set(c.shape, (counts.get(c.shape) ?? 0) + cardValue(c));
  let best: PlayShape = PLAY_SHAPES[Math.floor(Math.random() * PLAY_SHAPES.length)];
  let max = 0;
  for (const [shape, n] of counts) if (n > max) [best, max] = [shape, n];
  return best;
}

export function chooseBotAction(s: GameState, difficulty: Difficulty = "hard"): GameAction {
  const me = currentPlayer(s);
  const hand = s.hands[me.id];
  const playable = hand.filter((c) => canPlay(s, c));
  if (playable.length === 0) return { type: "draw" };

  let pick: Card;
  if (difficulty === "easy") {
    pick = playable[Math.floor(Math.random() * playable.length)];
  } else {
    const nextCount = s.hands[advanceTarget(s)].length;
    const shapeCount = (shape: string) => hand.filter((c) => c.shape === shape).length;
    // In "highest number out" dumping heavy cards matters as much as emptying the hand.
    const weight = s.variant === "highest" ? 1.5 : 0.4;
    const score = (c: Card) => {
      let v = 0;
      if (c.shape === "whot") v -= hand.length > 2 ? 40 : 0;
      if ([1, 14].includes(c.number)) v += hand.length > 1 ? 25 : 0;
      if ([2, 5, 8].includes(c.number)) v += nextCount <= 2 ? 30 : 12;
      v += shapeCount(c.shape) * 3;
      v += cardValue(c) * weight;
      return v;
    };
    pick = [...playable].sort((a, b) => score(b) - score(a))[0];
  }

  return {
    type: "play",
    cardId: pick.id,
    requestShape: pick.shape === "whot" ? bestShape(hand.filter((c) => c.id !== pick.id)) : undefined,
  };
}
