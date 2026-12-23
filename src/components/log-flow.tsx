"use client";

import { useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { plural } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { removePhoto, uploadPhoto } from "@/lib/photo";
import type { BoardHabit } from "@/lib/types";
import { useApp } from "./app-data";
import { Camera, type Shot } from "./camera";
import { Btn, Field, inputCls, Sheet, useAction, useToast } from "./ui";

/** Atualiza tudo que depende de um registro. */
export function useRefreshAll() {
  const { mutate } = useSWRConfig();
  return () => mutate((k) => Array.isArray(k) && ["quadro", "feed", "ranking", "sequencias", "calendario", "perfil", "videos"].includes(k[0]));
}

/** Foto → escolher o hábito, se houver mais de um → publicar. */
export function PhotoFlow({ options, status, day, onClose }: { options: BoardHabit[]; status: "done" | "slip"; day?: string; onClose: () => void }) {
  const { uid, group } = useApp();
  const [choices] = useState(options); // não muda se os dados recarregarem com a câmera aberta
  const [picked, setPicked] = useState(choices.length === 1 ? choices[0].id : null);
  const [shot, setShot] = useState<Shot | null>(null);
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const toast = useToast();
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  const habit = choices.find((h) => h.id === picked);
  const slip = status === "slip";
  if (!shot) {
    return <Camera title={slip ? `Recaída: ${habit?.name}` : habit?.name ?? "Foto de hoje"} allowGallery={choices.every((h) => h.personal) || group.allow_gallery} onShot={setShot} onClose={onClose} />;
  }
  return (
    <Sheet title={slip ? "Registrar recaída" : habit?.name ?? "O que você fez?"} onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => {
        e.preventDefault();
        if (!habit) return;
        const f = new FormData(e.currentTarget);
        void run(async () => {
          const path = await uploadPhoto(uid, shot.blob);
          try {
            await rpc("log_entry", {
              p_habit: habit.id, p_status: status, p_day: day ?? null, p_body: f.get("body"), p_photo: path, p_source: shot.source,
              p_minutes: f.get("minutes") ? Number(f.get("minutes")) : null,
            });
          } catch (err) { await removePhoto(path); throw err; }
          await refresh();
          onClose();
          toast(slip ? "Registrado. A sequência recomeça no próximo dia." : "Registrado. Pode ir.");
        });
      }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- prévia local */}
        <img src={shot.url} alt="Foto que você acabou de tirar" className="max-h-[34dvh] w-full rounded-xl bg-bg object-contain" />
        {choices.length > 1 && (
          <div role="group" aria-label="Hábito" className="flex flex-wrap gap-2">
            {choices.map((h) => (
              <button key={h.id} type="button" aria-pressed={h.id === picked} onClick={() => setPicked(h.id)}
                className={`min-h-11 rounded-lg px-3.5 font-semibold ${h.id === picked ? "bg-ink text-bg" : "bg-raised"}`}>{h.name}</button>
            ))}
          </div>
        )}
        {habit?.min_minutes && !slip && (
          <Field key={habit.id} label="Quantos minutos?">
            <input name="minutes" type="number" inputMode="numeric" required min={habit.min_minutes} max={1440} defaultValue={habit.min_minutes} className={inputCls} />
          </Field>
        )}
        <input name="body" maxLength={280} aria-label="Legenda (opcional)" placeholder="Legenda (opcional)" className={inputCls} />
        <Btn type="submit" busy={busy} disabled={!habit} className="min-h-13 text-lg">{habit?.visibility === "group" ? "Publicar" : habit ? "Salvar" : "Escolha o hábito"}</Btn>
        <Btn look="quiet" disabled={busy} onClick={() => setShot(null)}>Tirar outra</Btn>
      </form>
    </Sheet>
  );
}

const MIN = 20;

/** Queda em hábito discreto: só texto, obrigatório, e vai sempre para o grupo. */
export function FellSheet({ habit, onClose }: { habit: BoardHabit; onClose: () => void }) {
  const [body, setBody] = useState("");
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  const toast = useToast();
  const missing = MIN - [...body.trim()].length;
  return (
    <Sheet title="Caiu? Conta aí" onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await rpc("log_entry", { p_habit: habit.id, p_status: "slip", p_body: body });
          await refresh();
          onClose();
          toast("Registrado. O contador recomeça agora.");
        });
      }}>
        <p className="text-soft">
          {habit.personal ? "Só você vê este texto." : "O grupo vai ver seu nome, este texto e há quantos dias você estava firme."} Seu recorde continua guardado.
        </p>
        <Field label="O que aconteceu e o que você vai fazer diferente?">
          <textarea required rows={5} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} className={inputCls} />
        </Field>
        <p className="-mt-2 text-sm text-soft">{missing > 0 ? `${missing === 1 ? "Falta" : "Faltam"} ${plural(missing, "caractere", "caracteres")}.` : "Pode enviar."}</p>
        <Btn type="submit" busy={busy} disabled={missing > 0} className="min-h-13 text-lg">{habit.personal ? "Salvar" : "Publicar para o grupo"}</Btn>
      </form>
    </Sheet>
  );
}
