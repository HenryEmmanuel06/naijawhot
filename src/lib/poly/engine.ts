import type { TableTheme } from "../whot/types";
import { BLESSING, BOARD_SIZE, GO, GROUPS, JAIL, MAX_SHOPS, SHOP_COST, SHOP_RENT, SPACES, SURPRISE, type CardEffect } from "./board";
import type { PolyAction, PolyPlayer, PolyPlayerInfo, PolyState, PolyView } from "./types";

export class PolyError extends Error {}

export const START_CASH = 1500;
export const GO_AMOUNT = 200;
export const JAIL_FINE = 50;
export const MAX_JAIL_TURNS = 3;
/** The game ends when the leading player completes this many laps; richest player wins. */
export const LAST_STOP = 10;

const rollDice = (): [number, number] => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newPolyGame(players: PolyPlayerInfo[], theme: TableTheme = "wood"): PolyState {
  return {
    kind: "poly",
    theme,
    players: players.map((p) => ({ ...p, pos: GO, cash: START_CASH, inJail: false, jailTurns: 0, jailFree: 0, out: false, laps: 0 })),
    owners: SPACES.map(() => null),
    shops: SPACES.map(() => 0),
    turn: 0,
    phase: "roll",
    dice: null,
    pendingBuy: null,
    card: null,
    surpriseDeck: shuffle(SURPRISE.map((_, i) => i)),
    blessingDeck: shuffle(BLESSING.map((_, i) => i)),
    log: [`Game started – everyone gets ₦${START_CASH}`],
    winnerId: null,
    seq: 1,
  };
}

export const currentPolyPlayer = (s: PolyState) => s.players[s.turn];

export const ownsGroup = (s: { owners: (string | null)[] }, spaceIndex: number, ownerId: string) => {
  const group = SPACES[spaceIndex].group;
  return !!group && GROUPS[group].every((i) => s.owners[i] === ownerId);
};

/**
 * Rent for a space: base × shop multiplier, or ×2 when the owner holds the
 * full colour set with no shops yet – like the real game.
 */
export const rentOf = (s: { owners: (string | null)[]; shops?: number[] }, spaceIndex: number) => {
  const sp = SPACES[spaceIndex];
  if (sp.kind !== "property") return 0;
  const shops = s.shops?.[spaceIndex] ?? 0;
  if (shops > 0) return (sp.rent ?? 0) * SHOP_RENT[shops];
  return (sp.rent ?? 0) * (ownsGroup(s, spaceIndex, s.owners[spaceIndex] ?? "") ? 2 : 1);
};

/** Can this player build a shop on `spaceIndex` right now? */
export const canBuild = (s: { owners: (string | null)[]; shops: number[] }, playerId: string, spaceIndex: number) => {
  const sp = SPACES[spaceIndex];
  return sp.kind === "property" && s.owners[spaceIndex] === playerId && s.shops[spaceIndex] < MAX_SHOPS && ownsGroup(s, spaceIndex, playerId);
};

const log = (s: PolyState, msg: string) => {
  s.log.push(msg);
  if (s.log.length > 40) s.log.shift();
};

const active = (s: PolyState) => s.players.filter((p) => !p.out);

/** Cash + property + shops – decides the winner when the lap limit hits. */
export const worthOf = (s: PolyState, id: string) =>
  (s.players.find((p) => p.id === id)?.cash ?? 0) +
  SPACES.reduce((t, sp, i) => t + (s.owners[i] === id ? (sp.price ?? 0) + s.shops[i] * (SHOP_COST[sp.group ?? "brown"] ?? 0) : 0), 0);

function checkWinner(s: PolyState) {
  const alive = active(s);
  if (alive.length <= 1 && s.players.length > 1) {
    s.winnerId = alive[0]?.id ?? null;
    s.phase = "over";
    log(s, s.winnerId ? `${alive[0].name} wins the game!` : "Nobody survived – game over");
    return;
  }
  // Last stop: when the leader finishes the lap limit, the richest player wins.
  if (alive.some((p) => p.laps >= LAST_STOP)) {
    const winner = [...alive].sort((a, b) => worthOf(s, b.id) - worthOf(s, a.id))[0];
    s.winnerId = winner?.id ?? null;
    s.phase = "over";
    log(s, `Last stop! ${winner?.name ?? "Nobody"} is richest and wins the game!`);
  }
}

