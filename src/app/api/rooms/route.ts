import { createRoom, handle } from "@/lib/rooms";

export async function POST(req: Request) {
  const { name, maxPlayers, variant } = await req.json();
  return handle(() => createRoom("private", Number(maxPlayers), name, variant));
}
