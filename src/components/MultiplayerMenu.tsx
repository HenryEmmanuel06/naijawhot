"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Credentials, GameKind } from "@/lib/rooms";
import { api, saveCreds, usePlayerName } from "@/lib/storage";
import type { TableTheme, Variant } from "@/lib/whot/types";
import { Spinner } from "./Btn";
import ResumeBanner from "./ResumeBanner";
import { btn, Choice, NameInput, Panel, ThemeChoice, VariantChoice } from "./Shell";

export default function MultiplayerMenu({ initialCode = "", kind = "whot" }: { initialCode?: string; kind?: GameKind }) {
  const router = useRouter();
  const [name, setName] = usePlayerName();
  const [tab, setTab] = useState<"create" | "join">(initialCode ? "join" : "create");
  const [players, setPlayers] = useState(2);
  const [variant, setVariant] = useState<Variant>("check");
  const [theme, setTheme] = useState<TableTheme>("wood");
  const [polyMode, setPolyMode] = useState<"quick" | "normal">("quick");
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
      <ResumeBanner />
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
          {kind === "whot" && <VariantChoice value={variant} onChange={setVariant} tournament={players > 2} />}
          {kind === "poly" && (
            <Choice
              label="Rules"
              value={polyMode}
              onChange={setPolyMode}
              options={[
                { value: "quick" as const, label: "Quick – richest wins" },
                { value: "normal" as const, label: "Normal – till bankruptcies" },
              ]}
            />
          )}
          <ThemeChoice value={theme} onChange={setTheme} />
          <button disabled={busy} onClick={() => go("/api/rooms", { maxPlayers: players, variant, theme, kind, mode: polyMode })} className={btn.primary}>
            {busy ? (
              <span className="inline-flex items-center justify-center gap-2">
                <Spinner className="w-4 h-4" /> Creating…
              </span>
            ) : (
              "Create & get code"
            )}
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
            {busy ? (
              <span className="inline-flex items-center justify-center gap-2">
                <Spinner className="w-4 h-4" /> Joining…
              </span>
            ) : (
              "Join game"
            )}
          </button>
        </>
      )}
      {error && <p className="text-red-700 text-sm text-center">{error}</p>}
    </Panel>
  );
}
