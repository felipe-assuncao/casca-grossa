"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp, useBoard } from "@/components/app-data";
import { ForfeitField, PointsSheet } from "@/components/challenge";
import { PersonLink } from "@/components/profile-view";
import { NewHabitSheet, pointsLabel } from "@/components/habit-sheets";
import { useRefreshAll } from "@/components/log-flow";
import { Avatar, Btn, ConfirmSheet, Field, HabitIcon, inputCls, Loading, LoadError, Sheet, useAction, useToast } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { addDays, freqLabel, shortDay, todayIn } from "@/lib/format";
import { must, rpc, supabase, UserError } from "@/lib/supabase";
import type { BoardHabit, Challenge, Profile } from "@/lib/types";

type Open = { what: "habit" | "points" | "leave" | "rotate" | "rename" | "newChallenge" } | { what: "editHabit"; habit: BoardHabit }
  | { what: "challenge"; challenge: Challenge } | { what: "remove"; person: Profile };

export default function GroupPage() {
  const { uid, group, groups, isAdmin, pickGroup, refresh } = useApp();
  const board = useBoard();
  const router = useRouter();
  const toast = useToast();
  const { busy, run } = useAction();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const habits = (board.data ?? []).filter((h) => !h.personal);
  const today = todayIn(group.timezone);
  const running = group.challenges.some((c) => c.ends_on >= today);

  const share = async () => {
    const url = `${location.origin}/convite?c=${group.invite_code}`;
    const text = `Entra no "${group.name}" no ${APP_NAME}`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else { await navigator.clipboard.writeText(url); toast("Link copiado."); }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast(`Passe o código ${group.invite_code} para seus amigos.`);
    }
  };

  return (
    <>
      <header className="mb-6">
        {groups.length > 1 && (
          <label className="mb-4 block"><span className="mb-1 block text-sm text-soft">Grupo aberto</span>
            <select className={inputCls} value={group.id} onChange={(e) => pickGroup(e.target.value)}>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          </label>
        )}
        <h1 className="font-display text-5xl break-words">{group.name}</h1>
        {isAdmin && <Btn look="quiet" className="!px-0" onClick={() => setOpen({ what: "rename" })}>Mudar nome</Btn>}
      </header>

      <section className="mb-8 rounded-2xl bg-card p-4">
        <p className="text-soft">Código do convite</p>
        <p className="mb-3 font-display text-4xl tracking-widest">{group.invite_code}</p>
        <Btn className="w-full" onClick={share}>Convidar amigos</Btn>
        {isAdmin && <Btn look="quiet" className="mt-1 w-full" onClick={() => setOpen({ what: "rotate" })}>Trocar código</Btn>}
      </section>

      <Block title="Desafios">
        <ul className="divide-y divide-line rounded-2xl bg-card">
          {group.challenges.map((c) => (
            <li key={c.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{c.name}</p>
                <p className="text-sm text-soft">{shortDay(c.starts_on)} a {shortDay(c.ends_on)}{c.ends_on < today ? " · encerrado" : c.starts_on > today ? " · ainda não começou" : ""}</p>
                {c.stake && <p className="text-sm text-accent-text">Prenda do último: {c.stake}</p>}
              </div>
              {isAdmin && c.ends_on >= today && <Btn look="plain" aria-label={`Editar ${c.name}`} onClick={() => setOpen({ what: "challenge", challenge: c })}>Editar</Btn>}
            </li>
          ))}
        </ul>
        {isAdmin && !running && <Btn className="mt-3 w-full" onClick={() => setOpen({ what: "newChallenge" })}>Começar novo desafio</Btn>}
      </Block>

      <Block title="Hábitos">
        {!board.data ? (board.error ? <LoadError retry={() => void board.mutate()} /> : <Loading />) : (
          <ul className="divide-y divide-line rounded-2xl bg-card">
            {habits.map((h) => (
              <li key={h.id} className="flex items-center gap-3 p-4">
                <HabitIcon icon={h.icon} />
                <div className="min-w-0 flex-1"><p className="font-bold">{h.name}</p>
                  <p className="text-sm text-soft">{pointsLabel(h)} · {freqLabel(h)}</p></div>
                {isAdmin && <Btn look="plain" aria-label={`Editar ${h.name}`} onClick={() => setOpen({ what: "editHabit", habit: h })}>Editar</Btn>}
              </li>
            ))}
            {habits.length === 0 && <li className="p-4 text-soft">Nenhum hábito ainda.</li>}
          </ul>
        )}
        {isAdmin && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Btn look="plain" onClick={() => setOpen({ what: "habit" })}>Adicionar hábito</Btn>
            <Btn look="plain" disabled={!habits.some((h) => h.kind !== "avoid_discreet")} onClick={() => setOpen({ what: "points" })}>Definir pontos</Btn>
          </div>
        )}
      </Block>

      <Block title={`Pessoas (${group.group_members.length})`}>
        <ul className="divide-y divide-line rounded-2xl bg-card">
          {group.group_members.map((m) => (
            <li key={m.user_id} className="flex min-h-16 items-center gap-3 px-4 py-2">
              <PersonLink id={m.user_id} className="flex min-w-0 flex-1 items-center gap-3"><Avatar name={m.profile.nickname} path={m.profile.avatar_path} />
                <span><strong>{m.profile.nickname}</strong>{m.user_id === uid && " (você)"}{m.role === "admin" && <span className="block text-sm text-soft">admin</span>}</span></PersonLink>
              {isAdmin && m.user_id !== uid && <Btn look="quiet" aria-label={`Remover ${m.profile.nickname}`} onClick={() => setOpen({ what: "remove", person: m.profile })}>Remover</Btn>}
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Regras">
        <ul className="mb-3 grid list-disc gap-1.5 pl-5 text-soft">
          <li>Cada hábito cumprido vale os pontos dele, uma vez por dia.</li>
          <li>Cair não tira ponto: só zera a sequência.</li>
          <li>O vídeo do fim do dia é opcional, vale 1 ponto e some depois de 7 dias.</li>
          <li>Hábito de evitar pode ser confirmado até as 12h do dia seguinte.</li>
          <li>{group.allow_gallery ? "Fotos da galeria são aceitas e aparecem marcadas." : "Só vale foto tirada na hora."}</li>
        </ul>
        {isAdmin && (
          <label className="flex min-h-14 items-center gap-3 rounded-2xl bg-card px-4">
            <span className="flex-1 font-semibold">Aceitar fotos da galeria</span>
            <input type="checkbox" className="size-6 accent-accent" disabled={busy} checked={group.allow_gallery}
              onChange={(e) => { const on = e.target.checked; void run(async () => { await must(supabase.from("groups").update({ allow_gallery: on }).eq("id", group.id)); await refresh(); }); }} />
          </label>
        )}
      </Block>

      <div className="grid gap-2">
        <Btn look="plain" onClick={() => { pickGroup(group.id); router.push("/comecar"); }}>Criar ou entrar em outro grupo</Btn>
        <Btn look="quiet" onClick={() => setOpen({ what: "leave" })}>Sair do grupo</Btn>
      </div>

      {open?.what === "habit" && <NewHabitSheet onClose={close} />}
      {open?.what === "points" && <PointsSheet habits={habits} onClose={close} />}
      {open?.what === "editHabit" && <EditHabit habit={open.habit} onClose={close} />}
      {open?.what === "rename" && <Rename onClose={close} />}
      {open?.what === "challenge" && <ChallengeSheet challenge={open.challenge} onClose={close} />}
      {open?.what === "newChallenge" && <ChallengeSheet onClose={close} />}
      {open?.what === "rotate" && (
        <ConfirmSheet title="Trocar o código?" text="O código e o link atuais param de funcionar. Quem já entrou continua no grupo." action="Trocar código" onClose={close}
          onConfirm={async () => { await rpc("rotate_invite", { p_group: group.id }); await refresh(); }} />
      )}
      {open?.what === "remove" && (
        <ConfirmSheet title={`Remover ${open.person.nickname}?`} text="A pessoa perde o acesso, e os posts e pontos dela somem do grupo. O código do convite também muda." action="Remover" onClose={close}
          onConfirm={async () => { await rpc("remove_member", { p_group: group.id, p_user: open.person.id }); await refresh(); }} />
      )}
      {open?.what === "leave" && (
        <ConfirmSheet title="Sair do grupo?" action="Sair do grupo" onClose={close}
          text={group.group_members.length === 1 ? "Você é a única pessoa aqui. O grupo e tudo que está nele serão apagados para sempre." : "Seus posts e pontos somem do grupo. Para voltar, você precisa de um convite."}
          onConfirm={async () => { await rpc("leave_group", { p_group: group.id }); await refresh(); }} />
      )}
    </>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mb-8"><h2 className="mb-2 font-display text-2xl">{title}</h2>{children}</section>;
}

function Rename({ onClose }: { onClose: () => void }) {
  const { group, refresh } = useApp();
  const { busy, run } = useAction();
  return (
    <Sheet title="Nome do grupo" onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get("name")).trim();
        void run(async () => { await must(supabase.from("groups").update({ name }).eq("id", group.id)); await refresh(); onClose(); });
      }}>
        <Field label="Nome"><input name="name" required pattern=".*\S.*" maxLength={40} defaultValue={group.name} className={inputCls} /></Field>
        <Btn type="submit" busy={busy}>Salvar</Btn>
      </form>
    </Sheet>
  );
}

