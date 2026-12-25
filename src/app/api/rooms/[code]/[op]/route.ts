import { act, advanceRound, handle, HttpError, joinRoom, leaveRoom, startRoom } from "@/lib/rooms";

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/[op]">) {
  const { code, op } = await ctx.params;
  const body = await req.json();
  return handle(async () => {
    switch (op) {
      case "join":
        return joinRoom(code, body.name);
      case "start":
        await startRoom(code, body.playerId, body.token);
        return { ok: true };
      case "action":
        await act(code, body.playerId, body.token, body.action);
        return { ok: true };
      case "next":
        await advanceRound(code, body.playerId, body.token, Number(body.round));
        return { ok: true };
      case "leave":
        await leaveRoom(code, body.playerId, body.token);
        return { ok: true };
      default:
        throw new HttpError(404, "Unknown operation");
    }
  });
}
