"use client";

import { useState } from "react";
import Link from "next/link";
import { useApp, useBoard, useProfile } from "@/components/app-data";
import { useDayVideos, VideoRecorder } from "@/components/day-video";
import { HabitSheet, JoinDiscreetSheet, NewHabitSheet, TargetTimeForm } from "@/components/habit-sheets";
import { FellSheet, PhotoFlow, useRefreshAll } from "@/components/log-flow";
import { Btn, buzz, DoneMark, HabitIcon, Icon, Loading, LoadError, Notice, Sheet, useAction, useToast } from "@/components/ui";
import { addDays, freqLabel, hhmm, plural, streakUnit, todayIn } from "@/lib/format";
import { stageOf } from "@/lib/journey";
import { rpc } from "@/lib/supabase";
import type { BoardHabit } from "@/lib/types";

type Open =
  | { what: "new" | "video" }
  | { what: "photo"; habit: BoardHabit; status: "done" | "slip"; day?: string }
  | { what: "fell" | "detail" | "join" | "time"; habit: BoardHabit };

export default function Today() {
  const { uid, group } = useApp();
  const videos = useDayVideos();
  const { data, error, mutate } = useBoard();
  const profile = useProfile(uid);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  if (!data) return error ? <LoadError retry={() => void mutate()} /> : <Loading />;

  const mine = data.filter((h) => h.participating && h.due_today);
  const rest = data.filter((h) => !h.participating || !h.due_today);
  const yesterday = data.filter((h) => h.yesterday_pending);
  // contador discreto corre sozinho, e "X por semana" só entra na conta no dia em que foi feito
  const left = mine.filter((h) => h.kind !== "avoid_discreet" && h.freq !== "weekly" && !h.entry && h.window_state !== "late").length;
  // o convite para o vídeo só aparece no fim do dia, para a tela continuar curta
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: group.timezone }).format(new Date()));
  const evening = videos.data && (hour >= 18 || (mine.length > 0 && left === 0));
  const filmed = videos.data?.some((v) => v.user_id === uid && v.day === todayIn(group.timezone));
  const stage = profile.data && stageOf(profile.data.days);
  // a janela aberta acompanha os dados novos (ex.: privacidade recém-trocada)
  const live = open && "habit" in open ? data.find((h) => h.id === open.habit.id) ?? open.habit : null;

  return (
    <>
      <header className="mb-5">
        <Link href="/grupo" className="-mt-2 inline-flex min-h-11 max-w-full items-center gap-1 font-semibold text-soft">
          <span className="truncate">{group.name}</span><Icon name="chevron" size={18} />
        </Link>
        <h1 className="font-display text-5xl">{mine.length === 0 ? "Hoje" : left === 0 ? "Dia vencido" : left === 1 ? "Falta 1" : `Faltam ${left}`}</h1>
        {stage && (
          <Link href="/perfil" className="inline-flex min-h-11 items-center gap-2 text-soft">
            <span className="font-semibold text-accent-text">{stage.name}</span>{plural(profile.data!.days, "dia", "dias")} de jornada
          </Link>
        )}
      </header>

      {data.length === 0 && <div className="mb-4"><Notice title="Sua lista está vazia"><p>Adicione o primeiro hábito e comece hoje.</p></Notice></div>}

      <ul className="mb-4 divide-y divide-line">
        {yesterday.map((h) => <Row key={`ontem-${h.id}`} habit={h} day={addDays(h.today, -1)} setOpen={setOpen} />)}
        {mine.map((h) => <Row key={h.id} habit={h} setOpen={setOpen} />)}
        {evening && (
          <li className="flex min-h-18 items-center gap-3 py-2.5">
            <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised"><Icon name="video" /></span>
            <span className="min-w-0 flex-1"><span className="block text-lg leading-tight font-bold">Vídeo do dia</span><span className="block text-sm text-soft">{filmed ? "No feed por 7 dias" : "Opcional, até 30 s, +1 ponto"}</span></span>
            {filmed ? <DoneMark /> : <Btn look="plain" onClick={() => setOpen({ what: "video" })}>Gravar</Btn>}
          </li>
        )}
      </ul>

      <Btn look="plain" className="flex w-full items-center justify-center gap-2" onClick={() => setOpen({ what: "new" })}><Icon name="plus" size={20} />Adicionar hábito</Btn>

      {rest.length > 0 && (
        <details className="mt-5">
          <summary className="flex min-h-11 items-center gap-1 font-semibold text-soft">
            <span className="turn transition-transform"><Icon name="chevron" size={18} /></span>Fora de hoje ({rest.length})
          </summary>
          <ul className="divide-y divide-line">
            {rest.map((h) => <RestRow key={h.id} habit={h} setOpen={setOpen} />)}
          </ul>
        </details>
      )}

      {open?.what === "video" && <VideoRecorder onClose={close} />}
      {open?.what === "new" && <NewHabitSheet onClose={close} />}
      {live && open?.what === "photo" && <PhotoFlow options={[live]} status={open.status} day={open.day} onClose={close} />}
      {live && open?.what === "fell" && <FellSheet habit={live} onClose={close} />}
      {live && open?.what === "detail" && <HabitSheet habit={live} onClose={close} onPhoto={(status) => setOpen({ what: "photo", habit: live, status })} />}
      {live && open?.what === "join" && <JoinDiscreetSheet habit={live} onClose={close} />}
      {live && open?.what === "time" && <Sheet title={live.name} onClose={close}><TargetTimeForm habit={live} onDone={close} /></Sheet>}
    </>
  );
}

