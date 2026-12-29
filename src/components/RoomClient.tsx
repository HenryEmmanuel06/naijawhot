"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import type { RoomView } from "@/lib/rooms";
import { roomChannel, supabaseBrowser } from "@/lib/supabase/client";
import { api, clearCreds, useCreds } from "@/lib/storage";
import { mergePublic, optimisticView, publicUpdate, type PublicUpdate } from "@/lib/whot/sync";
import { KICK_AFTER_SECONDS, TABLE_THEMES, VARIANT_LABELS, type GameAction, type TableTheme, type Variant } from "@/lib/whot/types";
import type { PolyAction } from "@/lib/poly/types";
import { useDictionary } from "@/lib/words/dictionary";
import type { WordsAction } from "@/lib/words/types";
import { BusyButton, BusyLink } from "./Btn";
import GameTable, { Modal } from "./GameTable";
import MultiplayerMenu from "./MultiplayerMenu";
import PolyTable from "./PolyTable";
import { btn, Logo, Panel, PolyLogo, Screen, ThemeChoice, VariantChoice, WordsLogo } from "./Shell";
import WordsTable from "./WordsTable";

const KIND_NAME = { whot: "Naija Whot", words: "Naija Words", poly: "Naija Poly" } as const;
const KIND_HOME = { whot: "/", words: "/words", poly: "/poly" } as const;
const KIND_COMPUTER = { whot: "/computer", words: "/words/computer", poly: "/poly/computer" } as const;

const POLL_MS = 2500;
const noop = () => () => {};
const CHAT_MS = 4500;
const CHAT_LINES = [
  "Play fast!",
  "Nice move!",
  "Lucky you!",
  "Wahala!",
  "Watch out!",
  "Hmm…",
  "E choke!",
  "Good game!",
  "I'm coming for you!",
  "Sorry o!",
];

interface ChatMsg {
  name: string;
  text: string;
  key: number;
}