function EditHabit({ habit, onClose }: { habit: BoardHabit; onClose: () => void }) {
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const [ending, setEnding] = useState(false);
  const save = async (p: Record<string, unknown>) => { await must(supabase.from("habits").update(p).eq("id", habit.id)); await refresh(); };
  if (ending) {
    return <ConfirmSheet title="Encerrar hábito?" action="Encerrar para todos" onClose={onClose} onConfirm={() => save({ archived_at: new Date().toISOString() })}
      text={`"${habit.name}" sai da lista de todo mundo. Os pontos já feitos continuam valendo. Não dá para reabrir pelo app.`} />;
  }
  return (
    <Sheet title="Editar hábito" onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void run(async () => {
          await save({ name: String(f.get("name")).trim(), icon: String(f.get("icon")).trim() || "⭐", ...(f.has("points") && { points: Number(f.get("points")) }) });
          onClose();
        });
      }}>
        <div className="grid grid-cols-[76px_1fr] gap-3">
          <Field label="Ícone"><input name="icon" maxLength={8} defaultValue={habit.icon} className={`${inputCls} text-center !text-2xl`} /></Field>
          <Field label="Nome"><input name="name" required pattern=".*\S.*" maxLength={40} defaultValue={habit.name} className={inputCls} /></Field>
        </div>
        {habit.kind !== "avoid_discreet" && (
          <Field label="Pontos por dia cumprido" hint="Vale só para os próximos registros."><input name="points" type="number" inputMode="numeric" min={1} max={10} required defaultValue={habit.points} className={inputCls} /></Field>
        )}
        <p className="text-sm text-soft">Para mudar o tipo ou a frequência, encerre este hábito e crie outro.</p>
        <Btn type="submit" busy={busy}>Salvar</Btn>
        <Btn look="quiet" onClick={() => setEnding(true)}>Encerrar hábito</Btn>
      </form>
    </Sheet>
  );
}

