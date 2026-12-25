const BASE = process.env.BASE ?? "http://localhost:3001";

async function post(url: string, body: object) {
  const r = await fetch(`${BASE}${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json()) as any;
  if (!r.ok) throw Object.assign(new Error(j.error ?? "failed"), { status: r.status });
  return j;
}
const view = (c: any) => get(`/api/rooms/${c.code}?pid=${c.playerId}&token=${c.token}`);
async function get(url: string) {
  const r = await fetch(`${BASE}${url}`);
  const j = (await r.json()) as any;
  if (!r.ok) throw Object.assign(new Error(j.error ?? "failed"), { status: r.status });
  return j;
}
const act = (c: any, action: any) => post(`/api/rooms/${c.code}/action`, { playerId: c.playerId, token: c.token, action });

async function main() {
  const host = await post("/api/rooms", { name: "Ada", maxPlayers: 2, kind: "poly" });
  const guest = await post(`/api/rooms/${host.code}/join`, { name: "Emeka" });
  const creds = [host, guest];

  // Play until someone lands on an unowned property and skips -> auction
  let v = await view(host);
  let auctionSeen = false;
  for (let turn = 0; turn < 120 && !auctionSeen; turn++) {
    v = await view(host);
    if (!v.poly || v.poly.winnerId) break;
    const turnId = v.poly.turnPlayerId;
    const me = creds.find((c) => c.playerId === turnId)!;
    const phase = v.poly.phase;
    if (phase === "roll") {
      const p = v.poly.players.find((x: any) => x.id === turnId);
      await act(me, p.inJail && p.cash >= 50 ? { type: "jailPay" } : { type: "roll" });
      continue;
    }
    if (phase === "buy") {
      const r = await act(me, { type: "skip" }); // send to auction
      console.log("auction started on space", r.poly.auction?.space, "| next:", r.poly.auction?.nextId === host.playerId ? "host" : "guest");
      auctionSeen = true;
      // Bid sequence: other bids 100, then host bids 150, other folds -> host wins
      let a = r.poly;
      const fold = async () => {
        const bidder = creds.find((c) => c.playerId === a.auction.nextId)!;
        const r2 = await act(bidder, { type: "fold" });
        a = r2.poly;
      };
      const bid = async (amt: number) => {
        const bidder = creds.find((c) => c.playerId === a.auction.nextId)!;
        const r2 = await act(bidder, { type: "bid", amount: amt });
        a = r2.poly;
        console.log(`${bidder === host ? "host" : "guest"} bid ${amt} -> high`, a.auction?.highBid ?? "-", a.phase);
      };
      await bid(80);
      await bid(150);
      await fold();
      console.log("after auction: phase:", a.phase, "| owner:", a.owners[r.poly.dice ? 0 : 0], "| highBidder owns?", a.auction === null);
      const owners = a.owners.map((o: any, i: number) => (o ? `${i}:${o === host.playerId ? "host" : "guest"}` : null)).filter(Boolean);
      console.log("owners:", owners.join(",") || "none");
      break;
    }
    if (phase === "done") {
      await act(me, { type: "end" });
      continue;
    }
  }
  if (!auctionSeen) console.log("never reached a buy phase – board may be fully owned already");
  console.log("\nAUCTION TEST DONE");
}
main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});

export {};

