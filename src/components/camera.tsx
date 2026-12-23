"use client";

import { useEffect, useRef, useState } from "react";
import { friendly } from "@/lib/supabase";
import { toJpeg } from "@/lib/photo";
import type { PhotoSource } from "@/lib/types";
import { Btn, Icon, useToast } from "./ui";

export type Shot = { blob: Blob; url: string; source: PhotoSource };

/** Câmera em tela cheia. A galeria só aparece quando o grupo permite. */
export function Camera({ title, allowGallery, onShot, onClose }: {
  title: string; allowGallery: boolean; onShot: (s: Shot) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [state, setState] = useState<"opening" | "live" | "blocked">("opening");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } },
        });
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.current!.srcObject = s;
        await video.current!.play().catch(() => undefined);
        setState("live");
      } catch {
        if (!gone) setState("blocked");
      }
    })();
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

  const finish = async (from: HTMLVideoElement | File, source: PhotoSource) => {
    setBusy(true);
    try {
      const blob = await toJpeg(from);
      onShot({ blob, url: URL.createObjectURL(blob), source });
    } catch (e) { toast(friendly(e)); setBusy(false); }
  };
  const pick = (source: PhotoSource) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void finish(f, source);
  };
  const label = "grid min-h-12 cursor-pointer place-items-center rounded-xl px-5 font-bold focus-within:outline-3 focus-within:outline-white";

  return (
    <dialog ref={dialog} className="full" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[calc(20px+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3 p-3 pl-5">
          <p className="truncate text-lg font-bold">{title}</p>
          <button type="button" onClick={onClose} aria-label="Fechar câmera" className="grid size-11 shrink-0 place-items-center"><Icon name="close" /></button>
        </div>
        <div className="relative min-h-0 flex-1">
          <video ref={video} playsInline muted className={`size-full object-contain ${state === "live" ? "" : "invisible"}`} />
          {state !== "live" && (
            <div className="absolute inset-0 grid place-items-center p-8 text-center">
              {state === "opening" ? <p>Abrindo a câmera…</p> : (
                <div className="grid max-w-xs gap-4">
                  <p>O navegador não liberou a câmera. Autorize nas configurações do site ou use a câmera do celular.</p>
                  {/* capture abre a câmera do aparelho; em computador viraria galeria, então só em tela de toque */}
                  <label className={`${label} hidden bg-accent text-accent-ink pointer-coarse:grid`}>
                    Abrir câmera do celular
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={pick("camera")} />
                  </label>
                  <Btn look="plain" onClick={() => location.reload()}>Recarregar a página</Btn>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 items-center pt-5">
          <div className="justify-self-center">
            {allowGallery && <label className={`${label} bg-white/15`}>Galeria<input type="file" accept="image/*" className="sr-only" onChange={pick("gallery")} /></label>}
          </div>
          <button type="button" aria-label="Tirar foto" disabled={state !== "live" || busy} onClick={() => void finish(video.current!, "camera")}
            className="size-19 justify-self-center rounded-full border-4 border-white bg-white bg-clip-content p-1 transition active:scale-95 disabled:opacity-40" />
          <button type="button" aria-label="Virar câmera" onClick={() => { setState("opening"); setFacing((f) => (f === "user" ? "environment" : "user")); }}
            className="grid size-12 place-items-center justify-self-center rounded-full bg-white/15"><Icon name="flip" /></button>
        </div>
      </div>
    </dialog>
  );
}
