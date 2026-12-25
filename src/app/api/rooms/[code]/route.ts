import type { NextRequest } from "next/server";
import { getRoomView, handle } from "@/lib/rooms";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  const pid = req.nextUrl.searchParams.get("pid") ?? "";
  const token = req.nextUrl.searchParams.get("token") ?? "";
  return handle(() => getRoomView(code, pid, token));
}
