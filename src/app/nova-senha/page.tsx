"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Splash, useSession } from "@/components/session";
import { Btn, Field, inputCls, Notice, useAction, useToast } from "@/components/ui";
import { supabase, UserError } from "@/lib/supabase";

export default function NewPassword() {
  const session = useSession();
  const router = useRouter();
  const toast = useToast();
  const { busy, run } = useAction();
  if (session === undefined) return <Splash />;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5">
      {!session ? (
        <Notice title="Este link venceu"><Link href="/entrar" className="underline">Pedir um link novo</Link></Notice>
      ) : (
        <form className="grid gap-4" onSubmit={(e) => {
          e.preventDefault();
          const password = String(new FormData(e.currentTarget).get("password"));
          void run(async () => {
            if (password.length < 8) throw new UserError("A senha precisa de pelo menos 8 caracteres.");
            const { error } = await supabase.auth.updateUser({ password });
            if (error) throw error;
            toast("Senha trocada.");
            router.replace("/hoje");
          });
        }}>
          <h1 className="font-display text-4xl">Criar senha nova</h1>
          <Field label="Senha nova" hint="Pelo menos 8 caracteres.">
            <input name="password" type="password" required autoComplete="new-password" className={inputCls} />
          </Field>
          <Btn type="submit" busy={busy}>Salvar senha</Btn>
        </form>
      )}
    </main>
  );
}
