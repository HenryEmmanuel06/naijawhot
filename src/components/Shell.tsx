import { Suspense } from "react";
import { TABLE_THEMES, VARIANT_LABELS, type TableTheme, type Variant } from "@/lib/whot/types";
import { BusyLink } from "./Btn";
import { CardFace } from "./Card";
import { GameSwitch } from "./GameSwitch";

export const THEME_CLASS: Record<TableTheme, string> = {
  wood: "wood-table",
  felt: "table-felt",
  royal: "table-royal",
  night: "table-night",
  sand: "table-sand",
};

const THEME_SWATCH: Record<TableTheme, string> = {
  wood: "bg-[#a0612f]",
  felt: "bg-[#1f6f43]",
  royal: "bg-[#3b2a6e]",
  night: "bg-[#101826]",
  sand: "bg-[#c9a05e]",
};

export function ThemeChoice({ value, onChange }: { value: TableTheme; onChange: (v: TableTheme) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-semibold text-stone-600">Table background</span>
      <div className="grid grid-cols-5 gap-2">
        {(Object.keys(TABLE_THEMES) as TableTheme[]).map((t) => (
          <button
            key={t}
            onClick={() => onChange(t)}
            title={TABLE_THEMES[t]}
            className={`flex flex-col items-center gap-1 ${t === value ? "" : "opacity-60 hover:opacity-100"}`}
          >
            <span className={`w-full aspect-square rounded-xl border-4 ${THEME_SWATCH[t]} ${t === value ? "border-gold" : "border-white"}`} />
            <span className="text-[10px] font-semibold text-stone-600 text-center leading-tight">{TABLE_THEMES[t]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Logo() {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex -space-x-8">
        {[
          { id: "a", shape: "circle", number: 7 },
          { id: "b", shape: "whot", number: 20 },
          { id: "c", shape: "star", number: 5 },
        ].map((c, i) => (
          <div key={c.id} style={{ transform: `rotate(${(i - 1) * 14}deg) translateY(${i === 1 ? -8 : 0}px)` }}>
            <CardFace card={c as Parameters<typeof CardFace>[0]["card"]} size="md" />
          </div>
        ))}
      </div>
      <h1 className="text-5xl sm:text-6xl font-bold text-white text-outline tracking-tight">
        Naija <span className="text-gold">Whot</span>
      </h1>
    </div>
  );
}

const LOGO_TILES: [string, number][] = [
  ["W", 4],
  ["O", 1],
  ["R", 1],
  ["D", 2],
  ["S", 1],
];

export function WordsLogo() {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-1.5">
        {LOGO_TILES.map(([l, v], i) => (
          <span
            key={l}
            style={{ transform: `rotate(${(i - 2) * 5}deg) translateY(${Math.abs(i - 2) * 3}px)` }}
            className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-gradient-to-b from-[#fcf0cf] to-[#e6c98a] border border-[#b8934f] shadow-[0_3px_0_#9c7a3c] flex items-center justify-center text-3xl font-bold text-stone-900"
          >
            {l}
            <span className="absolute bottom-0.5 right-1 text-[10px] font-semibold">{v}</span>
          </span>
        ))}
      </div>
      <h1 className="text-5xl sm:text-6xl font-bold text-white text-outline tracking-tight">
        Naija <span className="text-gold">Words</span>
      </h1>
    </div>
  );
}

const POLY_STRIP = ["#955436", "#aae0fa", "#d93a96", "#f7922c", "#ed1b24", "#1fb25a", "#1e4e9c"];

export function PolyLogo() {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-end gap-1.5">
        {POLY_STRIP.map((c, i) => (
          <span
            key={c}
            style={{ background: c, transform: `translateY(${i % 2 ? -4 : 2}px) rotate(${(i - 3) * 4}deg)` }}
            className="w-8 h-10 sm:w-9 sm:h-11 rounded-md border-2 border-white shadow-lg"
          />
        ))}
        <span className="text-4xl sm:text-5xl leading-none -ml-1">⚀⚅</span>
      </div>
      <h1 className="text-5xl sm:text-6xl font-bold text-white text-outline tracking-tight">
        Naija <span className="text-gold">Poly</span>
      </h1>
    </div>
  );
}

export function Screen({ children, back }: { children: React.ReactNode; back?: boolean }) {
  return (
    <main className="wood-table min-h-dvh w-full flex flex-col items-center justify-center p-4 gap-8 relative">
      {back && (
        <div className="absolute top-4 left-4 z-20">
          <BusyLink href="/" className="px-4 py-2 rounded-full bg-black/30 text-white font-semibold border border-white/30 hover:bg-black/40">
            ← Home
          </BusyLink>
        </div>
      )}
      <div className="absolute top-4 right-4 z-20">
        <Suspense fallback={null}>
          <GameSwitch />
        </Suspense>
      </div>
      {children}
    </main>
  );
}

export function Panel({ children }: { children: React.ReactNode }) {
  return <div className="w-full max-w-md bg-amber-50/95 text-stone-900 rounded-3xl shadow-2xl p-6 flex flex-col gap-4">{children}</div>;
}

export const btn = {
  primary:
    "w-full py-3.5 rounded-2xl bg-maroon text-white text-lg font-bold shadow-[0_4px_0_#5e1013] active:translate-y-1 active:shadow-none disabled:opacity-50 transition",
  gold: "w-full py-3.5 rounded-2xl bg-gold text-maroon-dark text-lg font-bold shadow-[0_4px_0_#b38f0e] active:translate-y-1 active:shadow-none disabled:opacity-50 transition",
  sky: "w-full py-3.5 rounded-2xl bg-sky-500 text-white text-lg font-bold shadow-[0_4px_0_#0369a1] active:translate-y-1 active:shadow-none disabled:opacity-50 transition",
  ghost: "w-full py-3 rounded-2xl bg-stone-200 text-stone-800 font-semibold hover:bg-stone-300 transition",
};

export function NameInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-semibold text-stone-600">Your name</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={16}
        placeholder="Enter your name"
        className="px-4 py-3 rounded-xl border-2 border-stone-300 focus:border-maroon outline-none text-lg bg-white"
      />
    </label>
  );
}

const VARIANT_HELP: Record<Variant, string> = {
  check: "When someone checks up, everyone else counts their cards – the highest count is out.",
  highest: "Players who check up are safe. When the market finishes, the highest count is out.",
};

export function VariantChoice({
  value,
  onChange,
  tournament,
}: {
  value: Variant;
  onChange: (v: Variant) => void;
  tournament: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Choice
        label="Game mode"
        value={value}
        onChange={onChange}
        options={(Object.keys(VARIANT_LABELS) as Variant[]).map((v) => ({ value: v, label: VARIANT_LABELS[v] }))}
      />
      <p className="text-xs text-stone-600">
        {VARIANT_HELP[value]}
        {tournament && " Players who are out keep watching, and rounds continue until one winner is left."}
      </p>
    </div>
  );
}

export function Choice<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-semibold text-stone-600">{label}</span>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map((o) => (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            className={`py-3 rounded-xl font-bold border-2 transition ${
              o.value === value ? "bg-maroon text-white border-maroon" : "bg-white border-stone-300 text-stone-700 hover:border-maroon"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
