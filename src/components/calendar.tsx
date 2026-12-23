"use client";

import { useState } from "react";
import useSWR from "swr";
import { dayKey, parseDay, plural, todayIn } from "@/lib/format";
import { must, supabase } from "@/lib/supabase";
import type { Kind } from "@/lib/types";
import { useApp } from "./app-data";
import { Icon } from "./ui";

type Habit = { id: string; kind: Kind };

/**
 * Calendário do mês de uma pessoa. Com `habit`, só os dias daquele hábito.
 * O banco devolve apenas o que quem está olhando pode ver.
 */
export function Calendar({ person, habit, className = "bg-card" }: { person: string; habit?: Habit; className?: string }) {
  const { uid, group } = useApp();
  const today = todayIn(group.timezone);
  const [back, setBack] = useState(0);
  const t = parseDay(today);
  const first = new Date(t.getFullYear(), t.getMonth() - back, 1, 12);
  const last = new Date(t.getFullYear(), t.getMonth() - back + 1, 0, 12);
  const { data, error } = useSWR(["calendario", uid, person, habit?.id ?? "todos", dayKey(first)], () => {
    const q = supabase.from("entries").select("day,status").eq("user_id", person).gte("day", dayKey(first)).lte("day", dayKey(last));
    return must<{ day: string; status: "done" | "slip" }[]>(habit ? q.eq("habit_id", habit.id) : q);
  });
  const done = new Map<string, number>();
  const slips = new Set<string>();
  data?.forEach((e) => { if (e.status === "done") done.set(e.day, (done.get(e.day) ?? 0) + 1); else if (habit) slips.add(e.day); });
  const total = [...done.values()].reduce((a, b) => a + b, 0);
  const avoid = habit?.kind === "avoid_photo" || habit?.kind === "avoid_discreet";
  const fell = plural(slips.size, "queda", "quedas");
  const summary = error ? "Não consegui carregar" : !data ? "Carregando…"
    : !habit ? plural(total, "registro cumprido", "registros cumpridos")
      : habit.kind === "avoid_discreet" ? (slips.size ? fell : "Nenhuma queda")
        : `${plural(total, "dia cumprido", "dias cumpridos")}${avoid && slips.size ? `, ${fell}` : ""}`;
  const arrow = "grid size-11 place-items-center text-soft disabled:opacity-30";

  return (
    <section aria-label="Calendário" className={`rounded-2xl p-3 ${className}`}>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Mês anterior" className={`${arrow} rotate-180`} onClick={() => setBack(back + 1)}><Icon name="chevron" /></button>
        <h3 className="text-center font-bold first-letter:uppercase" aria-live="polite">{first.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
          <span className="block text-sm font-normal text-soft">{summary}</span></h3>
        <button type="button" aria-label="Próximo mês" className={arrow} disabled={back === 0} onClick={() => setBack(back - 1)}><Icon name="chevron" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => <span key={i} aria-hidden className="text-sm text-soft">{d}</span>)}
        {Array.from({ length: last.getDate() }, (_, i) => {
          const key = dayKey(new Date(first.getFullYear(), first.getMonth(), i + 1, 12));
          const n = done.get(key) ?? 0;
          const slip = slips.has(key);
          const look = slip ? "border-2 border-slip text-slip" : n ? "bg-ink text-bg" : "bg-raised/50 text-soft";
          return (
            <span key={key} role="img" aria-label={`Dia ${i + 1}: ${slip ? "caiu" : habit ? (n ? "cumprido" : "sem registro") : plural(n, "cumprido", "cumpridos")}`}
              style={i === 0 ? { gridColumnStart: ((first.getDay() + 6) % 7) + 1 } : undefined}
              className={`grid aspect-square content-center rounded-lg leading-none ${look} ${key === today ? "outline-2 outline-accent" : ""} ${key > today ? "opacity-40" : ""}`}>
              <span className="text-sm font-semibold">{i + 1}</span>{!habit && n > 0 && <span className="mt-0.5 text-xs font-bold">{n}x</span>}
            </span>
          );
        })}
      </div>
      {avoid && slips.size > 0 && <p className="mt-3 flex items-center justify-center gap-2 text-sm text-soft"><span aria-hidden className="size-4 rounded border-2 border-slip" />dia em que caiu</p>}
    </section>
  );
}