export default function RoomClient({ params }: { params: Promise<{ code: string }> }) {
  const code = use(params).code.toUpperCase();
  const router = useRouter();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const creds = useCreds(code);
  const playerId = creds?.playerId;
  const token = creds?.token;

  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const roomRef = useRef<RoomView | null>(null);
  const inFlight = useRef(0);
  const [chat, setChat] = useState<ChatMsg | null>(null);
  const [chatLog, setChatLog] = useState<ChatMsg[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState("");
  const chatKey = useRef(0);
  const [selfOffline, setSelfOffline] = useState(false);
  const fails = useRef(0);
  const dict = useDictionary(room?.kind === "words");

  /** Every view update goes through here so stale responses (older seq) never overwrite newer state. */
  const apply = useCallback((view: RoomView) => {
    const cur = roomRef.current?.game ?? roomRef.current?.words ?? roomRef.current?.poly;
    const next = view.game ?? view.words ?? view.poly;
    if (cur && next && next.seq < cur.seq) return;
    roomRef.current = view;
    setRoom(view);
  }, []);

  const refresh = useCallback(async () => {
    if (!playerId || !token) return;
    try {
      const view = await api<RoomView>(`/api/rooms/${code}?pid=${playerId}&token=${token}`);
      fails.current = 0;
      setSelfOffline(false);
      if (inFlight.current === 0) {
        apply(view);
        setError("");
      }
    } catch (e) {
      fails.current++;
      if (fails.current >= 2 || !navigator.onLine) setSelfOffline(true);
      setError((e as Error).message);
    }
  }, [code, playerId, token, apply]);

  const onRemoteUpdate = useCallback(
    (p: PublicUpdate | undefined) => {
      const r = roomRef.current;
      if (p && r?.game && p.seq > r.game.seq) {
        const merged = mergePublic(r.game, p);
        if (merged) {
          apply({ ...r, game: merged.view });
          if (merged.refetch) refresh();
          return;
        }
      }
      refresh();
    },
    [apply, refresh],
  );

  // Heartbeat: marks this player connected (waiting + playing). Others use it
  // to spot dropped connections and start the kick countdown.
  const beat = useEffectEvent(() => {
    void api(`/api/rooms/${code}/ping`, { playerId, token }).catch(() => {});
  });
  useEffect(() => {
    if (!playerId) return;
    beat();
    const t = setInterval(beat, 15_000);
    return () => clearInterval(t);
  }, [playerId]);

  useEffect(() => {
    if (!playerId) return;
    const first = setTimeout(refresh, 0);
    const poll = setInterval(refresh, POLL_MS);
    const channel = supabaseBrowser()
      .channel(roomChannel(code), { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "update" }, ({ payload }) => onRemoteUpdate(payload as PublicUpdate | undefined))
      .on("broadcast", { event: "chat" }, ({ payload }) => {
        const m = payload as ChatMsg;
        if (m?.text) {
          const msg = { name: String(m.name).slice(0, 16), text: String(m.text).slice(0, 60), key: ++chatKey.current };
          setChat(msg);
          setChatLog((l) => [...l.slice(-29), msg]);
        }
      })
      .subscribe();
    channelRef.current = channel;
    const onOffline = () => setSelfOffline(true);
    const onOnline = () => refresh();
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      channelRef.current = null;
      supabaseBrowser().removeChannel(channel);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [code, playerId, refresh, onRemoteUpdate]);

  const send = async (op: string, body: object = {}, optimistic?: RoomView) => {
    setBusy(true);
    inFlight.current++;
    if (optimistic) apply(optimistic);
    let gotView = false;
    try {
      const res = await api<RoomView | { ok: true }>(`/api/rooms/${code}/${op}`, { playerId, token, ...body });
      if ("you" in res) {
        gotView = true;
        apply(res);
        channelRef.current?.send({ type: "broadcast", event: "update", payload: res.game ? publicUpdate(res.game) : {} });
      } else {
        channelRef.current?.send({ type: "broadcast", event: "update", payload: {} });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      inFlight.current--;
      setBusy(false);
    }
    if (!gotView) await refresh();
  };
  const kickNow = useEffectEvent((targetId: string) => {
    void send("kick", { targetId });
  });

  // Count seconds since each player's last heartbeat; kick after the shared grace period.
  const [offline, setOffline] = useState<Record<string, number>>({});
  const kickAttempts = useRef(new Map<string, number>());
  useEffect(() => {
    const t = setInterval(() => {
      const r = roomRef.current;
      if (!r) return;
      const now = Date.now();
      const map: Record<string, number> = {};
      for (const p of r.players) {
        if (p.id === r.you || !p.seen || p.gone) continue;
        const s = Math.floor((now - p.seen) / 1000);
        if (s >= 15) map[p.id] = s;
      }
      setOffline(map);
      const game = r.game ?? r.words ?? r.poly;
      if (game && !game.winnerId && !r.words?.over) {
        for (const [id, s] of Object.entries(map)) {
          if (s < KICK_AFTER_SECONDS || game.eliminated.includes(id)) continue;
          if (!game.players.some((p) => p.id === id)) continue;
          const last = kickAttempts.current.get(id) ?? 0;
          if (now - last < 30_000) continue; // retry every 30s in case an attempt failed
          kickAttempts.current.set(id, now);
          kickNow(id);
        }
      }
    }, 5000);
    return () => clearInterval(t);
  }, []);

  const sendChat = (text: string, keepOpen = false) => {
    const name = roomRef.current?.players.find((p) => p.id === playerId)?.name ?? "Player";
    const msg = { name, text, key: ++chatKey.current };
    setChat(msg);
    setChatLog((l) => [...l.slice(-29), msg]);
    if (!keepOpen) setChatOpen(false);
    channelRef.current?.send({ type: "broadcast", event: "chat", payload: { name, text } });
  };

  const leave = async (to?: string) => {
    try {
      await send("leave");
    } finally {
      clearCreds(code);
      router.push(to ?? KIND_HOME[roomRef.current?.kind ?? "whot"]);
    }
  };

  if (!hydrated) return <Screen>{null}</Screen>;

  if (!creds) {
    return (
      <Screen back>
        <Logo />
        <MultiplayerMenu initialCode={code} />
      </Screen>
    );
  }

  if (!room) {
    return (
      <Screen back>
        <Panel>
          <p className="text-center text-lg font-semibold">{error || "Connecting to room…"}</p>
          {error && (
            <BusyLink href="/" onClick={() => clearCreds(code)} className={`${btn.primary} text-center`}>
              Back home
            </BusyLink>
          )}
        </Panel>
      </Screen>
    );
  }

  if (room.game || room.words || room.poly) {
    const isHost = room.hostId === room.you;
    const chatUi = (
      <>
        {chat && <ChatToast key={chat.key} msg={chat} />}
        {chatOpen && (
              <Modal>
                <h2 className="text-2xl font-bold mb-3">Chat</h2>
                <div className="max-h-44 overflow-y-auto flex flex-col gap-1.5 mb-3 rounded-xl bg-white p-2.5 border border-stone-200 text-left">
                  {chatLog.length === 0 ? (
                    <p className="text-sm text-stone-400 text-center py-4">No messages yet – say something!</p>
                  ) : (
                    chatLog.map((m) => (
                      <p key={m.key} className="text-sm">
                        <span className="font-bold text-emerald-700">{m.name}: </span>
                        {m.text}
                      </p>
                    ))
                  )}
                </div>
                <form
                  className="flex gap-2 mb-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = chatText.trim().slice(0, 60);
                    if (text) {
                      sendChat(text, true);
                      setChatText("");
                    }
                  }}
                >
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    maxLength={60}
                    placeholder="Type a message…"
                    className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border-2 border-stone-300 focus:border-emerald-500 outline-none bg-white"
                  />
                  <button
                    type="submit"
                    disabled={!chatText.trim()}
                    className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white font-semibold disabled:opacity-40 shrink-0"
                  >
                    Send
                  </button>
                </form>
                <div className="grid grid-cols-2 gap-2">
                  {CHAT_LINES.map((line) => (
                    <button
                      key={line}
                      onClick={() => sendChat(line)}
                      className="px-3 py-2.5 rounded-xl bg-white border-2 border-stone-300 font-semibold hover:border-emerald-500 hover:bg-emerald-50"
                    >
                      {line}
                    </button>
                  ))}
                </div>
                <button onClick={() => setChatOpen(false)} className="mt-4 text-sm text-stone-500 underline">
                  Close
                </button>
              </Modal>
        )}
      </>
    );
    const gameOverActions = (
      <>
        {isHost && room.players.filter((p) => !p.gone).length >= 2 ? (
          <BusyButton busy={busy} onClick={() => send("start")} className={`${btn.primary} w-auto! px-6`}>
            Play again
          </BusyButton>
        ) : room.players.filter((p) => !p.gone).length >= 2 ? (
          <p className="w-full text-sm text-stone-600">Waiting for the host to start a rematch…</p>
        ) : null}
        <BusyButton busy={busy} onClick={() => leave()} className={`${btn.ghost} w-auto! px-6`}>
          Leave
        </BusyButton>
      </>
    );

    if (room.poly) {
      return (
        <PolyTable
          view={room.poly}
          busy={busy}
          error={error}
          onAction={(action: PolyAction) => {
            const ok =
              room.poly!.turnPlayerId === room.you ||
              room.poly!.auction?.nextId === room.you ||
              room.poly!.trade?.to === room.you ||
              room.poly!.trade?.from === room.you;
            if (inFlight.current > 0 || !ok) return;
            void send("action", { action });
          }}
          onLeave={() => leave()}
          onChat={() => setChatOpen(true)}
          offline={offline}
          selfOffline={selfOffline}
          extras={chatUi}
          gameOverActions={gameOverActions}
        />
      );
    }

    if (room.words) {
      return (
        <WordsTable
          view={room.words}
          dict={dict}
          busy={busy}
          error={error}
          onAction={(action: WordsAction) => {
            if (inFlight.current > 0 || room.words!.turnPlayerId !== room.you) return;
            void send("action", { action });
          }}
          onLeave={() => leave()}
          onChat={() => setChatOpen(true)}
          offline={offline}
          selfOffline={selfOffline}
          extras={chatUi}
          gameOverActions={gameOverActions}
        />
      );
    }

    const act = (action: GameAction) => {
      if (inFlight.current > 0 || room.game!.turnPlayerId !== room.you) return;
      send("action", { action }, { ...room, game: optimisticView(room.game!, action) });
    };
    return (
      <GameTable
        view={room.game!}
        busy={busy}
        onPlay={(cardId, requestShape) => act({ type: "play", cardId, requestShape })}
        onDraw={() => act({ type: "draw" })}
        onNextRound={() => send("next", { round: room.game!.round })}
        onLeave={() => leave()}
        onChat={() => setChatOpen(true)}
        offline={offline}
        selfOffline={selfOffline}
        extras={chatUi}
        gameOverActions={gameOverActions}
      />
    );
  }

  return (
    <Lobby
      room={room}
      busy={busy}
      error={error}
      onStart={() => send("start")}
      onLeave={leave}
      onSettings={(variant, theme) => send("settings", { variant, theme })}
    />
  );
}

function ChatToast({ msg }: { msg: ChatMsg }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setVisible(false), CHAT_MS);
    return () => clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-[90%] animate-pop">
      <div className="flex items-center gap-2 bg-white text-stone-900 rounded-2xl shadow-xl px-4 py-2.5 border-2 border-emerald-400">
        <span className="w-7 h-7 rounded-full bg-emerald-500 text-white text-sm font-bold flex items-center justify-center shrink-0">
          {msg.name[0]?.toUpperCase()}
        </span>
        <p className="text-sm">
          <span className="font-bold">{msg.name}: </span>
          {msg.text}
        </p>
      </div>
    </div>
  );
}

