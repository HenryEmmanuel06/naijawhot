"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function Spinner({ className = "w-5 h-5" }: { className?: string }) {
  return <span className={`inline-block border-[3px] border-current border-t-transparent rounded-full animate-spin align-[-0.15em] ${className}`} />;
}

/**
 * Button that disables itself and shows a spinner while its (async) onClick is
 * running – stops double-taps on slow connections. Pass `busy` when a shared
 * in-flight flag should also lock it.
 */
export function BusyButton({
  onClick,
  children,
  disabled,
  className,
  busy,
  pendingLabel,
}: {
  onClick?: () => void | Promise<unknown>;
  children: React.ReactNode;
  disabled?: boolean;
  className?: string;
  busy?: boolean;
  /** Shown while this button's own click is in flight (falls back to children). */
  pendingLabel?: React.ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const locked = pending || !!busy;
  const fire = async () => {
    if (locked || disabled) return;
    setPending(true);
    try {
      await onClick?.();
    } finally {
      setPending(false);
    }
  };
  return (
    <button onClick={fire} disabled={disabled || locked} className={className}>
      <span className="inline-flex items-center justify-center gap-2">
        {locked && <Spinner className="w-4 h-4" />}
        {pending && pendingLabel !== undefined ? pendingLabel : children}
      </span>
    </button>
  );
}

/**
 * Navigation button that shows a spinner from the moment it is tapped until the
 * new page loads (or the user returns). Uses a button instead of Link so the
 * loading state is guaranteed to render.
 */
export function BusyLink({
  href,
  className,
  children,
  onClick,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset the spinner when the route actually changes (menu pages can stay
  // mounted in the router cache), on pageshow/focus, and after a safety timeout.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setPending(false);
  }
  useEffect(() => {
    const reset = () => setPending(false);
    window.addEventListener("pageshow", reset);
    window.addEventListener("focus", reset);
    return () => {
      window.removeEventListener("pageshow", reset);
      window.removeEventListener("focus", reset);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const go = () => {
    if (pending) return;
    setPending(true);
    onClick?.();
    router.push(href);
    timer.current = setTimeout(() => setPending(false), 6000);
  };

  return (
    <button onClick={go} disabled={pending} className={className}>
      <span className="inline-flex items-center justify-center gap-2">
        {pending && <Spinner className="w-4 h-4" />}
        {children}
      </span>
    </button>
  );
}
