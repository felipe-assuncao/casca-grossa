"use client";

import { useState } from "react";
import { must, rpc, supabase, UserError } from "@/lib/supabase";
import { BLANK, TEMPLATES, toRow, type HabitDraft } from "@/lib/templates";
import type { BoardHabit, Freq, Kind, Visibility } from "@/lib/types";
import { freqLabel, hhmm, KIND_HELP, KIND_LABEL, plural, streakUnit, VISIBILITY_HELP, VISIBILITY_LABEL, WEEKDAYS } from "@/lib/format";
import { useApp } from "./app-data";
import { useRefreshAll } from "./log-flow";
import { Btn, ConfirmSheet, Field, HabitIcon, Icon, inputCls, Segmented, Sheet, Stepper, useAction, useToast } from "./ui";

export function NewHabitSheet({ onClose }: { onClose: () => void }) {
  const { uid, group, isAdmin } = useApp();
  const [owner, setOwner] = useState<"grupo" | "meu">(isAdmin ? "grupo" : "meu");
  const [d, setD] = useState<HabitDraft | null>(null);
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const personal = owner === "meu";

  const who = (
    <div className="mb-4">
      {isAdmin && <Segmented label="De quem é o hábito" value={owner} onChange={setOwner} options={[["grupo", "Do grupo"], ["meu", "Só meu"]]} />}
      <p className="mt-2 text-sm text-soft">{personal ? "Aparece no seu perfil e não dá pontos. Hábitos que valem ponto são criados pelo admin do grupo." : "Todo mundo do grupo recebe, e vale ponto."}</p>
    </div>
  );

  if (!d) {
    return (
      <Sheet title="Adicionar hábito" onClose={onClose}>
        {who}
        <ul className="divide-y divide-line">
          {[{ ...BLANK, name: "Criar o meu" }, ...TEMPLATES].map((t, i) => (
            <li key={t.name}>
              <button type="button" onClick={() => setD(i === 0 ? BLANK : t)} className="flex min-h-15 w-full items-center gap-3 text-left font-semibold">
                {i === 0 ? <span className="grid size-11 place-items-center rounded-xl bg-accent text-accent-ink"><Icon name="plus" /></span> : <HabitIcon icon={t.icon} />}{t.name}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }

  const set = (p: Partial<HabitDraft>) => setD({ ...d, ...p });
  const doing = d.kind === "do_photo" || d.kind === "do_check";
  const freq = !doing && d.freq === "weekly" ? "daily" : d.freq;
  const freqs: [Freq, string][] = [["daily", "Todo dia"], ["weekdays", "Dias certos"]];
  if (doing) freqs.push(["weekly", "Por semana"]);

  return (
    <Sheet title="Adicionar hábito" onClose={onClose}>
      <form className="grid gap-5" onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (!d.name.trim()) throw new UserError("Dê um nome ao hábito.");
          if (freq === "weekdays" && d.kind !== "avoid_discreet" && !d.weekdays.length) throw new UserError("Escolha pelo menos um dia da semana.");
          const by = personal ? { owner_id: uid, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : { group_id: group.id };
          await must(supabase.from("habits").insert(toRow({ ...d, freq }, by)));
          await refresh();
          onClose();
        });
      }}>
        <div className="grid grid-cols-[72px_1fr] gap-3">
          <Field label="Ícone"><input value={d.icon} maxLength={8} onChange={(e) => set({ icon: e.target.value })} className={`${inputCls} text-center !text-2xl`} /></Field>
          <Field label="Nome"><input value={d.name} required maxLength={40} placeholder="Ex.: Beber 2 L de água" onChange={(e) => set({ name: e.target.value })} className={inputCls} /></Field>
        </div>
        <Field label="Como funciona" hint={KIND_HELP[d.kind]}>
          <select value={d.kind} onChange={(e) => set({ kind: e.target.value as Kind, points: Math.max(1, d.points) })} className={inputCls}>
            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </Field>
        {!personal && d.kind !== "avoid_discreet" && (
          <div className="flex items-center justify-between gap-3"><span className="font-semibold">Quantos pontos vale</span>
            <Stepper label="pontos" value={d.points} min={1} max={10} onChange={(points) => set({ points })} /></div>
        )}
        {d.kind !== "avoid_discreet" && (
          <details>
            <summary className="flex min-h-11 items-center gap-1 font-semibold text-soft"><span className="turn transition-transform"><Icon name="chevron" size={18} /></span>
              Frequência e outras opções <span className="font-normal">({freqLabel({ ...d, freq })})</span></summary>
            <div className="grid gap-5 pt-3">
              <div>
                <div className="rounded-xl bg-bg"><Segmented label="Frequência" value={freq} onChange={(f) => set({ freq: f })} options={freqs} /></div>
                {freq === "weekdays" && (
                  <div className="mt-3 flex gap-1" role="group" aria-label="Dias da semana">
                    {[1, 2, 3, 4, 5, 6, 0].map((n) => {
                      const on = d.weekdays.includes(n);
                      return (
                        <button key={n} type="button" aria-pressed={on} onClick={() => set({ weekdays: on ? d.weekdays.filter((x) => x !== n) : [...d.weekdays, n] })}
                          className={`min-h-11 flex-1 rounded-lg text-sm font-bold ${on ? "bg-ink text-bg" : "bg-raised text-soft"}`}>{WEEKDAYS[n]}</button>
                      );
                    })}
                  </div>
                )}
                {freq === "weekly" && (
                  <div className="mt-3 flex items-center justify-between gap-3"><span className="font-semibold">Vezes por semana</span>
                    <Stepper label="vezes por semana" value={d.per_week} min={1} max={7} onChange={(per_week) => set({ per_week })} /></div>
                )}
              </div>
              {doing && (
                <Field label="Tempo mínimo, em minutos" hint="Ex.: 60 para ler 1 hora. Pode deixar vazio.">
                  <input type="number" inputMode="numeric" min={5} max={600} value={d.min_minutes ?? ""} onChange={(e) => set({ min_minutes: e.target.value ? Number(e.target.value) : null })} className={inputCls} />
                </Field>
              )}
              {d.kind === "do_photo" && (
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-6 shrink-0 accent-accent" checked={d.has_time_target} onChange={(e) => set({ has_time_target: e.target.checked })} />
                  <span><span className="block font-semibold">Tem hora limite de manhã</span><span className="block text-sm text-soft">Cada pessoa define a sua, como em acordar cedo.</span></span>
                </label>
              )}
            </div>
          </details>
        )}
        <Btn type="submit" busy={busy} className="min-h-13 text-lg">Adicionar</Btn>
        <Btn look="quiet" onClick={() => setD(null)}>Voltar</Btn>
      </form>
    </Sheet>
  );
}

export function TargetTimeForm({ habit, onDone }: { habit: BoardHabit; onDone: () => void }) {
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const current = habit.next_target_time ?? habit.target_time;
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      const time = String(new FormData(e.currentTarget).get("time"));
      void run(async () => { await rpc("set_target_time", { p_habit: habit.id, p_time: time }); await refresh(); onDone(); });
    }}>
      <Field label="Seu horário limite" hint={habit.target_time
        ? `Hoje vale ${hhmm(habit.target_time)}. Mudanças só valem a partir de amanhã.`
        : "A foto precisa ser tirada até esse horário, e vale a partir de 3 horas antes."}>
        <input name="time" type="time" min="03:30" max="11:00" required defaultValue={current ? hhmm(current) : "06:00"} className={inputCls} />
      </Field>
      <Btn type="submit" busy={busy} look={habit.target_time ? "plain" : "accent"}>Salvar horário</Btn>
    </form>
  );
}

