"use client";

import { useState } from "react";
import useSWR from "swr";
import { useApp } from "@/components/app-data";
import { ForfeitSheet } from "@/components/challenge";
import { PersonLink } from "@/components/profile-view";
import { Avatar, Btn, Icon, Loading, LoadError } from "@/components/ui";
import { daysBetween, plural, shortDay, todayIn } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import type { RankRow } from "@/lib/types";

export default function Ranking() {
  const { uid, group, isAdmin } = useApp();
  const [editing, setEditing] = useState(false);
  const [period, setPeriod] = useState<"week" | "month" | "challenge">("challenge");
  const { data, error, mutate } = useSWR(["ranking", uid, group.id, period], () => rpc<RankRow[]>("ranking", { p_group: group.id, p_period: period }));
  const today = todayIn(group.timezone);
  const ch = group.challenges.find((c) => c.starts_on <= today);
  const left = ch ? daysBetween(today, ch.ends_on) : 0;
  const low = Math.min(...(data ?? []).map((r) => r.points));
  // empate geral não tem último lugar
  const pays = (r: RankRow) => period === "challenge" && !!ch?.stake && r.points === low && data!.some((x) => x.points > low);

  return (
    <>
      <h1 className="mb-4 font-display text-5xl">Ranking</h1>
      <div className="mb-5 flex gap-5 border-b border-line" role="group" aria-label="Período">
        {([["challenge", "Desafio"], ["month", "Mês"], ["week", "Semana"]] as const).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={period === v} onClick={() => setPeriod(v)}
            className={`-mb-px min-h-11 border-b-3 font-semibold ${period === v ? "border-accent text-ink" : "border-transparent text-soft"}`}>{t}</button>
        ))}
      </div>
      {period === "challenge" && (ch ? (
        <div className="mb-5">
          <p className="text-lg font-bold">{ch.name}</p>
          <p className="text-soft">{left < 0 ? `Terminou em ${shortDay(ch.ends_on)}` : left === 0 ? "Termina hoje" : `${left === 1 ? "Falta" : "Faltam"} ${plural(left, "dia", "dias")}, até ${shortDay(ch.ends_on)}`}</p>
          {ch.stake && <p className="mt-1">Prenda do último: <strong>{ch.stake}</strong></p>}
          {isAdmin && left >= 0 && <Btn look="quiet" className="!px-0" onClick={() => setEditing(true)}>{ch.stake ? "Mudar prenda" : "Definir uma prenda"}</Btn>}
          {editing && <ForfeitSheet challenge={ch} onClose={() => setEditing(false)} />}
        </div>
      ) : <p className="mb-5 text-soft">O desafio ainda não começou.</p>)}
      {!data ? (error ? <LoadError retry={() => void mutate()} /> : <Loading />) : (
        <ol className="divide-y divide-line">
          {data.map((r) => {
            const place = data.filter((x) => x.points > r.points).length + 1; // empate divide a posição
            return (
              <li key={r.user_id}>
                <PersonLink id={r.user_id} className="flex min-h-18 items-center gap-3 py-2.5">
                  <span className={`w-8 text-center font-display text-3xl ${place === 1 && r.points > 0 ? "text-accent-text" : "text-soft"}`}>{place}</span>
                  <Avatar name={r.nickname} path={r.avatar_path} size={48} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-lg font-bold">{r.nickname}{r.user_id === uid && " (você)"}</span>
                    {pays(r) && <span className="block text-sm text-slip">{left < 0 ? "Paga a prenda" : "Na berlinda"}</span>}
                  </span>
                  <span className="text-right"><span className="block font-display text-3xl leading-none">{r.points}</span><span className="text-sm text-soft">{r.points === 1 ? "ponto" : "pontos"}</span></span>
                  <span className="-mr-1 text-soft"><Icon name="chevron" size={18} /></span>
                </PersonLink>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-4 text-sm text-soft">Toque em alguém para ver os hábitos e os dias.</p>
    </>
  );
}
