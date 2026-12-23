"use client";

import { useState } from "react";
import useSWR from "swr";
import { useApp } from "@/components/app-data";
import { VideoStrip } from "@/components/day-video";
import { WeekRecapCard } from "@/components/week-recap";
import { useRefreshAll } from "@/components/log-flow";
import { PersonLink } from "@/components/profile-view";
import { Avatar, Btn, buzz, ConfirmSheet, DoneMark, Icon, Loading, LoadError, Notice, inputCls, useAction, usePhotoUrl } from "@/components/ui";
import { ago, plural } from "@/lib/format";
import { removePhoto } from "@/lib/photo";
import { must, rpc, supabase } from "@/lib/supabase";
import type { FeedEntry } from "@/lib/types";

const PAGE = 20;
const EMOJIS = ["💪", "🔥", "👏", "😂", "❤️"];
const COLS = `id,user_id,day,status,kind,body,photo_path,photo_source,minutes,streak_days,created_at,
  habit:habits!entries_habit_id_fkey(name,icon),
  author:profiles!entries_user_id_fkey(nickname,avatar_path),
  comments(id,user_id,body,created_at,author:profiles!comments_user_id_fkey(nickname)),
  reactions(user_id,emoji)`;

export default function Feed() {
  const { uid, group } = useApp();
  const [limit, setLimit] = useState(PAGE);
  const { data, error, mutate } = useSWR(["feed", uid, group.id, limit], () =>
    must<FeedEntry[]>(supabase.from("entries").select(COLS)
      .eq("group_id", group.id).eq("visibility", "group").is("removed_at", null)
      .order("created_at", { ascending: false })
      .order("created_at", { referencedTable: "comments" })
      .limit(limit).overrideTypes<FeedEntry[], { merge: false }>()),
    { refreshInterval: 30_000, keepPreviousData: true });

  return (
    <>
      <h1 className="mb-5 font-display text-5xl break-words">{group.name}</h1>
      <VideoStrip />
      <WeekRecapCard />
      {!data ? (error ? <LoadError retry={() => void mutate()} /> : <Loading rows={3} />) : data.length === 0 ? (
        <Notice title="O feed está vazio"><p>O primeiro registro do grupo aparece aqui.</p></Notice>
      ) : (
        <div className="grid gap-4">
          {data.map((e) => <Post key={e.id} entry={e} reload={() => mutate()} />)}
          {data.length === limit && <Btn look="plain" onClick={() => setLimit(limit + PAGE)}>Ver mais</Btn>}
        </div>
      )}
    </>
  );
}

function headline(e: FeedEntry) {
  if (e.status === "done") return e.kind === "avoid_photo" ? "resistiu" : e.minutes ? `cumpriu, ${e.minutes} min` : "cumpriu";
  return e.streak_days ? `caiu depois de ${plural(e.streak_days, "dia", "dias")}` : "caiu";
}

