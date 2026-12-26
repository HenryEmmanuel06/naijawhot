import { choosePolyAction, polyActor } from "../src/lib/poly/bot";
import { applyPolyAction, currentPolyPlayer, forfeitPoly, newPolyGame, ownsGroup, rentOf } from "../src/lib/poly/engine";

let turns = 0;
let winners = 0;
let busts = 0;
let auctions = 0;
const GAMES = 300;

for (let g = 0; g < GAMES; g++) {
  let s = newPolyGame([
    { id: "a", name: "A" },
    { id: "b", name: "B" },
    { id: "c", name: "C" },
    { id: "d", name: "D" },
  ]);
  let steps = 0;
  while (!s.winnerId && s.phase !== "over" && steps < 6000) {
    const p = polyActor(s);
    s = applyPolyAction(s, p.id, choosePolyAction(s));
    if (s.phase === "auction") auctions++;
    steps++;
  }
  if (!s.winnerId) {
    console.log(`game ${g}: no winner after ${steps} steps, phase=${s.phase}`, s.players.map((p) => `${p.name} ₦${p.cash}${p.out ? "(out)" : ""}`));
    break;
  }
  turns += steps;
  winners++;
  busts += s.players.filter((p) => p.out).length;
}

// Rent ladder: set doubles, shops multiply, mortgage pays nothing
let s = newPolyGame([{ id: "a", name: "A" }, { id: "b", name: "B" }]);
s.owners[1] = "a";
s.owners[3] = "a";
console.log("group owned:", ownsGroup(s, 1, "a"), "rent x2:", rentOf(s, 1) === 4);
s.shops[1] = 2;
console.log("2 houses rent:", rentOf(s, 1) === 30); // base 2 × 15
s.mortgaged[1] = true;
console.log("mortgaged rent:", rentOf(s, 1) === 0);

// Out-of-turn rejected
try {
  applyPolyAction(s, "b", { type: "roll" });
  console.log("ERROR: out-of-turn roll accepted");
} catch (e) {
  console.log("out-of-turn rejected:", (e as Error).message);
}

// Forfeit ends a 2-player game
s = forfeitPoly(s, "b");
console.log("forfeit winner:", s.winnerId === "a", "props released:", s.owners.every((o) => o !== "b"));

// Jail flow: player in jail escapes via pay/card/doubles within a few turns
s = newPolyGame([{ id: "a", name: "A" }, { id: "b", name: "B" }]);
s.players[0].inJail = true;
for (let i = 0; i < 12 && s.players[0].inJail; i++) {
  const p = polyActor(s);
  s = applyPolyAction(s, p.id, choosePolyAction(s));
}
console.log("jail resolved:", !s.players[0].inJail);

// Trade: a offers a property for ₦100, b accepts
s = newPolyGame([{ id: "a", name: "A" }, { id: "b", name: "B" }]);
s.owners[1] = "a";
const bCash = s.players[1].cash;
s = applyPolyAction(s, "a", { type: "offer", to: "b", giveCash: 0, give: [1], takeCash: 100, take: [] });
console.log("offer pending:", s.trade?.to === "b");
s = applyPolyAction(s, "b", { type: "tradeAnswer", accept: true });
console.log("trade swapped:", s.owners[1] === "b", "cash moved:", s.players[1].cash === bCash - 100);

// Normal mode: lap limit does not end the game, and debt blocks rolling until settled
s = newPolyGame([{ id: "a", name: "A" }, { id: "b", name: "B" }], "wood", "normal");
s.players[0].laps = 99;
s = applyPolyAction(s, "a", { type: "roll" });
console.log("normal mode ignores lap limit:", s.winnerId === null);
s.players[0].cash = -30;
s.phase = "roll";
try {
  applyPolyAction(s, "a", { type: "roll" });
  console.log("ERROR: rolled while in debt");
} catch (e) {
  console.log("debt blocks roll:", (e as Error).message);
}

console.log(`\n${winners}/${GAMES} games finished, avg ${Math.round(turns / Math.max(1, winners))} actions, avg ${(busts / Math.max(1, winners)).toFixed(1)} bankruptcies, ${auctions} auction steps`);

export {};

