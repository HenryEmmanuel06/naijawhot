"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Credentials, RoomView } from "@/lib/rooms";
import { activeRoomCreds, api, clearCreds, saveCreds, usePlayerName } from "@/lib/storage";
import type { TableTheme, Variant } from "@/lib/whot/types";
import { btn, Choice, NameInput, Panel, ThemeChoice, VariantChoice } from "./Shell";

export default function MultiplayerMenu({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const [name, setName] = usePlayerName();
  const [tab, setTab] = useState<"create" | "join">(initialCode ? "join" : "create");
  const [players, setPlayers] = useState(2);
  const [variant, setVariant] = useState<Variant>("check");
  const [theme, setTheme] = useState<TableTheme>("wood");
  const [resume, setResume] = useState<RoomView | null>(null);
  const [resumeError, setResumeError] = useState("");

  // If the player was in a live match (e.g. closed the window), offer to continue or quit it.
  useEffect(() => {
    const a = activeRoomCreds();
    if (!a) return;
    api<RoomView>(`/api/rooms/${a.code}?pid=${a.playerId}&token=${a.token}`)
      .then((v) => {
        if (v.status === "playing" && v.game) setResume(v);
        else clearCreds(a.code);
      })
      .catch(() => clearCreds(a.code));
  }, []);

  const quitMatch = async () => {
    if (!resume) return;
    const a = activeRoomCreds();
    setBusy(true);
    try {
      if (a) await api(`/api/rooms/${resume.code}/leave`, { playerId: a.playerId, token: a.token });
      clearCreds(resume.code);
      setResume(null);
    } catch (e) {
      setResumeError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Next.js preserves page state when the user navigates back after a game –
  // re-enable the buttons so they don't stay stuck on "Creating…" / "Joining…".
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    window.addEventListener("focus", reset);
    return () => {
      window.removeEventListener("pageshow", reset);
      window.removeEventListener("focus", reset);
    };
  }, []);

  const go = async (url: string, body: object) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const c = await api<Credentials>(url, { name: name || "Player", ...body });
      saveCreds(c.code, { playerId: c.playerId, token: c.token });
      router.push(`/room/${c.code}`);
      setTimeout(() => setBusy(false), 3000);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const cleanCode = code.trim().toUpperCase();

  return (
    <Panel>
      {resume && (
        <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-3 flex flex-col gap-2">
          <p className="font-bold text-emerald-800 text-center">You have a match in progress!</p>
          <p className="text-sm text-stone-600 text-center">
            {resume.game!.players.length} players · Round {resume.game!.round} · code {resume.code}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={busy}
              onClick={() => router.push(`/room/${resume.code}`)}
              className="py-2.5 rounded-xl bg-emerald-500 text-white font-bold"
            >
              Continue
            </button>
            <button disabled={busy} onClick={quitMatch} className="py-2.5 rounded-xl bg-red-600 text-white font-bold">
              {busy ? "…" : "Quit"}
            </button>
          </div>
          {resumeError && <p className="text-red-700 text-sm text-center">{resumeError}</p>}
        </div>
      )}
      <div className="grid grid-cols-2 bg-stone-200 rounded-2xl p-1">
        {(["create", "join"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`py-2 rounded-xl font-bold capitalize transition ${tab === t ? "bg-white shadow text-maroon" : "text-stone-600"}`}
          >
            {t === "create" ? "Create game" : "Join game"}
          </button>
        ))}
      </div>
      <NameInput value={name} onChange={setName} />
      {tab === "create" ? (
        <>
          <Choice
            label="Number of players"
            value={players}
            onChange={setPlayers}
            options={[
              { value: 2, label: "2 Players" },
              { value: 3, label: "3 Players" },
              { value: 4, label: "4 Players" },
            ]}
          />
          <VariantChoice value={variant} onChange={setVariant} tournament={players > 2} />
          <ThemeChoice value={theme} onChange={setTheme} />
          <button disabled={busy} onClick={() => go("/api/rooms", { maxPlayers: players, variant, theme })} className={btn.primary}>
            {busy ? "Creating…" : "Create & get code"}
          </button>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-stone-600">Game code</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={6}
              placeholder="ABC123"
              className="px-4 py-3 rounded-xl border-2 border-stone-300 focus:border-maroon outline-none text-2xl tracking-[0.4em] text-center font-bold uppercase bg-white"
            />
          </label>
          <button
            disabled={busy || cleanCode.length !== 6}
            onClick={() => go(`/api/rooms/${cleanCode}/join`, {})}
            className={btn.sky}
          >
            {busy ? "Joining…" : "Join game"}
          </button>
        </>
      )}
      {error && <p className="text-red-700 text-sm text-center">{error}</p>}
    </Panel>
  );
}
