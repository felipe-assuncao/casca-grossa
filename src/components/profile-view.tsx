"use client";

import { useState } from "react";
import Link from "next/link";
import { freqLabel, plural, shortDay, streakUnit } from "@/lib/format";
import { stageOf } from "@/lib/journey";
import type { FriendHabit, PublicProfile } from "@/lib/types";
import { useApp } from "./app-data";
import { Stairs } from "./art";
import { Calendar } from "./calendar";
import { Avatar, HabitIcon, Icon, Sheet, usePhotoUrl } from "./ui";

/** Nome ou foto que leva ao perfil da pessoa. */
export function PersonLink({ id, className, label, children }: { id: string; className?: string; label?: string; children: React.ReactNode }) {
  const { uid } = useApp();
  return <Link href={id === uid ? "/perfil" : `/amigo?id=${id}`} aria-label={label} className={className}>{children}</Link>;
}

/** O mesmo perfil para você e para os amigos. `onHabit` só existe no seu. */
export function ProfileView({ profile: p, action, onHabit }: { profile: PublicProfile; action?: React.ReactNode; onHabit?: (h: FriendHabit) => void }) {
  const stage = stageOf(p.days);
  const [open, setOpen] = useState<FriendHabit | null>(null);
  const best = Math.max(0, ...p.habits.filter((h) => h.freq !== "weekly").map((h) => h.best));
  return (
    <>
      <header className="mb-6 flex items-center gap-4">
        <Avatar name={p.nickname} path={p.avatar_path} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-4xl break-words">{p.nickname}</h1>
          <p className="font-semibold text-accent-text">{stage.name}</p>
        </div>
        {action}
      </header>

      <section aria-label="Jornada" className="mb-7">
        <Stairs stage={stage.index} />
        <p className="mt-3 text-lg font-semibold">{stage.text}</p>
        <p className="text-soft">{stage.next ? `${stage.left === 1 ? "Falta" : "Faltam"} ${plural(stage.left, "dia", "dias")} para ${stage.next.name}.` : "Chegou ao topo da escadaria."}</p>
      </section>

      <dl className="mb-8 grid grid-cols-3 divide-x divide-line border-y border-line py-3 text-center">
        {[["Dias de jornada", p.days], ["Metas cumpridas", p.done], ["Recorde em dias", best]].map(([k, v]) => (
          <div key={k} className="flex flex-col-reverse px-1"><dt className="text-sm text-soft">{k}</dt><dd className="font-display text-4xl">{v}</dd></div>
        ))}
      </dl>

      <Medals best={best} />
      <Evolution weeks={p.weeks} />

      <section className="mb-8">
        <h2 className="mb-1 font-display text-2xl">Hábitos</h2>
        {p.habits.length === 0 ? <p className="text-soft">Nenhum hábito público.</p> : (
          <ul className="divide-y divide-line">
            {p.habits.map((h) => {
              const inner = (
                <>
                  <HabitIcon icon={h.icon} />
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{h.name}</span>
                    <span className="block text-sm text-soft">{h.kind === "avoid_discreet" ? "" : `${plural(h.done, "vez", "vezes")} · `}recorde {h.best} {streakUnit(h, h.best)}</span></span>
                  <span className="text-right"><span className="block font-display text-3xl">{h.streak}</span><span className="block text-xs text-soft">{streakUnit(h, h.streak)}</span></span>
                </>
              );
              const cls = "flex min-h-16 w-full items-center gap-3 py-2 text-left";
              return <li key={h.id}><button type="button" className={cls} onClick={() => (onHabit ?? setOpen)(h)}>{inner}<span className="text-soft"><Icon name="chevron" size={18} /></span></button></li>;
            })}
          </ul>
        )}
      </section>

      <details className="mb-8">
        <summary className="flex min-h-11 items-center gap-1 font-display text-2xl"><span className="turn transition-transform"><Icon name="chevron" size={20} /></span>Calendário geral</summary>
        <div className="pt-2"><Calendar person={p.id} /></div>
      </details>

      {p.photos.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 font-display text-2xl">Fotos</h2>
          <ul className="grid grid-cols-3 gap-1">{p.photos.map((x) => <li key={x.id}><Thumb photo={x} /></li>)}</ul>
        </section>
      )}
      {open && <FriendHabitSheet person={p} habit={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function HabitNumbers({ habit: h, done }: { habit: Pick<FriendHabit, "freq" | "streak" | "best">; done?: number }) {
  const items: [string, number, string][] = [["Sequência", h.streak, streakUnit(h, h.streak)], ["Recorde", h.best, streakUnit(h, h.best)]];
  if (done !== undefined) items.push(["Total", done, done === 1 ? "vez" : "vezes"]);
  return (
    <dl className="mb-4 flex gap-2">
      {items.map(([k, v, unit]) => (
        <div key={k} className="min-w-0 flex-1 rounded-xl bg-bg p-3"><dt className="text-sm text-soft">{k}</dt><dd className="font-display text-3xl">{v} <span className="text-base">{unit}</span></dd></div>
      ))}
    </dl>
  );
}

/** Um hábito de um amigo: números e, se ele deixa, os dias. */
function FriendHabitSheet({ person, habit: h, onClose }: { person: PublicProfile; habit: FriendHabit; onClose: () => void }) {
  return (
    <Sheet title={h.name} onClose={onClose}>
      <p className="mb-4 text-soft">{person.nickname} · {h.kind === "avoid_discreet" ? "" : `${freqLabel(h)}, `}desde {shortDay(h.since)}</p>
      <HabitNumbers habit={h} done={h.kind === "avoid_discreet" ? undefined : h.done} />
      {h.calendar ? <Calendar person={person.id} habit={h} className="bg-bg" />
        : <p className="rounded-xl bg-bg p-4 text-soft">{person.nickname} mostra só a sequência deste hábito.</p>}
    </Sheet>
  );
}

/** Uma medalha por marca de dias seguidos. Vale o recorde, então ninguém perde a que ganhou. */
function Medals({ best }: { best: number }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 font-display text-2xl">Medalhas</h2>
      <ul className="grid grid-cols-3 text-center">
        {[7, 30, 100].map((n) => {
          const won = best >= n;
          return (
            <li key={n} className="grid justify-items-center gap-2">
              <span className={`grid size-18 place-items-center rounded-full font-display text-3xl ${won ? "bg-accent text-accent-ink outline-2 -outline-offset-6 outline-accent-ink/60" : "border-2 border-dashed border-line text-soft"}`}>{n}</span>
              <span className="text-sm text-soft">{won ? "dias seguidos" : `faltam ${n - best}`}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Thumb({ photo }: { photo: PublicProfile["photos"][number] }) {
  const { data } = usePhotoUrl(photo.photo_path);
  const [open, setOpen] = useState(false);
  const alt = `${photo.habit}, ${shortDay(photo.day)}`;
  /* eslint-disable @next/next/no-img-element -- URL assinada e temporária */
  return (
    <>
      <button type="button" aria-label={`Ampliar: ${alt}`} onClick={() => setOpen(true)} className="block aspect-square w-full overflow-hidden rounded-md bg-raised">
        {data && <img src={data} alt="" loading="lazy" className="size-full object-cover" />}
      </button>
      {open && <Sheet title={photo.habit} onClose={() => setOpen(false)}><img src={data} alt={alt} className="max-h-[68dvh] w-full rounded-xl object-contain" /><p className="mt-3 text-soft">{shortDay(photo.day)}</p></Sheet>}
    </>
  );
}

/** Metas cumpridas por semana, nas últimas 8. Tocar numa barra mostra a semana. */
function Evolution({ weeks }: { weeks: PublicProfile["weeks"] }) {
  const [at, setAt] = useState(weeks.length - 1);
  const top = Math.max(1, ...weeks.map((w) => w.done));
  const w = weeks[at];
  return (
    <section className="mb-8">
      <h2 className="font-display text-2xl">Evolução</h2>
      <p className="mb-3 text-soft" aria-live="polite"><strong className="text-ink">{plural(w.done, "meta cumprida", "metas cumpridas")}</strong> {at === weeks.length - 1 ? "nesta semana" : `na semana de ${shortDay(w.start)}`}</p>
      <div className="flex h-32 gap-0.5 border-b border-line" role="group" aria-label="Metas cumpridas por semana">
        {weeks.map((x, i) => (
          <button key={x.start} type="button" aria-pressed={i === at} aria-label={`Semana de ${shortDay(x.start)}: ${x.done}`} onClick={() => setAt(i)} onMouseEnter={() => setAt(i)}
            className="flex h-full flex-1 items-end justify-center">
            <span className={`w-6 rounded-t ${i === at ? "bg-accent" : "bg-[#8d8478]"}`} style={{ height: x.done ? `${Math.max(4, (x.done / top) * 100)}%` : 0 }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-sm text-soft"><span>{shortDay(weeks[0].start)}</span><span>esta semana</span></div>
    </section>
  );
}
