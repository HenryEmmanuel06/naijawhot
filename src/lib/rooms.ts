import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "./supabase/server";
import { applyAction, forfeit, newGame, nextRound, toView } from "./whot/engine";
import type { GameAction, GameState, GameView, TableTheme, Variant } from "./whot/types";
import { KICK_AFTER_SECONDS, TABLE_THEMES } from "./whot/types";
import { applyWordsAction, forfeitWords, newWordsGame, toWordsView } from "./words/engine";
import { serverIsWord } from "./words/serverDict";
import type { WordsAction, WordsState, WordsView } from "./words/types";
import { applyPolyAction, forfeitPoly, newPolyGame, toPolyView } from "./poly/engine";
import type { PolyAction, PolyState, PolyView } from "./poly/types";

export type GameKind = "whot" | "words" | "poly";

const TABLE = "whot_rooms";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const STALE_AFTER_MS = KICK_AFTER_SECONDS * 1000;

interface RoomPlayer {
  id: string;
  name: string;
  token: string;
  /** Last heartbeat epoch ms – used to detect players who closed or lost connection. */
  seen?: number;
  /** Left or was kicked mid-game – kept so they can return as a spectator. */
  gone?: boolean;
}

/** Before the game starts, `state` only holds the room settings ({ variant, theme, kind }). */
type RoomSettings = { variant: Variant; theme?: TableTheme; kind?: GameKind; mode?: "quick" | "normal" };
type StoredState = GameState | WordsState | PolyState | RoomSettings;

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
  kind: GameKind;
  mode: RoomRow["mode"];
  status: RoomRow["status"];
  variant: Variant;
  maxPlayers: number;
  theme: TableTheme;
  hostId: string;
  players: { id: string; name: string; seen?: number; gone?: boolean }[];
  you: string;
  game: GameView | null;
  words: WordsView | null;
  poly: PolyView | null;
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
const cleanTheme = (v: unknown): TableTheme => (typeof v === "string" && v in TABLE_THEMES ? (v as TableTheme) : "wood");
const cleanKind = (v: unknown): GameKind => (v === "words" || v === "poly" ? v : "whot");
const cleanPolyMode = (v: unknown): "quick" | "normal" => (v === "normal" ? "normal" : "quick");
const isStarted = (s: StoredState | null): s is GameState | WordsState | PolyState => !!s && "players" in s;
const wordsOf = (row: RoomRow): WordsState | null =>
  isStarted(row.state) && "kind" in row.state && row.state.kind === "words" ? row.state : null;
const polyOf = (row: RoomRow): PolyState | null =>
  isStarted(row.state) && "kind" in row.state && row.state.kind === "poly" ? row.state : null;
const gameOf = (row: RoomRow): GameState | null =>
  isStarted(row.state) && !wordsOf(row) && !polyOf(row) ? (row.state as GameState) : null;
const kindOf = (row: RoomRow): GameKind => cleanKind(row.state && "kind" in row.state ? row.state.kind : undefined);
const variantOf = (row: RoomRow) => cleanVariant(row.state && "variant" in row.state ? row.state.variant : undefined);
const themeOf = (row: RoomRow): TableTheme => (isStarted(row.state) ? row.state.theme : cleanTheme(row.state?.theme));
const polyModeOf = (row: RoomRow): "quick" | "normal" => cleanPolyMode(row.state && "mode" in row.state ? row.state.mode : polyOf(row)?.mode);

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
  const players = row.players.filter((p) => !p.gone).map(({ id, name }) => ({ id, name }));
  const kind = kindOf(row);
  const state =
    kind === "words"
      ? newWordsGame(players, themeOf(row))
      : kind === "poly"
        ? newPolyGame(players, themeOf(row), polyModeOf(row))
        : newGame(players, variantOf(row), themeOf(row));
  // Keep seq increasing across rematches so clients can drop stale updates.
  state.seq = (gameOf(row)?.seq ?? wordsOf(row)?.seq ?? polyOf(row)?.seq ?? 0) + 1;
  return { status: "playing", state };
}

