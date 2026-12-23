"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { useSWRConfig } from "swr";
import { supabase } from "@/lib/supabase";
import { Wordmark } from "./art";

// undefined = ainda verificando; null = sem login
const SessionContext = createContext<Session | null | undefined>(undefined);
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const { mutate } = useSWRConfig();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // quem entrar depois no mesmo aparelho não pode ver dados guardados
      if (event === "SIGNED_OUT") void mutate(() => true, undefined, { revalidate: false });
    });
    return () => data.subscription.unsubscribe();
  }, [mutate]);
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function Splash() {
  return <main className="grid min-h-dvh place-items-center" aria-label="Carregando"><Wordmark /></main>;
}

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null) => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* modo privado */ }
};
export const store = { read, write };
