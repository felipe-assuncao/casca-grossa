"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Splash, store, useSession } from "@/components/session";
import { Poster } from "@/components/art";
import { Btn, Field, inputCls, Segmented, useAction, useToast } from "@/components/ui";
import { must, supabase, UserError } from "@/lib/supabase";
import { APP_NAME, DEMO_PASSWORD, GOOGLE_LOGIN } from "@/lib/config";

type Mode = "entrar" | "criar" | "senha";

export default function Login() {
  const session = useSession();
  const router = useRouter();
  const toast = useToast();
  const { busy, run } = useAction();
  const [mode, setMode] = useState<Mode>("entrar");
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    if (session) router.replace(store.read("convite") ? `/convite?c=${store.read("convite")}` : "/hoje");
  }, [session, router]);
  if (session === undefined || session) return <Splash />;

  const submit = (form: FormData) => run(async () => {
    const email = String(form.get("email")).trim();
    const password = String(form.get("password") ?? "");
    if (mode === "senha") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/nova-senha` });
      if (error) throw error;
      setSent(`Se ${email} tiver conta, o link para criar uma senha nova chega em instantes.`);
    } else if (mode === "criar") {
      if (password.length < 8) throw new UserError("A senha precisa de pelo menos 8 caracteres.");
      const name = String(form.get("name")).trim();
      const nickname = String(form.get("nickname")).trim() || name.split(" ")[0];
      const data = await must(supabase.auth.signUp({ email, password, options: { data: { name, nickname }, emailRedirectTo: `${location.origin}/entrar` } }));
      if (!data.session) setSent(`Enviamos um link para ${email}. Abra para confirmar a conta.`);
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  });

  return (
    <main className="mx-auto max-w-md pb-10">
      <div className="h-56"><Poster /></div>
      <div className="flex flex-col gap-6 px-5 pt-6">
      <header>
        <h1 className="font-display text-6xl">{APP_NAME}</h1>
        <p className="text-lg text-soft">Apareça. Tire a foto. Volte amanhã.</p>
      </header>

      {sent ? (
        <div className="rounded-2xl bg-card p-5">
          <p role="status" className="mb-4 text-lg">{sent}</p>
          <Btn look="plain" onClick={() => { setSent(null); setMode("entrar"); }}>Voltar para entrar</Btn>
        </div>
      ) : (
        <>
          {mode !== "senha" && (
            <Segmented label="Entrar ou criar conta" value={mode} onChange={setMode} options={[["entrar", "Entrar"], ["criar", "Criar conta"]]} />
          )}
          <form onSubmit={(e) => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }} className="grid gap-4">
            {mode === "criar" && (
              <>
                <Field label="Nome"><input name="name" required maxLength={60} autoComplete="name" className={inputCls} /></Field>
                <Field label="Apelido" hint="É como você aparece para o grupo."><input name="nickname" maxLength={24} autoComplete="nickname" className={inputCls} /></Field>
              </>
            )}
            <Field label="E-mail"><input name="email" type="email" required autoComplete="email" inputMode="email" className={inputCls} /></Field>
            {mode !== "senha" && (
              <Field label="Senha" hint={mode === "criar" ? "Pelo menos 8 caracteres." : undefined}>
                <input name="password" type="password" required autoComplete={mode === "criar" ? "new-password" : "current-password"} className={inputCls} />
              </Field>
            )}
            <Btn type="submit" busy={busy} className="min-h-13 text-lg">
              {mode === "entrar" ? "Entrar" : mode === "criar" ? "Criar conta" : "Enviar link"}
            </Btn>
          </form>
          <div className="grid gap-2">
            {GOOGLE_LOGIN && mode !== "senha" && (
              <Btn look="plain" onClick={async () => {
                const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/entrar` } });
                if (error) toast("O login com Google não abriu. Use e-mail e senha.");
              }}>Continuar com Google</Btn>
            )}
            {mode === "entrar" && <Btn look="quiet" onClick={() => setMode("senha")}>Esqueci a senha</Btn>}
            {mode === "senha" && <Btn look="quiet" onClick={() => setMode("entrar")}>Voltar para entrar</Btn>}
          </div>
        </>
      )}
      {process.env.NODE_ENV === "development" && DEMO_PASSWORD && !sent && (
        <section className="border-t border-line pt-4">
          <p className="mb-2 text-sm text-soft">Só no seu computador: entrar com uma conta de teste</p>
          <div className="grid grid-cols-3 gap-2">
            {[["leo", "Léo"], ["nina", "Nina"], ["rafa", "Rafa"]].map(([id, name]) => (
              <Btn key={id} look="plain" disabled={busy} onClick={() => run(async () => {
                const { error } = await supabase.auth.signInWithPassword({ email: `${id}@demo.local`, password: DEMO_PASSWORD! });
                if (error) throw new UserError("Conta de teste não encontrada. Rode npm run demo.");
              })}>{name}</Btn>
            ))}
          </div>
        </section>
      )}
      </div>
    </main>
  );
}
