"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { must, rpc, supabase } from "@/lib/supabase";
import type { BoardHabit, Group, Profile, PublicProfile } from "@/lib/types";
import { Splash, store, useSession } from "./session";
import { Btn, LoadError } from "./ui";

type AppData = {
  uid: string; email: string; me: Profile; groups: Group[]; group: Group; isAdmin: boolean;
  pickGroup: (id: string) => void; refresh: () => Promise<unknown>;
};
const AppContext = createContext<AppData | null>(null);
export function useApp() {
  const v = useContext(AppContext);
  if (!v) throw new Error("useApp fora do AppDataProvider");
  return v;
}

const loadGroups = () =>
  must<Group[]>(supabase.from("groups")
    .select("id,name,timezone,invite_code,allow_gallery,challenges(id,name,starts_on,ends_on,stake),group_members(user_id,role,joined_at,profile:profiles(id,name,nickname,avatar_path))")
    .order("created_at")
    .order("starts_on", { referencedTable: "challenges", ascending: false })
    .order("joined_at", { referencedTable: "group_members" })
    .overrideTypes<Group[], { merge: false }>());

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const uid = session?.user.id;
  const [picked, setPicked] = useState<string | null>(null);

  const me = useSWR(uid ? ["eu", uid] : null, () =>
    must<Profile>(supabase.from("profiles").select("id,name,nickname,avatar_path").eq("id", uid!).single()));
  const groups = useSWR(uid ? ["grupos", uid] : null, loadGroups);

  const list = groups.data;
  const noGroup = list?.length === 0;
  useEffect(() => {
    if (session === null) router.replace("/entrar");
    else if (noGroup) router.replace("/comecar");
  }, [session, noGroup, router]);

  useEffect(() => {
    if (!uid) return;
    const seen = () => { if (document.visibilityState === "visible") rpc("touch").catch(() => undefined); };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [uid]);

  if (uid && ((me.error && !me.data) || (groups.error && !list))) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-3 p-4">
        <LoadError retry={() => { void me.mutate(); void groups.mutate(); }} />
        <Btn look="quiet" onClick={() => supabase.auth.signOut({ scope: "local" })}>Sair da conta</Btn>
      </main>
    );
  }
  if (!uid || !me.data || !list?.length) return <Splash />;

  const wanted = picked ?? store.read("grupo");
  const group = list.find((g) => g.id === wanted) ?? list[0];
  return (
    <AppContext value={{
      uid, email: session.user.email ?? "", me: me.data, groups: list, group,
      isAdmin: group.group_members.some((m) => m.user_id === uid && m.role === "admin"),
      pickGroup: (id) => { store.write("grupo", id); setPicked(id); },
      refresh: () => Promise.all([me.mutate(), groups.mutate()]),
    }}>
      {children}
    </AppContext>
  );
}

export function useBoard() {
  const { uid, group } = useApp();
  return useSWR(["quadro", uid, group.id], () => rpc<BoardHabit[]>("my_board", { p_group: group.id }), { refreshInterval: 60_000 });
}

export function useProfile(id: string | null) {
  const { uid } = useApp();
  return useSWR(id ? ["perfil", uid, id] : null, () => rpc<PublicProfile>("member_profile", { p_user: id }));
}
