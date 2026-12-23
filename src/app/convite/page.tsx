"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { Splash, store, useSession } from "@/components/session";
import { Btn, LoadError, Notice, useAction } from "@/components/ui";
import { rpc } from "@/lib/supabase";
import { plural } from "@/lib/format";

type Preview = { group_id: string; name: string; members: number; already_member: boolean };

function Invite() {
  const code = (useSearchParams().get("c") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const session = useSession();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { busy, run } = useAction();
  const { data, error, mutate: retry } = useSWR(session && code ? ["convite", code, session.user.id] : null,
    () => rpc<Preview[]>("preview_invite", { p_code: code }));

  useEffect(() => {
    if (session === null) { store.write("convite", code); router.replace("/entrar"); }
    else if (session) store.write("convite", null);
  }, [session, code, router]);

  if (!session || (!data && !error && code)) return <Splash />;
  const group = data?.[0];
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 px-5">
      {error ? <LoadError retry={() => void retry()} /> : !group ? (
        <Notice title="Convite não encontrado">
          <p className="mb-4">Ele pode ter sido trocado. Peça um link novo para quem te chamou.</p>
          <Link href="/hoje" className="underline">Ir para o app</Link>
        </Notice>
      ) : (
        <>
          <p className="text-lg text-soft">Te chamaram para o grupo</p>
          <h1 className="font-display text-6xl break-words">{group.name}</h1>
          <p className="mb-4 text-soft">{plural(group.members, "pessoa já está", "pessoas já estão")} dentro.</p>
          <Btn busy={busy} className="min-h-13 text-lg" onClick={() => run(async () => {
            if (!group.already_member) await rpc("join_group", { p_code: code });
            store.write("grupo", group.group_id);
            await mutate(["grupos", session.user.id], undefined);
            router.replace("/hoje");
          })}>{group.already_member ? "Abrir o grupo" : "Entrar no grupo"}</Btn>
        </>
      )}
    </main>
  );
}

export default function InvitePage() {
  return <Suspense fallback={<Splash />}><Invite /></Suspense>;
}
