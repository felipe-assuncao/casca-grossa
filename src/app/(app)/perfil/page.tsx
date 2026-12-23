"use client";

import { useState, useSyncExternalStore } from "react";
import { useApp, useBoard, useProfile } from "@/components/app-data";
import { HabitSheet } from "@/components/habit-sheets";
import { useRefreshAll } from "@/components/log-flow";
import { ProfileView } from "@/components/profile-view";
import { forgetDevice, ReminderButton } from "@/components/reminder";
import { store } from "@/components/session";
import { Btn, ConfirmSheet, Field, inputCls, Loading, LoadError, Sheet, useAction } from "@/components/ui";
import { removePhoto, toJpeg, uploadPhoto } from "@/lib/photo";
import { must, rpc, supabase } from "@/lib/supabase";

export default function ProfilePage() {
  const { uid, email } = useApp();
  const board = useBoard();
  const { data, error, mutate } = useProfile(uid);
  const [open, setOpen] = useState<"edit" | "delete" | { habit: string } | null>(null);
  const close = () => setOpen(null);
  const habit = typeof open === "object" && open ? board.data?.find((h) => h.id === open.habit) : null;

  return (
    <>
      {data ? <ProfileView profile={data} onHabit={(h) => setOpen({ habit: h.id })} action={<Btn look="plain" onClick={() => setOpen("edit")}>Editar</Btn>} />
        : error ? <LoadError retry={() => void mutate()} /> : <Loading />}

      <p className="mb-6 text-sm text-soft">Seus amigos veem este perfil, menos o que estiver como &quot;Só eu&quot;. Toque em um hábito para ver os dias e mudar quem vê.</p>
      <section className="grid gap-2">
        <h2 className="font-display text-2xl">Ajustes</h2>
        <ReminderButton />
        <ThemeButton />
        <Btn look="plain" onClick={async () => { await forgetDevice().catch(() => undefined); await supabase.auth.signOut({ scope: "local" }); }}>Sair da conta</Btn>
        <Btn look="quiet" onClick={() => setOpen("delete")}>Apagar minha conta</Btn>
        <p className="text-center text-sm break-all text-soft">{email}</p>
      </section>

      {open === "edit" && <EditProfile onClose={close} />}
      {open === "delete" && <DeleteAccount onClose={close} />}
      {habit && <HabitSheet habit={habit} onClose={close} />}
    </>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { uid } = useApp();
  return (
    <ConfirmSheet title="Apagar sua conta?" action="Apagar tudo" onClose={onClose}
      text="Seus registros, fotos, vídeos, textos e pontos são apagados de todos os grupos. Não dá para desfazer."
      onConfirm={async () => {
        await rpc("erase_my_data");
        for (const bucket of ["photos", "videos"]) {
          for (;;) {
            const files = await must(supabase.storage.from(bucket).list(uid, { limit: 100 }));
            if (!files.length) break;
            const gone = await must(supabase.storage.from(bucket).remove(files.map((f) => `${uid}/${f.name}`)));
            if (!gone.length) break;
          }
        }
        await rpc("delete_account");
        store.write("grupo", null);
        await supabase.auth.signOut({ scope: "local" });
      }} />
  );
}

function EditProfile({ onClose }: { onClose: () => void }) {
  const { uid, me, refresh } = useApp();
  const refreshAll = useRefreshAll();
  const { busy, run } = useAction();
  return (
    <Sheet title="Editar perfil" onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void run(async () => {
          const file = f.get("photo") as File;
          const path = file?.size ? await uploadPhoto(uid, await toJpeg(file, 640)) : me.avatar_path;
          await must(supabase.from("profiles").update({ name: String(f.get("name")).trim(), nickname: String(f.get("nickname")).trim(), avatar_path: path }).eq("id", uid));
          if (path !== me.avatar_path) await removePhoto(me.avatar_path);
          await Promise.all([refresh(), refreshAll()]);
          onClose();
        });
      }}>
        <Field label="Foto"><input name="photo" type="file" accept="image/*" className={`${inputCls} file:mr-3 file:rounded-lg file:border-0 file:bg-raised file:px-3 file:py-1.5 file:font-semibold file:text-ink`} /></Field>
        <Field label="Nome"><input name="name" required pattern=".*\S.*" maxLength={60} defaultValue={me.name} className={inputCls} /></Field>
        <Field label="Apelido"><input name="nickname" required pattern=".*\S.*" maxLength={24} defaultValue={me.nickname} className={inputCls} /></Field>
        <Btn type="submit" busy={busy}>Salvar</Btn>
      </form>
    </Sheet>
  );
}

const subscribe = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
function ThemeButton() {
  const light = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === "light", () => false);
  return (
    <Btn look="plain" onClick={() => {
      if (light) delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = "light";
      store.write("tema", light ? null : "light");
    }}>{light ? "Usar tema escuro" : "Usar tema claro"}</Btn>
  );
}
