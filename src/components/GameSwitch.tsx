"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const GAMES = [
  { href: "/", name: "Naija Whot", color: "#10b981" },
  { href: "/words", name: "Naija Words", color: "#f59e0b" },
  { href: "/poly", name: "Naija Poly", color: "#38bdf8" },
];

/** The game switcher pinned to the top-right corner of every menu screen. */
export function GameSwitch() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [nav, setNav] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const reset = () => setNav(null);
    document.addEventListener("pointerdown", close);
    window.addEventListener("pageshow", reset);
    window.addEventListener("focus", reset);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("pageshow", reset);
      window.removeEventListener("focus", reset);
    };
  }, []);

  const active = GAMES.find((g) => (g.href === "/" ? pathname === "/" : pathname.startsWith(g.href)));

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="px-3.5 py-2 rounded-full bg-black/30 text-white text-sm font-semibold border border-white/30 hover:bg-black/40 transition"
      >
        Switch game ▾
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-44 rounded-2xl bg-amber-50 text-stone-900 shadow-2xl border-2 border-white/60 overflow-hidden z-50 animate-pop">
          {GAMES.map((g) => {
            const here = g === active;
            return (
              <button
                key={g.href}
                disabled={here || !!nav}
                onClick={() => {
                  setNav(g.href);
                  setOpen(false);
                  router.push(g.href);
                }}
                className={`w-full flex items-center gap-2.5 px-4 py-3 text-left font-semibold transition ${here ? "bg-emerald-100 text-emerald-900" : "hover:bg-amber-100"} disabled:opacity-60`}
              >
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: g.color }} />
                <span className="flex-1">{g.name}</span>
                {here ? (
                  <span className="text-xs font-bold text-emerald-700">HERE</span>
                ) : nav === g.href ? (
                  <span className="w-4 h-4 border-2 border-stone-500 border-t-transparent rounded-full animate-spin" />
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
