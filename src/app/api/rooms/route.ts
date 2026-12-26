import { createRoom, handle } from "@/lib/rooms";

export async function POST(req: Request) {
  const { name, maxPlayers, variant, theme, kind, mode } = await req.json();
  return handle(() => createRoom("private", Number(maxPlayers), name, variant, theme, kind, mode));
}
