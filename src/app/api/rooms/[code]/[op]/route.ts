import {
  act,
  advanceRound,
  handle,
  HttpError,
  joinRoom,
  kickPlayer,
  leaveRoom,
  pingRoom,
  setRoomSettings,
  startRoom,
} from "@/lib/rooms";

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/[op]">) {
  const { code, op } = await ctx.params;
  const body = await req.json();
  return handle(async () => {
    switch (op) {
      case "join":
        return joinRoom(code, body.name);
      case "start":
        return startRoom(code, body.playerId, body.token);
      case "action":
        return act(code, body.playerId, body.token, body.action);
      case "next":
        return advanceRound(code, body.playerId, body.token, Number(body.round));
      case "leave":
        await leaveRoom(code, body.playerId, body.token);
        return { ok: true };
      case "ping":
        await pingRoom(code, body.playerId, body.token);
        return { ok: true };
      case "kick":
        await kickPlayer(code, body.playerId, body.token, String(body.targetId ?? ""));
        return { ok: true };
      case "settings":
        await setRoomSettings(code, body.playerId, body.token, body.variant, body.theme);
        return { ok: true };
      default:
        throw new HttpError(404, "Unknown operation");
    }
  });
}
