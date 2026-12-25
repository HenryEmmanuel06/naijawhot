const BASE = process.env.BASE ?? "http://localhost:3000";

async function post(url: string, body: object) {
  const r = await fetch(`${BASE}${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json()) as any;
  if (!r.ok) throw Object.assign(new Error(j.error ?? "failed"), { status: r.status });
  return j;
}
async function get(url: string) {
  const r = await fetch(`${BASE}${url}`);
  const j = (await r.json()) as any;
  if (!r.ok) throw Object.assign(new Error(j.error ?? "failed"), { status: r.status });
  return j;
}
const view = (c: any) => get(`/api/rooms/${c.code}?pid=${c.playerId}&token=${c.token}`);
const act = (c: any, action: any) => post(`/api/rooms/${c.code}/action`, { playerId: c.playerId, token: c.token, action });

// 1. Create a poly room (private, 2 players)
async function main() {
const host = await post("/api/rooms", { name: "Ada", maxPlayers: 2, kind: "poly" });
console.log("created poly room:", host.code);

// 2. Join -> auto-starts
const guest = await post(`/api/rooms/${host.code}/join`, { name: "Emeka" });
let v = await view(host);
console.log("kind:", v.kind, "| status:", v.status, "| phase:", v.poly?.phase, "| turn:", v.poly?.turnPlayerId === host.playerId ? "host" : "guest");

// 3. Current player rolls until their turn ends (buy/skip as needed)
const current = v.poly.turnPlayerId === host.playerId ? host : guest;
const other = current === host ? guest : host;
let moves = 0;
while (moves++ < 30) {
  const cur = await view(current);
  if (!cur.poly || cur.poly.turnPlayerId !== current.playerId) break;
  const me = cur.poly.players.find((p: any) => p.id === current.playerId);
  if (cur.poly.phase === "roll") {
    const r = await act(current, me.inJail && me.cash >= 50 ? { type: "jailPay" } : { type: "roll" });
    console.log("rolled", r.poly.dice, "->", cur.poly.players.find((p: any) => p.id === current.playerId).pos, "phase:", r.poly.phase);
  } else if (cur.poly.phase === "buy") {
    const r = await act(current, me.cash >= 400 ? { type: "buy" } : { type: "skip" });
    console.log("buy phase:", r.poly.log.at(-1));
  } else {
    const r = await act(current, { type: "end" });
    console.log("ended turn ->", r.poly.turnPlayerId === other.playerId ? "other" : "?");
    break;
  }
}

// 4. Out-of-turn rejected
try {
  await act(current, { type: "roll" });
  console.log("ERROR: out-of-turn roll accepted");
} catch (e: any) {
  console.log("out-of-turn rejected:", e.message);
}

// 5. Guest leaves mid-game -> forfeit, host wins
await post(`/api/rooms/${guest.code}/leave`, { playerId: guest.playerId, token: guest.token });
v = await view(host);
console.log("after leave: status:", v.status, "| winner is host:", v.poly?.winnerId === host.playerId);

// 6. Quickplay separation: a whot quickplay must NOT join a waiting poly room
const polyQP = await post("/api/quickplay", { name: "PolyP", kind: "poly" });
const whotQP = await post("/api/quickplay", { name: "WhotP", kind: "whot" });
console.log("poly qp room:", polyQP.code, "| whot qp room:", whotQP.code, "| separated:", polyQP.code !== whotQP.code);
const polyQP2 = await post("/api/quickplay", { name: "PolyP2", kind: "poly" });
console.log("poly qp matched:", polyQP2.code === polyQP.code);
const wv = await view(whotQP);
console.log("whot qp kind:", wv.kind, "status:", wv.status);

console.log("\nALL CHECKS DONE");
}
main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});

export {};

