"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Splash, useSession } from "@/components/session";

export default function Home() {
  const session = useSession();
  const router = useRouter();
  useEffect(() => {
    if (session !== undefined) router.replace(session ? "/hoje" : "/entrar");
  }, [session, router]);
  return <Splash />;
}