function bankrupt(s: PolyState, p: PolyPlayer) {
  p.out = true;
  p.inJail = false;
  p.cash = 0;
  s.owners = s.owners.map((o, i) => {
    if (o === p.id) s.shops[i] = 0;
    return o === p.id ? null : o;
  });
  log(s, `${p.name} is bankrupt – out of the game!`);
}

/** Charge a player; `to` is the creditor's player id (undefined = the bank). */
function charge(s: PolyState, p: PolyPlayer, amount: number, to?: string) {
  p.cash -= amount;
  const creditor = to ? s.players.find((x) => x.id === to) : undefined;
  if (creditor) creditor.cash += amount;
  log(s, `${p.name} paid ₦${amount}${creditor ? ` to ${creditor.name}` : ""}`);
  if (p.cash < 0) bankrupt(s, p);
}

function sendToJail(s: PolyState, p: PolyPlayer) {
  p.pos = JAIL;
  p.inJail = true;
  p.jailTurns = 0;
  log(s, `${p.name} was sent to Kirikiri!`);
}

function moveBy(s: PolyState, p: PolyPlayer, steps: number) {
  const from = p.pos;
  p.pos = (p.pos + steps) % BOARD_SIZE;
  if (p.pos < from) {
    p.laps++;
    p.cash += GO_AMOUNT;
    log(s, `${p.name} passed GO and collected ₦${GO_AMOUNT}`);
  }
}

function moveTo(s: PolyState, p: PolyPlayer, pos: number) {
  if (pos < p.pos) {
    p.laps++;
    p.cash += GO_AMOUNT;
    log(s, `${p.name} passed GO and collected ₦${GO_AMOUNT}`);
  }
  p.pos = pos;
}

function drawCard(s: PolyState, p: PolyPlayer, deck: "surprise" | "blessing") {
  const cards = deck === "surprise" ? SURPRISE : BLESSING;
  const order = deck === "surprise" ? s.surpriseDeck : s.blessingDeck;
  const card: CardEffect = cards[order[0] % cards.length];
  order.push(order.shift()!); // cycle the deck
  s.card = { deck, text: card.text };
  log(s, `${p.name}: ${card.text}`);
  if (card.jail) return sendToJail(s, p);
  if (card.jailFree) p.jailFree++;
  if (card.collect) p.cash += card.collect;
  if (card.collectEach)
    for (const q of s.players) if (q.id !== p.id && !q.out) charge(s, q, Math.min(card.collectEach, Math.max(0, q.cash)), p.id);
  if (card.pay) charge(s, p, card.pay);
  if (card.move != null) {
    moveTo(s, p, card.move);
    resolveLanding(s, p);
  } else if (card.back) {
    p.pos = (p.pos - card.back + BOARD_SIZE) % BOARD_SIZE;
    resolveLanding(s, p);
  }
}

/**
 * Resolve whatever the player landed on. May set `phase` to "buy" for an
 * unowned property; the caller leaves it "done" otherwise.
 */
function resolveLanding(s: PolyState, p: PolyPlayer) {
  if (p.out || s.phase === "buy") return;
  const sp = SPACES[p.pos];
  switch (sp.kind) {
    case "gotojail":
      sendToJail(s, p);
      return;
    case "tax":
      charge(s, p, sp.amount ?? 0);
      return;
    case "surprise":
    case "blessing":
      drawCard(s, p, sp.kind);
      return;
    case "property": {
      const owner = s.owners[p.pos];
      if (!owner) {
        s.phase = "buy";
        s.pendingBuy = p.pos;
      } else if (owner !== p.id) {
        charge(s, p, rentOf(s, p.pos), owner);
      }
      return;
    }
  }
}

function nextTurn(s: PolyState) {
  do {
    s.turn = (s.turn + 1) % s.players.length;
  } while (s.players[s.turn].out);
  s.phase = "roll";
  s.pendingBuy = null;
}

