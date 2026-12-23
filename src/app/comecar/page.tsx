"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { Splash, store, useSession } from "@/components/session";
import { ForfeitField } from "@/components/challenge";
import { Btn, Field, HabitIcon, inputCls, Segmented, Stepper, useAction, useToast } from "@/components/ui";
import { must, rpc, supabase, UserError } from "@/lib/supabase";
import { TEMPLATES, toRow } from "@/lib/templates";
import { addDays, todayIn } from "@/lib/format";

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function Start() {
  const session = useSession();
  const router = useRouter();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const { busy, run } = useAction();
  const [mode, setMode] = useState<"criar" | "codigo">("criar");
  const [days, setDays] = useState("30");
  const [picked, setPicked] = useState<string[]>(TEMPLATES.slice(0, 6).map((t) => t.name));
  const [points, setPoints] = useState<Record<string, number>>({});

  useEffect(() => { if (session === null) router.replace("/entrar"); }, [session, router]);
  if (!session) return <Splash />;
  const uid = session.user.id;

  const open = async (id: string) => {
    store.write("grupo", id);
    await mutate(["grupos", uid], undefined);
    router.replace("/hoje");
  };

  const create = (f: FormData) => run(async () => {
    const today = todayIn(tz());
    const ends = days === "outro" ? String(f.get("ends")) : addDays(today, Number(days) - 1);
    if (!ends || ends < today) throw new UserError("Escolha uma data final a partir de hoje.");
    const id = await rpc<string>("create_group", {
      p_name: f.get("name"), p_timezone: tz(), p_challenge: f.get("challenge"), p_starts: today, p_ends: ends, p_stake: f.get("stake"),
    });
    const rows = TEMPLATES.filter((t) => picked.includes(t.name)).map((t) => toRow({ ...t, points: points[t.name] ?? t.points }, { group_id: id }));
    if (rows.length) {
      // o grupo já existe: se os hábitos falharem, dá para adicionar na tela Grupo
      await must(supabase.from("habits").insert(rows)).catch(() => toast("Grupo criado, mas os hábitos não foram salvos. Adicione na tela Grupo."));
    }
    await open(id);
  });

  return (
    <main className="mx-auto max-w-md px-5 pt-[calc(28px+env(safe-area-inset-top))] pb-12">
      <h1 className="mb-5 font-display text-5xl">Monte seu grupo</h1>
      <Segmented label="Criar ou entrar" value={mode} onChange={setMode} options={[["criar", "Criar grupo"], ["codigo", "Tenho um código"]]} />

      {mode === "codigo" ? (
        <form className="mt-6 grid gap-4" onSubmit={(e) => {
          e.preventDefault();
          const code = String(new FormData(e.currentTarget).get("code"));
          void run(async () => open(await rpc<string>("join_group", { p_code: code })));
        }}>
          <Field label="Código do convite" hint="São 8 letras e números.">
            <input name="code" required maxLength={12} autoCapitalize="characters" autoComplete="off" spellCheck={false} className={`${inputCls} text-center font-display !text-3xl tracking-widest uppercase`} />
          </Field>
          <Btn type="submit" busy={busy}>Entrar no grupo</Btn>
        </form>
      ) : (
        <form className="mt-6 grid gap-5" onSubmit={(e) => { e.preventDefault(); void create(new FormData(e.currentTarget)); }}>
          <Field label="Nome do grupo"><input name="name" required maxLength={40} className={inputCls} /></Field>
          <Field label="Nome do desafio"><input name="challenge" required maxLength={60} defaultValue="Primeiro desafio" className={inputCls} /></Field>
          <div>
            <p className="mb-1.5 font-semibold">Duração, a partir de hoje</p>
            <Segmented label="Duração" value={days} onChange={setDays} options={[["30", "30 dias"], ["60", "60 dias"], ["90", "90 dias"], ["outro", "Outra"]]} />
          </div>
          {days === "outro" && <Field label="Termina em"><input name="ends" type="date" required min={todayIn(tz())} className={inputCls} /></Field>}
          <ForfeitField />
          <fieldset>
            <legend className="mb-1.5 font-semibold">Hábitos e quantos pontos cada um vale</legend>
            <ul className="divide-y divide-line rounded-2xl bg-card">
              {TEMPLATES.map((t) => (
                <li key={t.name}>
                  <div className="flex min-h-16 items-center gap-2 px-3 py-2">
                    <label className="flex min-w-0 flex-1 items-center gap-3">
                      <input type="checkbox" className="size-6 shrink-0 accent-accent" checked={picked.includes(t.name)}
                        onChange={(e) => setPicked((p) => (e.target.checked ? [...p, t.name] : p.filter((n) => n !== t.name)))} />
                      <HabitIcon icon={t.icon} size={36} /><span className="leading-tight font-semibold">{t.name}</span>
                    </label>
                    {t.kind === "avoid_discreet" ? <span className="text-sm text-soft">sem pontos</span>
                      : picked.includes(t.name) && <Stepper label={`pontos de ${t.name}`} value={points[t.name] ?? t.points} min={1} max={10} onChange={(n) => setPoints((p) => ({ ...p, [t.name]: n }))} />}
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-soft">Depois dá para mudar os pontos e criar outros hábitos.</p>
          </fieldset>
          <Btn type="submit" busy={busy} className="min-h-13 text-lg">Criar grupo</Btn>
        </form>
      )}
      <div className="mt-4 text-center">
        {store.read("grupo")
          ? <Btn look="quiet" onClick={() => router.push("/grupo")}>Voltar</Btn>
          : <Btn look="quiet" onClick={() => supabase.auth.signOut({ scope: "local" })}>Sair da conta</Btn>}
      </div>
    </main>
  );
}