function RestRow({ habit: h, setOpen }: { habit: BoardHabit; setOpen: (o: Open) => void }) {
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  return (
    <li className="flex min-h-16 items-center gap-3 py-2">
      <HabitIcon icon={h.icon} />
      <span className="min-w-0 flex-1"><span className="block font-semibold">{h.name}</span><span className="block text-sm text-soft">{h.participating ? `Folga hoje · ${freqLabel(h)}` : "Você não participa"}</span></span>
      {h.participating ? <Btn look="plain" aria-label={`Ver ${h.name}`} onClick={() => setOpen({ what: "detail", habit: h })}>Ver</Btn>
        : <Btn look="plain" busy={busy} aria-label={`Participar: ${h.name}`} onClick={() => h.kind === "avoid_discreet" ? setOpen({ what: "join", habit: h })
            : run(async () => { await rpc("join_habit", { p_habit: h.id }); await refresh(); })}>Participar</Btn>}
    </li>
  );
}

function subtitle(h: BoardHabit, yesterday: boolean) {
  if (yesterday) return "Resistiu ontem? Responda até 12h";
  if (h.kind === "avoid_discreet") return `${h.streak === 1 ? "dia" : "dias"} sem cair · recorde ${h.best}`;
  if (h.window_state === "late" && !h.entry) return `Passou das ${hhmm(h.target_time!)}. Amanhã tem outra`;
  if (h.window_state === "early" && !h.entry) return `Abre 3 horas antes das ${hhmm(h.target_time!)}`;
  if (h.kind === "avoid_photo" && !h.entry) return "Resistiu hoje?";
  const parts: string[] = [];
  if (h.freq === "weekly") parts.push(`${h.week_done} de ${h.per_week} na semana`);
  else if (h.has_time_target && h.target_time && !h.entry) parts.push(`até ${hhmm(h.target_time)}`);
  if (h.streak > 0 && h.freq !== "weekly") parts.push(`${h.streak} ${streakUnit(h, h.streak)} seguido${h.streak === 1 ? "" : "s"}`);
  return parts.join(" · ") || "Comece hoje";
}

function Row({ habit: h, day, setOpen }: { habit: BoardHabit; day?: string; setOpen: (o: Open) => void }) {
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const entry = day ? null : h.entry;
  const discreet = h.kind === "avoid_discreet";
  const toast = useToast();
  const check = () => run(async () => {
    buzz();
    const id = await rpc<string>("log_entry", { p_habit: h.id, p_status: "done", p_day: day ?? null, p_minutes: h.min_minutes });
    await refresh();
    toast(`${h.name}: feito.`, { label: "Desfazer", run: () => void run(async () => { await rpc("delete_entry", { p_entry: id }); await refresh(); }) });
  });
  const fell = <Btn look="plain" aria-label={`Caí: ${h.name}`} onClick={() => discreet ? setOpen({ what: "fell", habit: h }) : setOpen({ what: "photo", habit: h, status: "slip", day })}>Caí</Btn>;

  let action: React.ReactNode = null;
  if (discreet) action = fell;
  else if (entry) action = entry.status === "done" ? <DoneMark /> : <span className="font-semibold text-slip">Caiu</span>;
  else if (h.has_time_target && !h.target_time) action = <Btn look="plain" onClick={() => setOpen({ what: "time", habit: h })}>Definir hora</Btn>;
  else if (h.kind === "do_photo") {
    if (!h.has_time_target || h.window_state === "open") action = (
      <button type="button" aria-label={`Tirar foto: ${h.name}`} onClick={() => setOpen({ what: "photo", habit: h, status: "done" })}
        className="grid size-12 place-items-center rounded-xl bg-accent text-accent-ink transition active:scale-95"><Icon name="camera" /></button>
    );
  } else action = (
    <>
      {h.kind === "avoid_photo" && fell}
      <button type="button" disabled={busy} aria-label={`${h.kind === "avoid_photo" ? "Resisti" : "Marcar"}: ${h.name}`} onClick={check}
        className="grid size-12 place-items-center rounded-full border-2 border-soft text-soft transition active:scale-95 disabled:opacity-40"><Icon name="today" /></button>
    </>
  );

  return (
    <li className="flex min-h-18 items-center gap-3 py-2.5">
      <button type="button" onClick={() => setOpen({ what: "detail", habit: h })} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
        {discreet ? <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised font-display text-2xl">{h.streak}</span> : <HabitIcon icon={h.icon} />}
        <span className="min-w-0"><span className="block text-lg leading-tight font-bold">{h.name}</span><span className="block text-sm text-soft">{subtitle(h, !!day)}</span></span>
      </button>
      <div className="flex shrink-0 items-center gap-2">{action}</div>
    </li>
  );
}
