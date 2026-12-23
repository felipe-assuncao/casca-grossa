"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { hhmm } from "@/lib/format";
import { rpc, UserError } from "@/lib/supabase";
import { useApp } from "./app-data";
import { store } from "./session";
import { Btn, Field, inputCls, Sheet, useAction, useToast } from "./ui";

const KEY = process.env.NEXT_PUBLIC_PUSH_KEY;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function subscribe(): Promise<string> {
  if (await Notification.requestPermission() !== "granted") throw new UserError("O aviso está bloqueado. Libere as notificações nas configurações do celular.");
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const reg = await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription();
  const sub = old ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY!) });
  return sub.endpoint;
}

/** Ao sair da conta, este aparelho para de receber os avisos dela. */
export async function forgetDevice() {
  if (!supported()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) { await rpc("forget_device", { p_endpoint: sub.endpoint }).catch(() => undefined); await sub.unsubscribe(); }
}

export function ReminderButton() {
  const { uid } = useApp();
  const { data, mutate } = useSWR(["lembrete", uid], () => rpc<string | null>("my_reminder"));
  const [open, setOpen] = useState(false);
  if (!KEY) return null;
  return (
    <>
      <Btn look="plain" className="flex items-center justify-between" onClick={() => setOpen(true)}>Lembrete diário<span className="font-normal text-soft">{data ? hhmm(data) : "desligado"}</span></Btn>
      {open && <ReminderSheet current={data ?? null} onSaved={() => mutate()} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Convite que aparece uma única vez por conta neste aparelho.
 * No iPhone, só depois que o app está na tela de início, porque antes o aviso não funciona.
 */
export function ReminderInvite() {
  const { uid } = useApp();
  const seen = `convite-lembrete:${uid}`;
  const [able] = useState(() => !!KEY && supported() && Notification.permission !== "denied" && !store.read(seen));
  const [state, setState] = useState<"asking" | "choosing" | "closed">("asking");
  const { data, mutate } = useSWR(able ? ["lembrete", uid] : null, () => rpc<string | null>("my_reminder"));
  const show = able && data === null && state === "asking";
  useEffect(() => { if (show) store.write(seen, "1"); }, [show, seen]);
  const close = () => setState("closed");

  if (state === "choosing") return <ReminderSheet current={null} onSaved={() => mutate()} onClose={close} />;
  if (!show) return null;
  return (
    <Sheet title="Quer um lembrete?" onClose={close}>
      <p className="mb-5 text-soft">Um aviso por dia, na hora que você escolher, só se ainda faltar algum hábito. Dá para mudar depois em Perfil, Ajustes.</p>
      <div className="grid gap-2">
        <Btn onClick={() => setState("choosing")}>Escolher horário</Btn>
        <Btn look="plain" onClick={close}>Agora não</Btn>
      </div>
    </Sheet>
  );
}

function ReminderSheet({ current, onSaved, onClose }: { current: string | null; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const { busy, run } = useAction();
  const toast = useToast();
  const save = (at: string | null) => run(async () => {
    if (at) await rpc("set_reminder", { p_at: at, p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, p_endpoint: await subscribe() });
    else { await rpc("set_reminder", { p_at: null, p_timezone: null, p_endpoint: null }); await forgetDevice(); }
    await onSaved();
    onClose();
    toast(at ? `Lembrete ligado para as ${at}.` : "Lembrete desligado.");
  });
  return (
    <Sheet title="Lembrete diário" onClose={onClose}>
      {supported() ? (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(String(new FormData(e.currentTarget).get("at"))); }}>
          <p className="text-soft">Um aviso por dia, só se ainda faltar algum hábito. Ele não mostra qual.</p>
          <Field label="Que horas?"><input name="at" type="time" min="05:00" max="23:00" required defaultValue={current ? hhmm(current) : "20:00"} className={inputCls} /></Field>
          <Btn type="submit" busy={busy}>{current ? "Salvar" : "Ligar lembrete"}</Btn>
          {current && <Btn look="quiet" disabled={busy} onClick={() => save(null)}>Desligar</Btn>}
        </form>
      ) : (
        <p className="text-soft">No iPhone, o aviso só funciona com o app na tela de início: no Safari, toque em Compartilhar e em &quot;Adicionar à Tela de Início&quot;. Abra por lá e volte aqui.</p>
      )}
    </Sheet>
  );
}
