"use client";

import useSWR from "swr";
import { parseDay, plural, shortDay, todayIn } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import type { WeekRecap } from "@/lib/types";
import { useApp } from "./app-data";

const names = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`);

/** Fechamento da semana anterior. Aparece no feed só na segunda e na terça. */
export function WeekRecapCard() {
  const { uid, group } = useApp();
  const today = todayIn(group.timezone);
  const show = [1, 2].includes(parseDay(today).getDay());
  const { data: r } = useSWR(show ? ["resumo", uid, group.id, today] : null, () => rpc<WeekRecap>("week_recap", { p_group: group.id }));
  if (!r?.rows?.length) return null;
  const top = r.rows[0].points;
  const low = r.rows.at(-1)!.points;
  if (top === 0) return null;
  const who = (n: number) => names(r.rows.filter((x) => x.points === n).map((x) => x.nickname));
  const stake = group.challenges.find((c) => c.starts_on <= today && c.ends_on >= today)?.stake;
  const lines: [string, string, string][] = [["Na frente", who(top), plural(top, "ponto", "pontos")]];
  if (r.streak) lines.push(["Maior sequência", r.streak.nickname, `${r.streak.habit}, ${plural(r.streak.days, "dia", "dias")}`]);
  if (low < top) lines.push(["Em último", who(low), plural(low, "ponto", "pontos")]);
  return (
    <section className="mb-5 rounded-2xl bg-card p-4">
      <h2 className="font-display text-2xl">Fechou a semana</h2>
      <p className="mb-2 text-sm text-soft">{shortDay(r.from)} a {shortDay(r.to)}</p>
      <dl className="divide-y divide-line">
        {lines.map(([k, name, detail]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 py-2.5"><dt className="shrink-0 text-soft">{k}</dt><dd className="text-right"><strong>{name}</strong><span className="block text-sm text-soft">{detail}</span></dd></div>
        ))}
      </dl>
      {stake && low < top && <p className="mt-1 border-t border-line pt-3 text-sm">Se o desafio acabasse assim, a prenda seria: <strong>{stake}</strong></p>}
    </section>
  );
}