function viewOf(row: RoomRow, playerId: string): RoomView {
  const game = gameOf(row);
  const words = wordsOf(row);
  const poly = polyOf(row);
  return {
    code: row.code,
    kind: kindOf(row),
    mode: row.mode,
    status: row.status,
    variant: variantOf(row),
    maxPlayers: row.max_players,
    hostId: row.host_id,
    players: row.players.map(({ id, name, seen, gone }) => ({ id, name, seen, gone })),
    you: playerId,
    theme: themeOf(row),
    game: game && game.players.some((p) => p.id === playerId) ? toView(game, playerId) : null,
    words: words && words.players.some((p) => p.id === playerId) ? toWordsView(words, playerId) : null,
    poly: poly && poly.players.some((p) => p.id === playerId) ? toPolyView(poly, playerId) : null,
  };
}

export async function createRoom(
  mode: RoomRow["mode"],
  maxPlayers: number,
  name: unknown,
  variant: unknown = "check",
  theme: unknown = "wood",
  kind: unknown = "whot",
  polyMode: unknown = "quick",
): Promise<Credentials> {
  if (![2, 3, 4].includes(maxPlayers)) throw new HttpError(400, "Players must be 2, 3 or 4");
  const player: RoomPlayer = { id: randomUUID(), name: cleanName(name), token: randomUUID(), seen: Date.now() };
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
        state: { variant: cleanVariant(variant), theme: cleanTheme(theme), kind: cleanKind(kind), mode: cleanPolyMode(polyMode) },
      });
    if (!error) return { code, playerId: player.id, token: player.token };
    if (error.code !== "23505") throw new HttpError(500, error.message);
  }
  throw new HttpError(500, "Could not create a room");
}