function Lobby({
  room,
  busy,
  error,
  onStart,
  onLeave,
  onSettings,
}: {
  room: RoomView;
  busy: boolean;
  error: string;
  onStart: () => void;
  onLeave: (to?: string) => void;
  onSettings: (variant: Variant, theme: TableTheme) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const isHost = room.hostId === room.you;
  const quick = room.mode === "quick";
  const kind = room.kind;

  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const copy = async () => {
    const url = `${window.location.origin}/room/${room.code}`;
    const text = `Join my ${KIND_NAME[kind]} game! Code: ${room.code}\n${url}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* share cancelled */
    }
  };

  return (
    <Screen>
      {kind === "words" ? <WordsLogo /> : kind === "poly" ? <PolyLogo /> : <Logo />}
      <Panel>
        {quick ? (
          <>
            <h2 className="text-2xl font-bold text-center">Finding an opponent…</h2>
            <div className="flex justify-center">
              <div className="w-12 h-12 border-4 border-maroon border-t-transparent rounded-full animate-spin" />
            </div>
            <p className="text-center text-stone-600">Waiting {seconds}s</p>
            {seconds >= 20 && (
              <BusyButton busy={busy} onClick={() => onLeave(KIND_COMPUTER[kind])} className={btn.primary}>
                Play vs Computer instead
              </BusyButton>
            )}
          </>
        ) : (
          <>
            <p className="text-center text-sm font-semibold text-stone-600">Share this code with your friends</p>
            <button onClick={copy} className="text-5xl font-bold tracking-[0.25em] text-maroon text-center py-2 rounded-2xl bg-white border-2 border-dashed border-maroon/40">
              {room.code}
            </button>
            <p className="text-center text-sm text-stone-500 -mt-2">{copied ? "Copied!" : "Tap the code to copy / share"}</p>
            <div className="flex flex-col gap-2">
              {Array.from({ length: room.maxPlayers }, (_, i) => {
                const p = room.players[i];
                return (
                  <div
                    key={i}
                    className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 ${p ? "bg-white border-emerald-400" : "border-dashed border-stone-300 text-stone-400"}`}
                  >
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-white ${p ? "bg-maroon" : "bg-stone-300"}`}>
                      {p ? p.name[0].toUpperCase() : i + 1}
                    </span>
                    <span className="font-semibold flex-1">
                      {p ? p.name : "Waiting for player…"}
                      {p?.id === room.you && " (you)"}
                    </span>
                    {p?.id === room.hostId && <span className="text-xs font-bold text-gold bg-maroon px-2 py-0.5 rounded-full">HOST</span>}
                  </div>
                );
              })}
            </div>
            {isHost ? (
              <div className="flex flex-col gap-3 bg-white/60 rounded-2xl p-3">
                {kind === "whot" && (
                  <VariantChoice value={room.variant} onChange={(v) => onSettings(v, room.theme)} tournament={room.maxPlayers > 2} />
                )}
                <ThemeChoice value={room.theme} onChange={(t) => onSettings(room.variant, t)} />
              </div>
            ) : (
              <p className="text-center text-sm font-semibold text-maroon">
                {kind === "whot" ? `Mode: ${VARIANT_LABELS[room.variant]}` : KIND_NAME[kind]} · Table: {TABLE_THEMES[room.theme]}
              </p>
            )}
            <p className="text-center text-sm text-stone-600">
              {room.players.length}/{room.maxPlayers} joined · the game starts automatically when everyone is in
            </p>
            {isHost && room.players.length >= 2 && room.players.length < room.maxPlayers && (
              <BusyButton busy={busy} onClick={onStart} className={btn.gold}>
                Start now with {room.players.length} players
              </BusyButton>
            )}
          </>
        )}
        {error && <p className="text-red-700 text-sm text-center">{error}</p>}
        <BusyButton busy={busy} onClick={() => onLeave()} className={btn.ghost}>
          Cancel
        </BusyButton>
      </Panel>
    </Screen>
  );
}
