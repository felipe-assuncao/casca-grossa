"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { addDays, shortDay, todayIn } from "@/lib/format";
import { removePhoto, uploadVideo } from "@/lib/photo";
import { must, rpc, supabase } from "@/lib/supabase";
import type { DayVideo } from "@/lib/types";
import { useApp } from "./app-data";
import { useRefreshAll } from "./log-flow";
import { Avatar, Btn, Icon, useAction, useToast } from "./ui";

const LIMIT = 30; // segundos

/** Vídeos dos últimos 7 dias, do mais novo para o mais antigo. */
export function useDayVideos() {
  const { uid, group } = useApp();
  return useSWR(["videos", uid, group.id], () =>
    must<DayVideo[]>(supabase.from("day_videos").select("id,user_id,day,path,created_at,author:profiles(nickname,avatar_path)")
      .eq("group_id", group.id).not("path", "is", null).order("created_at", { ascending: false }).limit(60)
      .overrideTypes<DayVideo[], { merge: false }>()), { refreshInterval: 60_000 });
}

function useFullDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return ref;
}

/** Fileira de vídeos no topo do feed. */
export function VideoStrip() {
  const { group } = useApp();
  const { data } = useDayVideos();
  const [at, setAt] = useState<number | null>(null);
  const today = todayIn(group.timezone);
  if (!data?.length) return null;
  const when = (d: string) => (d === today ? "hoje" : d === addDays(today, -1) ? "ontem" : shortDay(d));
  return (
    <section aria-label="Vídeos do dia" className="-mx-4 mb-5">
      <ul className="no-bar flex gap-3 overflow-x-auto px-4">
        {data.map((v, i) => (
          <li key={v.id}>
            <button type="button" aria-label={`Ver vídeo de ${v.author.nickname}, ${when(v.day)}`} onClick={() => setAt(i)} className="grid w-18 justify-items-center gap-1 text-center">
              <span className={`rounded-full border-3 p-0.5 ${v.day === today ? "border-accent" : "border-line"}`}><Avatar name={v.author.nickname} path={v.author.avatar_path} size={56} /></span>
              <span className="w-full truncate text-sm leading-tight font-semibold">{v.author.nickname}<span className="block font-normal text-soft">{when(v.day)}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {at !== null && data[at] && <Player key={data[at].id} video={data[at]} when={when(data[at].day)} onNext={() => setAt(at + 1 < data.length ? at + 1 : null)} onClose={() => setAt(null)} />}
    </section>
  );
}

function Player({ video: v, when, onNext, onClose }: { video: DayVideo; when: string; onNext: () => void; onClose: () => void }) {
  const { uid } = useApp();
  const ref = useFullDialog();
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const [sure, setSure] = useState(false);
  const { data: url, error } = useSWR(["video", v.path], async () => (await must(supabase.storage.from("videos").createSignedUrl(v.path, 3600))).signedUrl,
    { revalidateOnFocus: false, revalidateIfStale: false });
  return (
    <dialog ref={ref} className="full" aria-label={`Vídeo de ${v.author.nickname}`} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[calc(12px+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 p-3 pl-5">
          <p className="min-w-0 flex-1 truncate text-lg"><strong>{v.author.nickname}</strong> <span className="opacity-70">{when}</span></p>
          <button type="button" onClick={onClose} aria-label="Fechar vídeo" className="grid size-11 shrink-0 place-items-center"><Icon name="close" /></button>
        </div>
        <div className="grid min-h-0 flex-1 place-items-center">
          {url ? <video src={url} autoPlay playsInline controls onEnded={onNext} className="size-full object-contain" /> : <p>{error ? "O vídeo não carregou." : "Abrindo o vídeo…"}</p>}
        </div>
        {v.user_id === uid && (
          <button type="button" disabled={busy} className="mx-auto mt-2 min-h-11 px-4 font-semibold underline underline-offset-4" onClick={() => {
            if (!sure) return setSure(true);
            void run(async () => { await removePhoto(await rpc<string | null>("delete_video", { p_video: v.id }), "videos"); await refresh(); onClose(); });
          }}>{sure ? "Toque de novo para apagar e perder o ponto" : "Apagar meu vídeo"}</button>
        )}
      </div>
    </dialog>
  );
}

const pickType = () => ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));

/** Grava até 30 segundos, mostra a prévia e publica para o grupo. */
export function VideoRecorder({ onClose }: { onClose: () => void }) {
  const { uid, group } = useApp();
  const dialog = useFullDialog();
  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [state, setState] = useState<"opening" | "ready" | "recording" | "blocked">("opening");
  const [left, setLeft] = useState(LIMIT);
  const [take, setTake] = useState<{ blob: Blob; url: string } | null>(null);
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const toast = useToast();

  useEffect(() => {
    if (take) return () => URL.revokeObjectURL(take.url);
    let gone = false;
    (async () => {
      try {
        if (typeof MediaRecorder === "undefined") throw new Error();
        const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        live.current!.srcObject = s;
        await live.current!.play().catch(() => undefined);
        setState("ready");
      } catch { if (!gone) setState("blocked"); }
    })();
    return () => {
      gone = true;
      if (rec.current) { rec.current.onstop = null; if (rec.current.state !== "inactive") rec.current.stop(); rec.current = null; }
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing, take]);

  useEffect(() => {
    if (state !== "recording") return;
    const end = Date.now() + LIMIT * 1000;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) rec.current?.stop();
    }, 200);
    return () => clearInterval(t);
  }, [state]);

  const start = () => {
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream.current!, { mimeType: pickType(), videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 64_000 });
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      const blob = new Blob(chunks, { type: r.mimeType });
      rec.current = null;
      if (blob.size < 5000) { setState("ready"); return toast("Ficou curto demais. Grave de novo."); }
      setTake({ blob, url: URL.createObjectURL(blob) });
    };
    rec.current = r;
    r.start(1000);
    setLeft(LIMIT);
    setState("recording");
  };
  const publish = () => run(async () => {
    const path = await uploadVideo(uid, take!.blob);
    try { await rpc("post_video", { p_group: group.id, p_path: path }); } catch (e) { await removePhoto(path, "videos"); throw e; }
    await refresh();
    onClose();
    toast("Vídeo no feed. +1 ponto.");
  });

  return (
    <dialog ref={dialog} className="full" aria-label="Vídeo do dia" onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[calc(20px+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3 p-3 pl-5">
          <p className="text-lg font-bold">Como foi o dia?</p>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar câmera" className="grid size-11 shrink-0 place-items-center"><Icon name="close" /></button>
        </div>
        {take ? (
          <>
            <video src={take.url} playsInline controls autoPlay loop className="min-h-0 w-full flex-1 object-contain" />
            <div className="mx-auto grid w-full max-w-md gap-1 px-5 pt-4">
              <Btn busy={busy} className="min-h-13 text-lg" onClick={publish}>Publicar para o grupo</Btn>
              <button type="button" disabled={busy} onClick={() => { setState("opening"); setTake(null); }} className="min-h-11 font-semibold underline underline-offset-4">Gravar de novo</button>
            </div>
          </>
        ) : (
          <>
            <div className="relative min-h-0 flex-1">
              <video ref={live} playsInline muted className={`size-full object-contain ${facing === "user" ? "-scale-x-100" : ""} ${state === "ready" || state === "recording" ? "" : "invisible"}`} />
              {state === "opening" && <p className="absolute inset-0 grid place-items-center">Abrindo a câmera…</p>}
              {state === "blocked" && <p className="absolute inset-0 grid place-items-center p-8 text-center">O navegador não liberou a câmera e o microfone. Autorize nas configurações do site e abra de novo.</p>}
            </div>
            <p role="timer" className="pt-4 text-center font-display text-3xl tabular-nums">{state === "recording" ? `0:${String(left).padStart(2, "0")}` : `Até ${LIMIT} s`}</p>
            <div className="grid grid-cols-3 items-center pt-3">
              <span />
              <button type="button" aria-label={state === "recording" ? "Parar" : "Gravar"} disabled={state !== "ready" && state !== "recording"} onClick={() => state === "recording" ? rec.current?.stop() : start()}
                className="grid size-19 place-items-center justify-self-center rounded-full border-4 border-white transition active:scale-95 disabled:opacity-40">
                <span className={`bg-accent transition-all ${state === "recording" ? "size-8 rounded-md" : "size-15 rounded-full"}`} />
              </button>
              {state !== "recording" && <button type="button" aria-label="Virar câmera" onClick={() => { setState("opening"); setFacing(facing === "user" ? "environment" : "user"); }}
                className="grid size-12 place-items-center justify-self-center rounded-full bg-white/15"><Icon name="flip" /></button>}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