export async function joinRoom(code: string, name: unknown): Promise<Credentials> {
  const player: RoomPlayer = { id: randomUUID(), name: cleanName(name), token: randomUUID(), seen: Date.now() };
  const row = await mutate(code, (r) => {
    if (r.status !== "waiting") throw new HttpError(409, "This game has already started");
    if (r.mode === "quick" && Date.now() - new Date(r.updated_at ?? 0).getTime() > STALE_AFTER_MS)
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

export async function quickplay(name: unknown, kind: unknown = "whot", polyMode: unknown = "quick"): Promise<Credentials> {
  const want = cleanKind(kind);
  // Only join quickplay rooms whose owner is within the shared heartbeat grace period.
  const since = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const { data, error } = await supabaseAdmin()
    .from(TABLE)
    .select("code, state")
    .eq("mode", "quick")
    .eq("status", "waiting")
    .gte("updated_at", since)
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) throw new HttpError(500, error.message);
  for (const row of (data ?? []) as Pick<RoomRow, "code" | "state">[]) {
    if (kindOf(row as RoomRow) !== want) continue;
    // Poly quickplay rooms also match on the chosen rules mode.
    if (want === "poly" && polyModeOf(row as RoomRow) !== cleanPolyMode(polyMode)) continue;
    try {
      return await joinRoom(row.code, name);
    } catch {
      /* room filled up, went stale or started — try the next one */
    }
  }
  return createRoom("quick", 2, name, "check", "wood", want, polyMode);
}

/** Heartbeat: keeps a waiting room matchable and marks the player as connected during play. */
export async function pingRoom(code: string, playerId: string, token: string) {
  const row = await getRow(code);
  auth(row, playerId, token);
  if (row.status === "finished") return;
  const me = row.players.find((p) => p.id === playerId)!;
  if (me.seen && Date.now() - me.seen < 8000) return;
  const players = row.players.map((p) => (p.id === playerId ? { ...p, seen: Date.now() } : p));
  // Version-checked so a heartbeat can never overwrite a move or a join – conflicts are just skipped.
  await supabaseAdmin()
    .from(TABLE)
    .update({ players, updated_at: new Date().toISOString() })
    .eq("code", row.code)
    .eq("version", row.version);
}

/** Kick a player who has been disconnected for more than STALE_AFTER_MS. */
export async function kickPlayer(code: string, playerId: string, token: string, targetId: string) {
  await mutate(code, (r) => {
    auth(r, playerId, token);
    if (playerId === targetId) throw new HttpError(400, "You can't kick yourself");
    const target = r.players.find((p) => p.id === targetId);
    if (!target) throw new HttpError(404, "Player is not in this room");
    if (!target.seen || Date.now() - target.seen < STALE_AFTER_MS)
      throw new HttpError(409, "Player is not disconnected long enough");
    return leavePatch(r, targetId);
  });
}

/** The host may change the mode and table theme while the room is still waiting. */
export async function setRoomSettings(code: string, playerId: string, token: string, variant: unknown, theme: unknown) {
  await mutate(code, (r) => {
    auth(r, playerId, token);
    if (r.host_id !== playerId) throw new HttpError(403, "Only the host can change settings");
    if (r.status !== "waiting") throw new HttpError(409, "The game has already started");
    return { state: { variant: cleanVariant(variant), theme: cleanTheme(theme), kind: kindOf(r), mode: polyModeOf(r) } };
  });
}

export async function startRoom(code: string, playerId: string, token: string) {
  const row = await mutate(code, (r) => {
    auth(r, playerId, token);
    if (r.host_id !== playerId) throw new HttpError(403, "Only the host can start the game");
    if (r.status === "playing") throw new HttpError(409, "Game already in progress");
    if (r.players.filter((p) => !p.gone).length < 2) throw new HttpError(400, "Need at least 2 players");
    return startPatch(r);
  });
  return viewOf(row, playerId);
}

export async function act(code: string, playerId: string, token: string, action: GameAction | WordsAction | PolyAction) {
  const row = await mutate(code, (r) => {
    auth(r, playerId, token);
    const words = wordsOf(r);
    if (words) {
      if (r.status !== "playing") throw new HttpError(409, "Game is not in progress");
      const state = applyWordsAction(words, playerId, action as WordsAction, serverIsWord);
      return { state, status: state.over ? "finished" : "playing" };
    }
    const poly = polyOf(r);
    if (poly) {
      if (r.status !== "playing") throw new HttpError(409, "Game is not in progress");
      const state = applyPolyAction(poly, playerId, action as PolyAction);
      return { state, status: state.winnerId || state.phase === "over" ? "finished" : "playing" };
    }
    const game = gameOf(r);
    if (r.status !== "playing" || !game) throw new HttpError(409, "Game is not in progress");
    const state = applyAction(game, playerId, action as GameAction);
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

function leavePatch(r: RoomRow, playerId: string): Partial<RoomRow> {
  const game = gameOf(r);
  const words = wordsOf(r);
  const inGame = r.status === "playing" && !!(game ?? words ?? polyOf(r))?.players.some((p) => p.id === playerId);
  const wasGone = r.players.find((p) => p.id === playerId)?.gone;
  // In-game leavers stay marked `gone` so they can come back as spectators;
  // pressing quit again (or leaving a lobby) removes them fully.
  const players =
    inGame && !wasGone
      ? r.players.map((p) => (p.id === playerId ? { ...p, gone: true } : p))
      : r.players.filter((p) => p.id !== playerId);
  const active = players.filter((p) => !p.gone);
  const host_id = r.host_id === playerId ? (active[0]?.id ?? r.host_id) : r.host_id;
  if (inGame && words) {
    const state = forfeitWords(words, playerId);
    return { players, host_id, state, status: state.over || !active.length ? "finished" : "playing" };
  }
  const poly = polyOf(r);
  if (inGame && poly) {
    const state = forfeitPoly(poly, playerId);
    return { players, host_id, state, status: state.winnerId || !active.length ? "finished" : "playing" };
  }
  if (inGame && game) {
    const state = forfeit(game, playerId);
    return { players, host_id, state, status: state.winnerId || !active.length ? "finished" : "playing" };
  }
  return { players, host_id, status: active.length ? r.status : "finished" };
}

export async function leaveRoom(code: string, playerId: string, token: string) {
  await mutate(code, (r) => {
    auth(r, playerId, token);
    return leavePatch(r, playerId);
  });
}

export async function getRoomView(code: string, playerId: string, token: string): Promise<RoomView> {
  const row = await getRow(code);
  auth(row, playerId, token);
  return viewOf(row, playerId);
}