export function applyPolyAction(state: PolyState, playerId: string, action: PolyAction): PolyState {
  const s = structuredClone(state);
  if (s.phase === "over") throw new PolyError("The game is over");
  const p = currentPolyPlayer(s);
  if (p.id !== playerId) throw new PolyError("It's not your turn");
  if (p.out) throw new PolyError("You are out of this game");
  s.card = null;

  switch (action.type) {
    case "roll": {
      if (s.phase !== "roll") throw new PolyError("You already rolled");
      const [a, b] = rollDice();
      s.dice = [a, b];
      if (!p.inJail) {
        s.phase = "done";
        moveBy(s, p, a + b);
        resolveLanding(s, p);
        break;
      }
      if (a === b) {
        p.inJail = false;
        p.jailTurns = 0;
        log(s, `${p.name} rolled doubles and left Kirikiri`);
        s.phase = "done";
        moveBy(s, p, a + b);
        resolveLanding(s, p);
      } else if (++p.jailTurns >= MAX_JAIL_TURNS) {
        p.inJail = false;
        p.jailTurns = 0;
        charge(s, p, JAIL_FINE); // must pay on the third attempt, even if it busts them
        if (!p.out) {
          log(s, `${p.name} paid the fine and left Kirikiri`);
          s.phase = "done";
          moveBy(s, p, a + b);
          resolveLanding(s, p);
        }
      } else {
        log(s, `${p.name} stayed in Kirikiri (${p.jailTurns}/${MAX_JAIL_TURNS})`);
        s.phase = "done";
      }
      break;
    }
    case "jailPay": {
      if (s.phase !== "roll" || !p.inJail) throw new PolyError("You are not in Kirikiri");
      if (p.cash < JAIL_FINE) throw new PolyError("Not enough cash – roll for doubles instead");
      charge(s, p, JAIL_FINE);
      p.inJail = false;
      p.jailTurns = 0;
      const [a, b] = rollDice();
      s.dice = [a, b];
      s.phase = "done";
      moveBy(s, p, a + b);
      resolveLanding(s, p);
      break;
    }
    case "jailCard": {
      if (s.phase !== "roll" || !p.inJail) throw new PolyError("You are not in Kirikiri");
      if (!p.jailFree) throw new PolyError("You have no free card");
      p.jailFree--;
      p.inJail = false;
      p.jailTurns = 0;
      log(s, `${p.name} used a Get Out of Kirikiri card`);
      const [a, b] = rollDice();
      s.dice = [a, b];
      s.phase = "done";
      moveBy(s, p, a + b);
      resolveLanding(s, p);
      break;
    }
    case "buy": {
      if (s.phase !== "buy" || s.pendingBuy == null) throw new PolyError("Nothing to buy");
      const sp = SPACES[s.pendingBuy];
      if (p.cash < (sp.price ?? 0)) throw new PolyError("Not enough cash");
      p.cash -= sp.price ?? 0;
      s.owners[s.pendingBuy] = p.id;
      log(s, `${p.name} bought ${sp.name} for ₦${sp.price}`);
      s.phase = "done";
      s.pendingBuy = null;
      break;
    }
    case "build": {
      const i = action.space;
      if (i == null || !canBuild(s, p.id, i)) throw new PolyError("You can't build there");
      const cost = SHOP_COST[SPACES[i].group ?? "brown"];
      if (p.cash < cost) throw new PolyError("Not enough cash");
      p.cash -= cost;
      s.shops[i]++;
      log(s, `${p.name} built a shop on ${SPACES[i].name} for ₦${cost}`);
      break;
    }
    case "skip": {
      if (s.phase !== "buy") throw new PolyError("Nothing to skip");
      s.phase = "done";
      s.pendingBuy = null;
      break;
    }
    case "end": {
      if (s.phase !== "done") throw new PolyError("Finish your move first");
      nextTurn(s);
      break;
    }
  }

  // If the active player went bust during their turn, move on automatically.
  if (p.out) nextTurn(s);
  checkWinner(s);
  s.seq++;
  return s;
}

/** Player left or was kicked – treat as bankruptcy so the game can continue. */
export function forfeitPoly(state: PolyState, playerId: string): PolyState {
  const s = structuredClone(state);
  const p = s.players.find((x) => x.id === playerId);
  if (!p || p.out) return s;
  p.out = true;
  p.inJail = false;
  s.owners = s.owners.map((o, i) => {
    if (o === p.id) s.shops[i] = 0;
    return o === p.id ? null : o;
  });
  log(s, `${p.name} left the game`);
  if (currentPolyPlayer(s).id === playerId && s.phase !== "over") nextTurn(s);
  checkWinner(s);
  s.seq++;
  return s;
}

export function toPolyView(s: PolyState, you: string): PolyView {
  return {
    kind: "poly",
    you,
    theme: s.theme,
    players: s.players,
    owners: s.owners,
    shops: s.shops,
    turnPlayerId: s.winnerId ? null : (s.players[s.turn]?.id ?? null),
    phase: s.phase,
    dice: s.dice,
    pendingBuy: s.pendingBuy,
    card: s.card,
    log: s.log.slice(-8),
    eliminated: s.players.filter((p) => p.out).map((p) => p.id),
    winnerId: s.winnerId,
    seq: s.seq,
  };
}