/** Entrar num hábito discreto, deixando claro antes o que o grupo verá. */
export function JoinDiscreetSheet({ habit, onClose }: { habit: BoardHabit; onClose: () => void }) {
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  return (
    <Sheet title={habit.name} onClose={onClose}>
      <p className="mb-3">Se você participar, o grupo vai ver:</p>
      <ul className="mb-5 grid list-disc gap-1.5 pl-5">
        <li>há quantos dias você está sem cair e seu recorde;</li>
        <li>quantas vezes você caiu no mês;</li>
        <li>o texto que você escrever quando cair. Ele é obrigatório.</li>
      </ul>
      <p className="mb-5 text-soft">Nunca tem foto. Você pode sair quando quiser, e aí seus textos e números somem para o grupo. Para privacidade total, adicione como um hábito só seu: ele começa escondido.</p>
      <div className="grid gap-2">
        <Btn busy={busy} onClick={() => run(async () => { await rpc("join_habit", { p_habit: habit.id }); await refresh(); onClose(); })}>Participar</Btn>
        <Btn look="plain" onClick={onClose}>Agora não</Btn>
      </div>
    </Sheet>
  );
}

export function HabitSheet({ habit, onClose, onPhoto }: { habit: BoardHabit; onClose: () => void; onPhoto?: (status: "done" | "slip") => void }) {
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const discreet = habit.kind === "avoid_discreet";

  if (confirm) {
    return habit.personal ? (
      <ConfirmSheet title="Encerrar hábito?" text={`"${habit.name}" sai da sua lista. Não dá para reabrir pelo app.`} action="Encerrar" onClose={onClose}
        onConfirm={async () => { await must(supabase.from("habits").update({ archived_at: new Date().toISOString() }).eq("id", habit.id)); await refresh(); }} />
    ) : (
      <ConfirmSheet title="Parar de participar?" action="Parar de participar" onClose={onClose}
        text={discreet ? "Seus textos e números somem para o grupo. Se voltar, o contador começa do zero, mas o recorde fica guardado."
          : "O hábito sai da sua lista de hoje. Os pontos que você já fez continuam valendo."}
        onConfirm={async () => { await rpc("leave_habit", { p_habit: habit.id }); await refresh(); }} />
    );
  }
  return (
    <Sheet title={habit.name} onClose={onClose}>
      <p className="mb-5 text-soft">{KIND_HELP[habit.kind]} {!discreet && `Vale ${freqLabel(habit)}.`}</p>
      <dl className="mb-6 grid grid-cols-2 gap-2">
        {[["Sequência", habit.streak], ["Recorde", habit.best]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-bg p-3">
            <dt className="text-sm text-soft">{k}</dt>
            <dd className="font-display text-3xl">{v} <span className="text-base">{streakUnit(habit, Number(v))}</span></dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-6">
        {onPhoto && habit.kind === "do_check" && habit.due_today && !habit.entry && <Btn onClick={() => onPhoto("done")}>Marcar com foto</Btn>}
        {onPhoto && habit.kind === "avoid_photo" && habit.entry?.status === "done" && <Btn look="plain" onClick={() => onPhoto("slip")}>Acabei caindo depois</Btn>}
        {habit.has_time_target && <TargetTimeForm habit={habit} onDone={onClose} />}
        {(habit.personal || !discreet) && (
          <fieldset disabled={busy}>
            <legend className="mb-2 font-semibold">Quem vê o que você registra</legend>
            <div className="divide-y divide-line rounded-xl bg-bg">
              {(Object.keys(VISIBILITY_LABEL) as Visibility[]).filter((v) => !discreet || v !== "group").map((v) => (
                <label key={v} className="flex min-h-14 items-center gap-3 px-3 py-2">
                  <input type="radio" name="visibility" className="size-5 shrink-0 accent-accent" checked={habit.visibility === v}
                    onChange={() => run(async () => { await rpc("set_visibility", { p_habit: habit.id, p_visibility: v }); await refresh(); toast("Privacidade atualizada."); })} />
                  <span><span className="block font-semibold">{VISIBILITY_LABEL[v]}</span><span className="block text-sm text-soft">{VISIBILITY_HELP[v]}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Btn look="quiet" onClick={() => setConfirm(true)}>{habit.personal ? "Encerrar hábito" : "Parar de participar"}</Btn>
      </div>
    </Sheet>
  );
}

export const pointsLabel = (h: Pick<BoardHabit, "kind" | "points">) => (h.kind === "avoid_discreet" ? "sem pontos" : plural(h.points, "ponto", "pontos"));
