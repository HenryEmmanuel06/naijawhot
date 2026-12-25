"use client";

import { useEffect, useState } from "react";
import type { RoomView } from "@/lib/rooms";
import { activeRoomCreds, api, ApiError, clearCreds } from "@/lib/storage";
import { BusyButton, BusyLink } from "./Btn";

/** "Match in progress" banner – lets a player return to (or quit) a game they closed or lost connection to. */
export default function ResumeBanner() {
  const [resume, setResume] = useState<RoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const a = activeRoomCreds();
    if (!a) return;
    api<RoomView>(`/api/rooms/${a.code}?pid=${a.playerId}&token=${a.token}`)
      .then((v) => {
        if (v.status === "playing" && (v.game || v.words || v.poly)) setResume(v);
        else clearCreds(a.code);
      })
      .catch((e) => {
        // Only forget the room if the server says we're really not in it –
        // a dropped connection shouldn't lose the saved game.
        if (e instanceof ApiError) clearCreds(a.code);
      });
  }, []);

  if (!resume) return null;

  const quit = async () => {
    const a = activeRoomCreds();
    setBusy(true);
    try {
      if (a) await api(`/api/rooms/${resume.code}/leave`, { playerId: a.playerId, token: a.token });
      clearCreds(resume.code);
      setResume(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-3 flex flex-col gap-2">
      <p className="font-bold text-emerald-800 text-center">You have a match in progress!</p>
      <p className="text-sm text-stone-600 text-center">
        {resume.poly
          ? `Naija Poly · ${resume.poly.players.length} players · code ${resume.code}`
          : resume.words
            ? `Naija Words · ${resume.words.players.length} players · code ${resume.code}`
            : `Naija Whot · ${resume.game!.players.length} players · Round ${resume.game!.round} · code ${resume.code}`}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <BusyLink href={`/room/${resume.code}`} className="py-2.5 rounded-xl bg-emerald-500 text-white font-bold text-center">
          Continue
        </BusyLink>
        <BusyButton busy={busy} onClick={quit} className="py-2.5 rounded-xl bg-red-600 text-white font-bold">
          Quit
        </BusyButton>
      </div>
      {error && <p className="text-red-700 text-sm text-center">{error}</p>}
    </div>
  );
}
