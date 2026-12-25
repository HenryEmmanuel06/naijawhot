import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "./supabase/server";
import { applyAction, forfeit, newGame, nextRound, toView } from "./whot/engine";
import type { GameAction, GameState, GameView, Variant } from "./whot/types";

const TABLE = "whot_rooms";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

interface RoomPlayer {
  id: string;
  name: string;
  token: string;
}

/** Before the game starts, `state` only holds the room settings ({ variant }). */
type StoredState = GameState | { variant: Variant };

interface RoomRow {
  code: string;
  mode: "private" | "quick";
  status: "waiting" | "playing" | "finished";
  max_players: number;
  host_id: string;
  players: RoomPlayer[];
  state: StoredState | null;
  version: number;
  updated_at?: string;
}

export interface RoomView {
  code: string;
  mode: RoomRow["mode"];
  status: RoomRow["status"];
  variant: Variant;
  maxPlayers: number;
  hostId: string;
  players: { id: string; name: string }[];
  you: string;
  game: GameView | null;
}

export interface Credentials {
  code: string;
  playerId: string;
  token: string;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function handle<T>(fn: () => Promise<T>) {
  try {
    return NextResponse.json(await fn());
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 400;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status });
  }
}

const cleanName = (name: unknown) => String(name ?? "").trim().slice(0, 16) || "Player";
const cleanVariant = (v: unknown): Variant => (v === "highest" ? "highest" : "check");
const gameOf = (row: RoomRow): GameState | null => (row.state && "players" in row.state ? row.state : null);
const variantOf = (row: RoomRow) => cleanVariant(row.state?.variant);

function genCode() {
  return Array.from(randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

async function getRow(code: string): Promise<RoomRow> {
  const { data, error } = await supabaseAdmin().from(TABLE).select("*").eq("code", code.toUpperCase()).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, "Room not found. Check the code and try again.");
  return data as RoomRow;
}

async function mutate(code: string, fn: (row: RoomRow) => Partial<RoomRow> | null): Promise<RoomRow> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await getRow(code);
    const patch = fn(row);
    if (!patch) return row;
    const { data, error } = await supabaseAdmin()
      .from(TABLE)
      .update({ ...patch, version: row.version + 1, updated_at: new Date().toISOString() })
      .eq("code", row.code)
      .eq("version", row.version)
      .select("*");
    if (error) throw new HttpError(500, error.message);
    if (data && data.length) return data[0] as RoomRow;
  }
  throw new HttpError(409, "The room is busy, please try again");
}

function auth(row: RoomRow, playerId: string, token: string) {
  const p = row.players.find((x) => x.id === playerId && x.token === token);
  if (!p) throw new HttpError(403, "You are not in this room");
  return p;
}

function startPatch(row: RoomRow): Partial<RoomRow> {
  const state = newGame(
    row.players.map(({ id, name }) => ({ id, name })),
    variantOf(row),
  );
  // Keep seq increasing across rematches so clients can drop stale updates.
  state.seq = (gameOf(row)?.seq ?? 0) + 1;
  return { status: "playing", state };
}

function viewOf(row: RoomRow, playerId: string): RoomView {
  const game = gameOf(row);
  return {
    code: row.code,
    mode: row.mode,
    status: row.status,
    variant: variantOf(row),
    maxPlayers: row.max_players,
    hostId: row.host_id,
    players: row.players.map(({ id, name }) => ({ id, name })),
    you: playerId,
    game: game && game.players.some((p) => p.id === playerId) ? toView(game, playerId) : null,
  };
}

export async function createRoom(
  mode: RoomRow["mode"],
  maxPlayers: number,
  name: unknown,
  variant: unknown = "check",
): Promise<Credentials> {
  if (![2, 3, 4].includes(maxPlayers)) throw new HttpError(400, "Players must be 2, 3 or 4");
  const player: RoomPlayer = { id: randomUUID(), name: cleanName(name), token: randomUUID() };
  for (let i = 0; i < 5; i++) {
    const code = genCode();
    const { error } = await supabaseAdmin()
      .from(TABLE)
      .insert({
        code,
        mode,
        max_players: maxPlayers,
        host_id: player.id,
        players: [player],
        state: { variant: cleanVariant(variant) },
      });
    if (!error) return { code, playerId: player.id, token: player.token };
    if (error.code !== "23505") throw new HttpError(500, error.message);
  }
  throw new HttpError(500, "Could not create a room");
}