function Post({ entry: e, reload }: { entry: FeedEntry; reload: () => Promise<unknown> }) {
  const { uid } = useApp();
  const [picking, setPicking] = useState(false);
  const [talking, setTalking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const photo = usePhotoUrl(e.photo_path);
  const own = e.user_id === uid;
  const discreet = e.kind === "avoid_discreet";

  const react = (emoji: string, on: boolean) => run(async () => {
    buzz();
    setPicking(false);
    const q = supabase.from("reactions");
    await must(on ? q.delete().match({ entry_id: e.id, user_id: uid, emoji }) : q.insert({ entry_id: e.id, emoji }));
    await reload();
  });

  return (
    <article className="overflow-hidden rounded-2xl bg-card">
      <header className="flex items-center gap-3 p-4">
        <PersonLink id={e.user_id} label={`Perfil de ${e.author.nickname}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={e.author.nickname} path={e.author.avatar_path} size={44} />
          <span className="min-w-0">
            <span className="block leading-tight"><strong>{e.author.nickname}</strong> {headline(e)}</span>
            <span className="block text-sm text-soft">{e.habit.name} · {ago(e.created_at)}{e.photo_source === "gallery" && " · da galeria"}</span>
          </span>
        </PersonLink>
        {e.status === "done" && <DoneMark size={26} />}
        {own && <button type="button" aria-label="Apagar registro" onClick={() => setDeleting(true)} className="-mr-2 grid size-11 place-items-center text-soft"><Icon name="more" /></button>}
      </header>
      {e.photo_path && (
        <div className={`grid place-items-center bg-bg ${photo.data ? "" : "aspect-square"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada e temporária */}
          {photo.data ? <img src={photo.data} alt={`Foto de ${e.author.nickname}: ${e.habit.name}`} decoding="async" className="max-h-[78dvh] min-h-48 w-full object-contain" />
            : <span className="text-soft">{photo.error ? "A foto não carregou" : "Carregando foto…"}</span>}
        </div>
      )}
      {e.body && <p className={`px-4 break-words whitespace-pre-wrap ${e.photo_path ? "pt-3" : ""} ${discreet ? "text-lg leading-snug" : ""}`}>{e.body}</p>}

      <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3 pb-2">
        {EMOJIS.filter((x) => !(discreet && x === "😂") && (picking || x === EMOJIS[0] || e.reactions.some((r) => r.emoji === x))).map((x) => {
          const who = e.reactions.filter((r) => r.emoji === x);
          const on = who.some((r) => r.user_id === uid);
          return (
            <button key={x} type="button" disabled={busy} aria-pressed={on} aria-label={`Reagir com ${x}, ${who.length}`} onClick={() => react(x, on)}
              className={`flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2.5 bg-raised font-bold ${on ? "outline-2 -outline-offset-2 outline-accent-text" : ""}`}>
              {x}{who.length > 0 && <span>{who.length}</span>}
            </button>
          );
        })}
        {!picking && <button type="button" aria-label="Outras reações" onClick={() => setPicking(true)} className="grid size-11 place-items-center rounded-full text-soft"><Icon name="smile" /></button>}
        {!talking && <button type="button" onClick={() => setTalking(true)} className="ml-auto min-h-11 px-1 font-semibold text-soft">{discreet ? "Mandar uma força" : "Comentar"}</button>}
      </div>

      <div className={`px-4 ${talking || e.comments.length ? "pb-4" : "pb-1"}`}>
        {e.comments.length > 0 && (
          <ul className="mb-2 grid gap-1.5">
            {e.comments.map((c) => (
              <li key={c.id} className="flex items-start gap-2 break-words">
                <span className="min-w-0 flex-1"><PersonLink id={c.user_id} className="font-bold">{c.author.nickname}</PersonLink> {c.body}</span>
                {c.user_id === uid && (
                  <button type="button" disabled={busy} className="-my-1.5 min-h-9 px-1 text-sm text-soft underline"
                    onClick={() => run(async () => { await must(supabase.from("comments").delete().eq("id", c.id)); await reload(); })}>apagar</button>
                )}
              </li>
            ))}
          </ul>
        )}
        {talking && (
          <form className="flex gap-2" onSubmit={(ev) => {
            ev.preventDefault();
            const form = ev.currentTarget;
            const body = String(new FormData(form).get("body")).trim();
            if (body) void run(async () => { await must(supabase.from("comments").insert({ entry_id: e.id, body })); form.reset(); await reload(); });
          }}>
            <input name="body" autoFocus maxLength={500} aria-label="Seu comentário" placeholder={discreet ? "Manda uma força" : "Comentar"} className={inputCls} />
            <Btn type="submit" disabled={busy}>Enviar</Btn>
          </form>
        )}
      </div>

      {deleting && (
        <ConfirmSheet title="Apagar registro?" action="Apagar" onClose={() => setDeleting(false)}
          text={e.status === "done" ? "Você perde o ponto deste dia. Não dá para desfazer."
            : "O texto, a foto e os comentários somem, mas a queda continua contando e a sequência não volta. Não dá para desfazer."}
          onConfirm={async () => { await removePhoto(await rpc<string | null>("delete_entry", { p_entry: e.id })); await refresh(); }} />
      )}
    </article>
  );
}
