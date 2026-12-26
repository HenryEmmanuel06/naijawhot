import type { TableTheme } from "../whot/types";
import { BLESSING, BOARD_SIZE, GO, GROUPS, JAIL, MAX_SHOPS, RAILROAD_RENT, SHOP_COST, SHOP_RENT, SPACES, SURPRISE, UTILITY_MULT, type CardEffect } from "./board";
import type { PolyAction, PolyPlayer, PolyPlayerInfo, PolyState, PolyView } from "./types";

export class PolyError extends Error {}

export const START_CASH = 1500;
export const GO_AMOUNT = 200;
export const JAIL_FINE = 50;
export const MAX_JAIL_TURNS = 3;
export const MIN_BID = 10;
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

export function newPolyGame(players: PolyPlayerInfo[], theme: TableTheme = "wood", mode: "quick" | "normal" = "quick"): PolyState {
  return {
    kind: "poly",
    theme,
    mode,
    players: players.map((p) => ({ ...p, pos: GO, cash: START_CASH, inJail: false, jailTurns: 0, jailFree: 0, out: false, laps: 0 })),
    owners: SPACES.map(() => null),
    shops: SPACES.map(() => 0),
    mortgaged: SPACES.map(() => false),
    turn: 0,
    phase: "roll",
    dice: null,
    pendingBuy: null,
    auction: null,
    trade: null,
    doubles: 0,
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

/** Spaces that can be bought, auctioned, rented, mortgaged and traded. */
export const PURCHASABLE = (i: number) => {
  const k = SPACES[i].kind;
  return k === "property" || k === "railroad" || k === "utility";
};

/** Spaces in the same colour group as `spaceIndex`. */
const groupOf = (spaceIndex: number) => GROUPS[SPACES[spaceIndex].group ?? "brown"];

/** How many of a kind (railroad / utility) the owner holds – rent scales with it. */
const countOwned = (s: { owners: (string | null)[] }, kind: "railroad" | "utility", ownerId: string) =>
  SPACES.reduce((n, sp, i) => n + (sp.kind === kind && s.owners[i] === ownerId ? 1 : 0), 0);

/**
 * Rent for a space:
 * - property: base × building multiplier, or ×2 on a full colour set with no buildings
 * - railroad: ₦25 / 50 / 100 / 200 by stations owned
 * - utility: 4× or 10× the dice roll
 * Mortgaged properties earn nothing.
 */
export const rentOf = (s: { owners: (string | null)[]; shops?: number[]; mortgaged?: boolean[] }, spaceIndex: number, diceSum = 7) => {
  const sp = SPACES[spaceIndex];
  if (!PURCHASABLE(spaceIndex) || s.mortgaged?.[spaceIndex]) return 0;
  const owner = s.owners[spaceIndex] ?? "";
  if (sp.kind === "railroad") return RAILROAD_RENT[Math.max(0, countOwned(s, "railroad", owner) - 1)];
  if (sp.kind === "utility") return UTILITY_MULT[Math.min(1, countOwned(s, "utility", owner) - 1)] * diceSum;
  const shops = s.shops?.[spaceIndex] ?? 0;
  if (shops > 0) return (sp.rent ?? 0) * SHOP_RENT[shops];
  return (sp.rent ?? 0) * (ownsGroup(s, spaceIndex, owner) ? 2 : 1);
};

/**
 * Can this player build a shop on `spaceIndex`? Requires the full colour set,
 * nothing in the set mortgaged, and even building across the group.
 */
export const canBuild = (s: { owners: (string | null)[]; shops: number[]; mortgaged?: boolean[] }, playerId: string, spaceIndex: number) => {
  const sp = SPACES[spaceIndex];
  if (sp.kind !== "property" || s.owners[spaceIndex] !== playerId || s.shops[spaceIndex] >= MAX_SHOPS) return false;
  if (!ownsGroup(s, spaceIndex, playerId)) return false;
  const group = groupOf(spaceIndex);
  if (group.some((i) => s.mortgaged?.[i])) return false;
  return s.shops[spaceIndex] === Math.min(...group.map((i) => s.shops[i]));
};

/** Can this player sell a building back to the bank? Buildings come off evenly too – sell the most-built in the set first. */
export const canSell = (s: { owners: (string | null)[]; shops: number[] }, playerId: string, spaceIndex: number) =>
  s.owners[spaceIndex] === playerId && s.shops[spaceIndex] > 0 && s.shops[spaceIndex] === Math.max(...groupOf(spaceIndex).map((i) => s.shops[i]));

/** Cash + property (half price when mortgaged) + shops – decides the lap-limit winner. */
export const worthOf = (s: PolyState, id: string) =>
  (s.players.find((p) => p.id === id)?.cash ?? 0) +
  (s.players.find((p) => p.id === id)?.jailFree ?? 0) * 50 +
  SPACES.reduce(
    (t, sp, i) =>
      t +
      (s.owners[i] === id
        ? (s.mortgaged[i] ? Math.floor((sp.price ?? 0) / 2) : (sp.price ?? 0)) + s.shops[i] * (SHOP_COST[sp.group ?? "brown"] ?? 0)
        : 0),
    0,
  );

const log = (s: PolyState, msg: string) => {
  s.log.push(msg);
  if (s.log.length > 40) s.log.shift();
};

const active = (s: PolyState) => s.players.filter((p) => !p.out);

/** In normal mode a player in debt must be able to raise cash: a mortgageable deed or a sellable building. */
const canRaise = (s: PolyState, p: PolyPlayer) =>
  SPACES.some(
    (sp, i) =>
      PURCHASABLE(i) &&
      s.owners[i] === p.id &&
      !s.mortgaged[i] &&
      (!(sp.group && GROUPS[sp.group].some((j) => s.shops[j] > 0))),
  ) || SPACES.some((_, i) => canSell(s, p.id, i));

function checkWinner(s: PolyState) {
  const alive = active(s);
  if (alive.length <= 1 && s.players.length > 1) {
    s.winnerId = alive[0]?.id ?? null;
    s.phase = "over";
    log(s, s.winnerId ? `${alive[0].name} wins the game!` : "Nobody survived – game over");
    return;
  }
  // Quick mode only: last stop when the leader finishes the lap limit, richest wins.
  if (s.mode !== "normal" && alive.some((p) => p.laps >= LAST_STOP)) {
    const winner = [...alive].sort((a, b) => worthOf(s, b.id) - worthOf(s, a.id))[0];
    s.winnerId = winner?.id ?? null;
    s.phase = "over";
    log(s, `Last stop! ${winner?.name ?? "Nobody"} is richest and wins the game!`);
  }
}

/** Player goes bust. A debt to another player hands them the properties and free cards; a debt to the bank returns them. */
function bankrupt(s: PolyState, p: PolyPlayer, creditorId?: string) {
  p.out = true;
  p.inJail = false;
  p.cash = 0;
  if (s.trade && (s.trade.from === p.id || s.trade.to === p.id)) s.trade = null;
  if (creditorId) {
    const creditor = s.players.find((x) => x.id === creditorId);
    if (creditor) creditor.jailFree += p.jailFree;
  }
  p.jailFree = 0;
  s.owners = s.owners.map((o, i) => {
    if (o !== p.id) return o;
    if (creditorId) return creditorId;
    s.shops[i] = 0;
    s.mortgaged[i] = false;
    return null;
  });
  log(s, `${p.name} is bankrupt – out of the game!`);
}

/** Charge a player; `to` is the creditor's player id (undefined = the bank). */
function charge(s: PolyState, p: PolyPlayer, amount: number, to?: string) {
  p.cash -= amount;
  const creditor = to ? s.players.find((x) => x.id === to) : undefined;
  if (creditor) creditor.cash += amount;
  log(s, `${p.name} paid ₦${amount}${creditor ? ` to ${creditor.name}` : ""}`);
  if (p.cash < 0) {
    p.debtTo = to ?? null;
    if (s.mode !== "normal" || !canRaise(s, p)) bankrupt(s, p, to);
  }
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
    case "property":
    case "railroad":
    case "utility": {
      const owner = s.owners[p.pos];
      if (!owner) {
        s.phase = "buy";
        s.pendingBuy = p.pos;
      } else if (owner !== p.id && !s.mortgaged[p.pos]) {
        charge(s, p, rentOf(s, p.pos, (s.dice?.[0] ?? 0) + (s.dice?.[1] ?? 0)), owner);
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
  s.doubles = 0;
}

function startAuction(s: PolyState, space: number) {
  s.phase = "auction";
  s.pendingBuy = null;
  s.auction = { space, highBid: 0, highBidder: null, passed: [], next: s.turn };
  advanceBidder(s);
  log(s, `${SPACES[space].name} goes to auction!`);
}

/** Point `auction.next` at the next player who can still bid; close the auction when only the high bidder is left. */
function advanceBidder(s: PolyState) {
  const a = s.auction!;
  const stillIn = (p: PolyPlayer) => !p.out && !a.passed.includes(p.id) && p.id !== a.highBidder;
  if (s.players.every((p) => !stillIn(p))) {
    closeAuction(s);
    return;
  }
  do {
    a.next = (a.next + 1) % s.players.length;
  } while (!stillIn(s.players[a.next]));
}

function closeAuction(s: PolyState) {
  const a = s.auction!;
  const winner = a.highBidder ? s.players.find((p) => p.id === a.highBidder) : undefined;
  if (winner) {
    charge(s, winner, a.highBid);
    if (!winner.out) {
      s.owners[a.space] = winner.id;
      log(s, `${winner.name} won ${SPACES[a.space].name} at auction for ₦${a.highBid}`);
    }
  } else {
    log(s, `Nobody bid on ${SPACES[a.space].name}`);
  }
  s.auction = null;
  s.phase = s.doubles > 0 ? "roll" : "done";
}

export function applyPolyAction(state: PolyState, playerId: string, action: PolyAction): PolyState {
  const s = structuredClone(state);
  if (s.phase === "over") throw new PolyError("The game is over");
  s.card = null;

  // Trade answers/cancels can come from either party, regardless of whose turn it is.
  if (s.trade && (action.type === "tradeAnswer" || action.type === "tradeCancel")) {
    const t = s.trade;
    const from = s.players.find((p) => p.id === t.from)!;
    const to = s.players.find((p) => p.id === t.to)!;
    if (action.type === "tradeCancel") {
      if (playerId !== t.from) throw new PolyError("That's not your offer");
      s.trade = null;
      log(s, `${from.name} cancelled the trade`);
    } else {
      if (playerId !== t.to) throw new PolyError("That's not your offer");
      if (action.accept) {
        // Revalidate – things may have changed since the offer was made.
        if (t.give.some((i) => s.owners[i] !== t.from) || t.take.some((i) => s.owners[i] !== t.to)) throw new PolyError("The offer is no longer valid");
        if (from.cash < t.giveCash || to.cash < t.takeCash) throw new PolyError("Someone can't afford this trade anymore");
        if (from.jailFree < t.giveJailFree || to.jailFree < t.takeJailFree) throw new PolyError("The cards aren't there anymore");
        for (const i of t.give) s.owners[i] = t.to;
        for (const i of t.take) s.owners[i] = t.from;
        from.cash += t.takeCash - t.giveCash;
        to.cash += t.giveCash - t.takeCash;
        from.jailFree += t.takeJailFree - t.giveJailFree;
        to.jailFree += t.giveJailFree - t.takeJailFree;
        s.trade = null;
        log(s, `Trade! ${from.name} and ${to.name} swapped${t.giveCash ? ` + ₦${t.giveCash}` : ""}${t.takeCash ? ` + ₦${t.takeCash}` : ""}`);
      } else {
        s.trade = null;
        log(s, `${to.name} declined the trade`);
      }
    }
    s.seq++;
    return s;
  }
  if (action.type === "tradeAnswer" || action.type === "tradeCancel") throw new PolyError("No trade is pending");

  if (s.phase === "auction") {
    const a = s.auction!;
    const bidder = s.players[a.next];
    if (action.type !== "bid" && action.type !== "fold") throw new PolyError("An auction is running – bid or fold");
    if (bidder.id !== playerId) throw new PolyError("Wait for your chance to bid");
    if (action.type === "bid") {
      const amount = Math.floor(Number(action.amount) || 0);
      if (amount <= a.highBid || amount < MIN_BID) throw new PolyError(`Bid more than ₦${Math.max(a.highBid, MIN_BID - 1)}`);
      if (amount > bidder.cash) throw new PolyError("You can't bid more cash than you have");
      a.highBid = amount;
      a.highBidder = bidder.id;
      log(s, `${bidder.name} bids ₦${amount}`);
    } else {
      a.passed.push(bidder.id);
      log(s, `${bidder.name} folded`);
    }
    advanceBidder(s);
    checkWinner(s);
    s.seq++;
    return s;
  }

  const p = currentPolyPlayer(s);
  if (p.id !== playerId) throw new PolyError("It's not your turn");
  if (p.out) throw new PolyError("You are out of this game");

  switch (action.type) {
    case "roll": {
      if (s.phase !== "roll") throw new PolyError("You already rolled");
      if (p.cash < 0) throw new PolyError(`You owe ₦${-p.cash} – sell buildings or mortgage properties first`);
      const [a, b] = rollDice();
      s.dice = [a, b];
      if (p.inJail) {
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
      if (a === b && s.doubles >= 2) {
        log(s, `${p.name} rolled a third double – straight to Kirikiri!`);
        sendToJail(s, p);
        s.phase = "done";
        break;
      }
      if (a !== b) s.doubles = 0;
      s.phase = "done";
      moveBy(s, p, a + b);
      resolveLanding(s, p);
      if (!p.out && !p.inJail && a === b) {
        s.doubles++;
        if (s.phase === "done") s.phase = "roll";
        log(s, `${p.name} rolled doubles – roll again after resolving this space!`);
      }
      break;
    }
    case "jailPay": {
      if (s.phase !== "roll" || !p.inJail) throw new PolyError("You are not in Kirikiri");
      if (p.cash < 0) throw new PolyError(`You owe ₦${-p.cash} – settle your debt first`);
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
      if (p.cash < 0) throw new PolyError(`You owe ₦${-p.cash} – settle your debt first`);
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
      s.phase = s.doubles > 0 ? "roll" : "done";
      s.pendingBuy = null;
      break;
    }
    case "skip": {
      if (s.phase !== "buy" || s.pendingBuy == null) throw new PolyError("Nothing to skip");
      log(s, `${p.name} passed on ${SPACES[s.pendingBuy].name}`);
      startAuction(s, s.pendingBuy);
      break;
    }
    case "bid":
    case "fold":
      throw new PolyError("No auction is running");
    case "offer": {
      if (s.trade) throw new PolyError("A trade is already pending");
      const to = s.players.find((x) => x.id === action.to);
      if (!to || to.out || to.id === p.id) throw new PolyError("Pick another player");
      const giveCash = Math.max(0, Math.floor(Number(action.giveCash) || 0));
      const takeCash = Math.max(0, Math.floor(Number(action.takeCash) || 0));
      const giveJailFree = Math.max(0, Math.floor(Number(action.giveJailFree) || 0));
      const takeJailFree = Math.max(0, Math.floor(Number(action.takeJailFree) || 0));
      const give = [...new Set(action.give ?? [])];
      const take = [...new Set(action.take ?? [])];
      if (!give.length && !giveCash && !giveJailFree) throw new PolyError("You're not offering anything");
      if (!take.length && !takeCash && !takeJailFree) throw new PolyError("You're not asking for anything – both sides must give something");
      if (give.concat(take).length === 0 && !giveJailFree && !takeJailFree && (giveCash === 0 || takeCash === 0)) throw new PolyError("Cash-for-cash trades need properties or cards on one side");
      if (give.some((i) => s.owners[i] !== p.id) || take.some((i) => s.owners[i] !== to.id)) throw new PolyError("Someone doesn't own one of those properties");
      if (give.concat(take).some((i) => s.shops[i] > 0)) throw new PolyError("Sell the buildings on those properties first");
      if (giveCash > p.cash || takeCash > to.cash || giveJailFree > p.jailFree || takeJailFree > to.jailFree) throw new PolyError("Someone can't afford that");
      s.trade = { from: p.id, to: to.id, giveCash, give, giveJailFree, takeCash, take, takeJailFree };
      log(s, `${p.name} offered ${to.name} a trade`);
      break;
    }
    case "sell": {
      const i = action.space;
      if (i == null || !canSell(s, p.id, i)) throw new PolyError("You can't sell a building there");
      const back = Math.floor((SHOP_COST[SPACES[i].group ?? "brown"] ?? 0) / 2);
      s.shops[i]--;
      p.cash += back;
      log(s, `${p.name} sold a building on ${SPACES[i].name} for ₦${back}`);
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
    case "mortgage": {
      const i = action.space;
      if (s.owners[i] !== p.id || s.mortgaged[i]) throw new PolyError("You can't mortgage that");
      const grp = SPACES[i].group;
      if (grp && GROUPS[grp].some((j) => s.shops[j] > 0)) throw new PolyError("Sell the shops on that colour set first");
      s.mortgaged[i] = true;
      const back = Math.floor((SPACES[i].price ?? 0) / 2);
      p.cash += back;
      log(s, `${p.name} mortgaged ${SPACES[i].name} for ₦${back}`);
      break;
    }
    case "unmortgage": {
      const i = action.space;
      if (s.owners[i] !== p.id || !s.mortgaged[i]) throw new PolyError("That property is not mortgaged");
      const cost = Math.ceil(((SPACES[i].price ?? 0) / 2) * 1.1);
      if (p.cash < cost) throw new PolyError("Not enough cash");
      p.cash -= cost;
      s.mortgaged[i] = false;
      log(s, `${p.name} unmortgaged ${SPACES[i].name} for ₦${cost}`);
      break;
    }
    case "end": {
      if (s.phase !== "done") throw new PolyError("Finish your move first");
      if (p.cash < 0) throw new PolyError(`You owe ₦${-p.cash} – settle your debt first`);
      nextTurn(s);
      break;
    }
  }

  // Normal mode: if the player spent their last raiseable asset while still in debt, they're bankrupt.
  if (s.mode === "normal" && !p.out && p.cash < 0 && !canRaise(s, p)) bankrupt(s, p, p.debtTo ?? undefined);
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
    if (o === p.id) {
      s.shops[i] = 0;
      s.mortgaged[i] = false;
    }
    return o === p.id ? null : o;
  });
  log(s, `${p.name} left the game`);
  if (s.trade && (s.trade.from === p.id || s.trade.to === p.id)) s.trade = null;
  if (s.auction) {
    s.auction.passed.push(p.id);
    advanceBidder(s); // may close it
  }
  if (s.phase !== "auction" && currentPolyPlayer(s).id === playerId) nextTurn(s);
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
    mortgaged: s.mortgaged,
    turnPlayerId: s.winnerId ? null : (s.players[s.turn]?.id ?? null),
    phase: s.phase,
    dice: s.dice,
    pendingBuy: s.pendingBuy,
    auction: s.auction ? { ...s.auction, nextId: s.players[s.auction.next]?.id ?? "" } : null,
    trade: s.trade,
    mode: s.mode,
    card: s.card,
    log: s.log.slice(-8),
    eliminated: s.players.filter((p) => p.out).map((p) => p.id),
    winnerId: s.winnerId,
    seq: s.seq,
  };
}