function ChallengeSheet({ challenge: c, onClose }: { challenge?: Challenge; onClose: () => void }) {
  const { group, refresh } = useApp();
  const { busy, run } = useAction();
  const [ending, setEnding] = useState(false);
  const today = todayIn(group.timezone);
  if (c && ending) {
    return <ConfirmSheet title="Encerrar hoje?" action="Encerrar desafio" onClose={onClose} text="Hoje passa a ser o último dia, e o ranking do desafio fecha à meia-noite."
      onConfirm={async () => { await must(supabase.from("challenges").update({ ends_on: today }).eq("id", c.id)); await refresh(); }} />;
  }
  return (
    <Sheet title={c ? "Editar desafio" : "Novo desafio"} onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const row = { name: String(f.get("name")).trim(), starts_on: String(f.get("starts")), ends_on: String(f.get("ends")), stake: String(f.get("stake")).trim() || null };
        void run(async () => {
          if (row.ends_on < row.starts_on) throw new UserError("O fim precisa ser depois do começo.");
          await must(c ? supabase.from("challenges").update(row).eq("id", c.id) : supabase.from("challenges").insert({ ...row, group_id: group.id }));
          await refresh();
          onClose();
        });
      }}>
        <Field label="Nome"><input name="name" required pattern=".*\S.*" maxLength={60} defaultValue={c?.name} className={inputCls} /></Field>
        <Field label="Começa em"><input name="starts" type="date" required defaultValue={c?.starts_on ?? today} className={inputCls} /></Field>
        <Field label="Termina em"><input name="ends" type="date" required min={today} defaultValue={c?.ends_on ?? addDays(today, 29)} className={inputCls} /></Field>
        <ForfeitField initial={c?.stake ?? ""} />
        <Btn type="submit" busy={busy}>{c ? "Salvar" : "Começar desafio"}</Btn>
        {c && c.starts_on <= today && c.ends_on > today && <Btn look="quiet" onClick={() => setEnding(true)}>Encerrar hoje</Btn>}
      </form>
    </Sheet>
  );
}
