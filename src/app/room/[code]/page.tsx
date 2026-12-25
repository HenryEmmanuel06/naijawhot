import { Suspense } from "react";
import RoomClient from "@/components/RoomClient";
import { Screen } from "@/components/Shell";

export const metadata = { title: "Game Room · Naija Whot" };

export default function RoomPage({ params }: PageProps<"/room/[code]">) {
  return (
    <Suspense
      fallback={
        <Screen>
          <p className="text-2xl font-bold text-outline">Loading…</p>
        </Screen>
      }
    >
      <RoomClient params={params} />
    </Suspense>
  );
}