export async function joinRoom(code: string, name: unknown): Promise<Credentials> {
  const player: RoomPlayer = { id: randomUUID(), name: cleanName(name), token: randomUUID() };
  const row = await mutate(code, (r) => {
    if (r.status !== "waiting") throw new HttpError(409, "This game has already started");
    if (r.mode === "quick" && Date.now() - new Date(r.updated_at ?? 0).getTime() > 90 * 1000)
      throw new HttpError(409, "This room is stale");
    if (r.players.length >= r.max_players) throw new HttpError(409, "This room is full");
    let n = player.name;
    for (let i = 2; r.players.some((p) => p.name === n); i++) n = `${player.name} ${i}`;
    player.name = n;
    const players = [...r.players, player];
    return players.length === r.max_players ? { players, ...startPatch({ ...r, players }) } : { players };
  });
  return { code: row.code, playerId: player.id, token: player.token };
}

export async function quickplay(name: unknown): Promise<Credentials> {
  // Only join rooms whose owner sent a heartbeat recently – abandoned rooms go stale fast.
  const since = new Date(Date.now() - 90 * 1000).toISOString();
  const { data, error } = await supabaseAdmin()
    .from(TABLE)
    .select("code")
    .eq("mode", "quick")
    .eq("status", "waiting")
    .gte("updated_at", since)
    .order("created_at", { ascending: true })
    .limit(5);
  if (error) throw new HttpError(500, error.message);
  for (const { code } of data ?? []) {
    try {
      return await joinRoom(code, name);
    } catch {
      /* room filled up, went stale or started — try the next one */
    }
  }
  return createRoom("quick", 2, name);
}

/** Keeps a waiting quick-play room matchable while its owner is actually on the screen. */
export async function pingRoom(code: string, playerId: string, token: string) {
  const row = await getRow(code);
  auth(row, playerId, token);
  if (row.status !== "waiting") return;
  await supabaseAdmin().from(TABLE).update({ updated_at: new Date().toISOString() }).eq("code", row.code);
}

export async function startRoom(code: string, playerId: string, token: string) {
  const row = await mutate(code, (r) => {
    auth(r, playerId, token);
    if (r.host_id !== playerId) throw new HttpError(403, "Only the host can start the game");
    if (r.status === "playing") throw new HttpError(409, "Game already in progress");
    if (r.players.length < 2) throw new HttpError(400, "Need at least 2 players");
    return startPatch(r);
  });
  return viewOf(row, playerId);
}

export async function act(code: string, playerId: string, token: string, action: GameAction) {
  const row = await mutate(code, (r) => {
    auth(r, playerId, token);
    const game = gameOf(r);
    if (r.status !== "playing" || !game) throw new HttpError(409, "Game is not in progress");
    const state = applyAction(game, playerId, action);
    return { state, status: state.winnerId ? "finished" : "playing" };
  });
  return viewOf(row, playerId);
}

export async function advanceRound(code: string, playerId: string, token: string, round: number) {
  const row = await mutate(code, (r) => {
    auth(r, playerId, token);
    const game = gameOf(r);
    if (!game || !game.roundOver || game.winnerId || game.round !== round) return null;
    return { state: nextRound(game) };
  });
  return viewOf(row, playerId);
}

export async function leaveRoom(code: string, playerId: string, token: string) {
  await mutate(code, (r) => {
    auth(r, playerId, token);
    const players = r.players.filter((p) => p.id !== playerId);
    const host_id = r.host_id === playerId && players.length ? players[0].id : r.host_id;
    const game = gameOf(r);
    if (r.status === "playing" && game) {
      const state = forfeit(game, playerId);
      return { players, host_id, state, status: state.winnerId || !players.length ? "finished" : "playing" };
    }
    return { players, host_id, status: players.length ? r.status : "finished" };
  });
}

export async function getRoomView(code: string, playerId: string, token: string): Promise<RoomView> {
  const row = await getRow(code);
  auth(row, playerId, token);
  return viewOf(row, playerId);
}
