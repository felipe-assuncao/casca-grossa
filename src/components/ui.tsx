"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import useSWR from "swr";
import { friendly, must, supabase } from "@/lib/supabase";

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { look?: "accent" | "plain" | "quiet" | "slip"; busy?: boolean };

const LOOKS = {
  accent: "bg-accent text-accent-ink",
  plain: "bg-raised text-ink",
  quiet: "text-soft underline underline-offset-4 decoration-line",
  slip: "border-2 border-slip/50 text-slip",
};

export function Btn({ look = "accent", busy, className = "", children, disabled, type = "button", ...rest }: BtnProps) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined}
      className={`min-h-11 rounded-xl px-4 py-2 font-bold transition duration-100 active:scale-[0.98] disabled:opacity-50 ${LOOKS[look]} ${className}`} {...rest}>
      {busy ? "Só um segundo…" : children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-soft">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full min-h-12 rounded-xl border border-line bg-bg px-3.5 py-2.5 text-ink placeholder:text-soft/80";

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: [T, string][]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl bg-card p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
          className={`min-h-10 flex-1 rounded-lg px-2 font-semibold ${v === value ? "bg-raised text-ink" : "text-soft"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const from = useRef<number | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  // arrastar o topo para baixo fecha, como nos apps do celular
  const drag = (y: number | null, end = false) => {
    if (from.current === null || !ref.current) return;
    const dy = y === null ? 0 : Math.max(0, y - from.current);
    ref.current.style.transform = end || !dy ? "" : `translateY(${dy}px)`;
    if (end) { from.current = null; if (dy > 90) onClose(); }
  };
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet-top -mx-5 mb-4 flex touch-none items-start justify-between gap-3 px-5 pt-5"
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" || (e.target as Element).closest("button")) return;
          from.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => drag(e.clientY)} onPointerUp={(e) => drag(e.clientY, true)} onPointerCancel={() => drag(null, true)}>
        <h2 id={id} className="font-display text-3xl">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center text-soft">
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function ConfirmSheet({ title, text, action, onConfirm, onClose }: {
  title: string; text: string; action: string; onConfirm: () => Promise<unknown>; onClose: () => void;
}) {
  const { busy, run } = useAction();
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="mb-5 text-soft">{text}</p>
      <div className="grid gap-2">
        <Btn look="slip" busy={busy} onClick={() => run(async () => { await onConfirm(); onClose(); })}>{action}</Btn>
        <Btn look="plain" onClick={onClose}>Cancelar</Btn>
      </div>
    </Sheet>
  );
}

type ToastAction = { label: string; run: () => void };
const ToastContext = createContext<(msg: string, action?: ToastAction) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; n: number; action?: ToastAction } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const show = useCallback((msg: string, action?: ToastAction) => setToast((t) => ({ msg, action, n: (t?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!toast) return;
    // popover fica acima das janelas abertas
    const el = ref.current;
    if (el?.matches(":popover-open")) el.hidePopover();
    el?.showPopover?.();
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <ToastContext value={show}>
      {children}
      <div ref={ref} popover="manual" role="status" aria-live="polite"
        className={`toast fixed inset-x-4 top-auto bottom-[calc(108px+env(safe-area-inset-bottom))] mx-auto w-auto max-w-md rounded-xl bg-ink px-4 py-1 font-semibold text-bg ${toast ? "" : "invisible"}`}>
        <span className="flex min-h-11 items-center justify-center gap-4">
          {toast?.msg}
          {toast?.action && <button type="button" className="min-h-11 px-1 underline underline-offset-4" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
        </span>
      </div>
    </ToastContext>
  );
}

/** Trava o botão enquanto roda e mostra o erro em português. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { toast(friendly(e)); } finally { setBusy(false); }
  };
  return { busy, run };
}

export function usePhotoUrl(path: string | null | undefined) {
  return useSWR(path ? ["foto", path] : null,
    async () => (await must(supabase.storage.from("photos").createSignedUrl(path!, 3600))).signedUrl,
    { revalidateOnFocus: false, revalidateIfStale: false, refreshInterval: 50 * 60_000, dedupingInterval: 50 * 60_000 });
}

export function Avatar({ name, path, size = 40 }: { name: string; path: string | null; size?: number }) {
  const { data } = usePhotoUrl(path);
  return (
    <span aria-hidden className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-raised font-display text-ink"
      style={{ width: size, height: size, fontSize: size * 0.48 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada e temporária */}
      {data ? <img src={data} alt="" className="size-full object-cover" /> : name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Marca de cumprido: disco claro com visto, sem enfeite. */
export function DoneMark({ size = 44 }: { size?: number }) {
  return (
    <span role="img" aria-label="Cumprido" className="done-mark grid shrink-0 place-items-center rounded-full bg-ink text-bg" style={{ width: size, height: size }}>
      <Icon name="today" size={size * 0.6} />
    </span>
  );
}

export function HabitIcon({ icon, size = 44 }: { icon: string; size?: number }) {
  const path = HABIT_PATHS[icon.replace(/\uFE0F/g, "")];
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-xl bg-raised" style={{ width: size, height: size, fontSize: size * 0.52 }}>
      {path ? <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
        : <span className="mono">{icon}</span>}
    </span>
  );
}

export function Stepper({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (n: number) => void }) {
  const b = "grid size-11 place-items-center rounded-lg bg-raised text-2xl leading-none font-bold disabled:opacity-35";
  return (
    <div role="group" aria-label={label} className="flex shrink-0 items-center">
      <button type="button" aria-label={`Menos, ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={b}>−</button>
      <output className="w-10 text-center font-display text-2xl">{value}</output>
      <button type="button" aria-label={`Mais, ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={b}>+</button>
    </div>
  );
}

export function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-card px-5 py-8 text-center">
      <p className="font-display text-2xl">{title}</p>
      {children && <div className="mt-2 text-soft">{children}</div>}
    </div>
  );
}

export function LoadError({ retry }: { retry: () => void }) {
  return (
    <Notice title="Não consegui carregar">
      <p className="mb-4">Confira sua internet.</p>
      <Btn look="plain" onClick={retry}>Tentar de novo</Btn>
    </Notice>
  );
}

/** Ocupa o lugar do conteúdo, para a tela não pular quando ele chega. */
export function Loading({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">Carregando…</span>
      {Array.from({ length: rows }, (_, i) => <span key={i} className="pulse block h-15 rounded-xl bg-card" />)}
    </div>
  );
}

/** Toque curto no aparelho, onde existe (Android). */
export const buzz = () => { navigator.vibrate?.(12); };

// Os ícones dos hábitos prontos em traço, nítidos em qualquer tela. Outro emoji aparece como a pessoa escolheu.
const HABIT_PATHS: Record<string, string> = {
  "🏋": "M2.5 10v4M6 7v10M6 12h12M18 7v10M21.5 10v4",
  "⏰": "M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2.500 2M5 3L2.500 5.500M19 3l2.500 2.500",
  "📚": "M12 6.500C10 5 7 4.500 3 4.500v14c4 0 7 .5 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .5-9 2zM12 6.500v14",
  "🎓": "M12 4.500l-10.500 5 10.500 5 10.500-5zM6 11.800V17c3 3 9 3 12 0v-5.200M22.500 9.500V15",
  "🍬": "M12 16a4 4 0 100-8 4 4 0 000 8zM8.600 10L3 7.500 4 12l-1 4.500L8.600 14M15.400 10L21 7.500 20 12l1 4.500-5.600-2.500",
  "🛡": "M12 3l8 3v6c0 4.500-3.200 7.700-8 9-4.800-1.300-8-4.500-8-9V6z",
  "💧": "M12 3c3.500 4.500 6 7.500 6 11a6 6 0 01-12 0c0-3.500 2.500-6.500 6-11z",
  "🧘": "M12 7.500a2.300 2.300 0 100-4.600 2.300 2.300 0 000 4.600zM12 10.500c-3 0-4.200 2-4.700 4.500L4 17M12 10.500c3 0 4.200 2 4.700 4.500l3.300 2M5 20.500c3 .5 5-1.500 7-3 2 1.500 4 3.500 7 3",
  "⭐": "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z",
};

const PATHS = {
  today: "M5 12.5l4.5 4.5L19 7.5",
  feed: "M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17",
  ranking: "M5 20v-7h4v7M10 20V5h4v15M15 20v-10h4v10",
  profile: "M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c1-4 4-5.5 7.500-5.500s6.500 1.500 7.500 5.500",
  group: "M9 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 20c.6-4 3-6 6.500-6s5.900 2 6.500 6M16 4.500a3.500 3.500 0 010 6.500M18 14.500c2 .8 3.200 2.600 3.500 5.500",
  close: "M6 6l12 12M18 6L6 18",
  camera: "M4 8h3.500L9 5.500h6L16.500 8H20v11H4zM12 16.500a3.500 3.500 0 100-7 3.500 3.500 0 000 7z",
  flip: "M4 12a8 8 0 0114-5.300L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.300L4 15M4 20v-5h5",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  chevron: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  video: "M3 6.500h12v11H3zM15 10.500l6-3.500v10l-6-3.500",
  smile: "M12 21a9 9 0 100-18 9 9 0 000 18zM8.500 14c1.800 2.300 5.200 2.300 7 0M9 9.500h.01M15 9.500h.01",
  bell: "M6 16V10.500a6 6 0 0112 0V16l1.500 2h-15zM10 21h4",
} as const;

export function Icon({ name, size = 24 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={name === "more" ? 3 : 2} strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>
  );
}
