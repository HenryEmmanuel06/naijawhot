import type { Card as CardT, Shape } from "@/lib/whot/types";

const SIZES = {
  sm: "w-10 h-14 rounded-md",
  md: "w-16 h-24 sm:w-20 sm:h-28 rounded-lg",
  lg: "w-20 h-28 sm:w-24 sm:h-34 rounded-xl",
};

export type CardSize = keyof typeof SIZES;

export function ShapeIcon({ shape, className = "" }: { shape: Shape; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor" aria-hidden>
      {shape === "circle" && <circle cx="50" cy="50" r="42" />}
      {shape === "triangle" && <polygon points="50,8 95,90 5,90" />}
      {shape === "cross" && <path d="M37 6h26v31h31v26H63v31H37V63H6V37h31z" />}
      {shape === "square" && <rect x="10" y="10" width="80" height="80" />}
      {shape === "star" && <polygon points="50,4 62,37 97,37 69,58 80,94 50,72 20,94 31,58 3,37 38,37" />}
      {shape === "whot" && (
        <text x="50" y="72" textAnchor="middle" fontSize="62" fontWeight="700" fontStyle="italic" fontFamily="serif">
          W
        </text>
      )}
    </svg>
  );
}

function Corner({ card, flip }: { card: CardT; flip?: boolean }) {
  return (
    <div className={`absolute flex flex-col items-center leading-none ${flip ? "bottom-1 right-1 rotate-180" : "top-1 left-1"}`}>
      <span className="text-[0.7em] font-bold">{card.number}</span>
      {card.shape !== "whot" && <ShapeIcon shape={card.shape} className="w-[0.55em] h-[0.55em] mt-0.5" />}
    </div>
  );
}

export function CardFace({ card, size = "md" }: { card: CardT; size?: CardSize }) {
  const text = size === "sm" ? "text-base" : size === "md" ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl";
  return (
    <div className={`${SIZES[size]} ${text} relative bg-white text-maroon border-2 border-white shadow-lg ring-1 ring-black/20 select-none`}>
      <Corner card={card} />
      <Corner card={card} flip />
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {card.shape === "whot" ? (
          <span className="font-serif italic font-bold text-[0.9em]">Whot</span>
        ) : (
          <ShapeIcon shape={card.shape} className="w-[55%] h-[55%]" />
        )}
      </div>
    </div>
  );
}

export function CardBack({ size = "md", children }: { size?: CardSize; children?: React.ReactNode }) {
  return (
    <div className={`${SIZES[size]} relative bg-maroon border-2 border-white shadow-lg ring-1 ring-black/30 select-none overflow-hidden`}>
      <div className="absolute inset-1 rounded-[inherit] border border-white/50 flex items-center justify-center">
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle, transparent 30%, rgba(255,255,255,0.6) 31%, rgba(255,255,255,0.6) 34%, transparent 35%)",
            backgroundSize: "12px 12px",
          }}
        />
        {size !== "sm" && (
          <span className="absolute top-1 rotate-180 font-serif italic font-bold text-white/90 text-sm sm:text-lg">Whot</span>
        )}
        {size !== "sm" && <span className="font-serif italic font-bold text-white/90 text-sm sm:text-lg absolute bottom-1">Whot</span>}
        {children && <div className="relative">{children}</div>}
      </div>
    </div>
  );
}
