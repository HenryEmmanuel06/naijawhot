import { handle, quickplay } from "@/lib/rooms";

export async function POST(req: Request) {
  const { name } = await req.json();
  return handle(() => quickplay(name));
}
