"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppDataProvider, useBoard } from "@/components/app-data";
import { PhotoFlow } from "@/components/log-flow";
import { ReminderInvite } from "@/components/reminder";
import { Icon, useToast } from "@/components/ui";
import { photoReady } from "@/lib/format";

const TABS = [["/hoje", "Hoje", "today"], ["/feed", "Feed", "feed"], null, ["/ranking", "Ranking", "ranking"], ["/perfil", "Perfil", "profile"]] as const;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppDataProvider>
      <main className="mx-auto max-w-lg px-4 pt-[calc(20px+env(safe-area-inset-top))] pb-[calc(112px+env(safe-area-inset-bottom))]">{children}</main>
      <TabBar />
      <ReminderInvite />
    </AppDataProvider>
  );
}

function TabBar() {
  const path = usePathname();
  const { data } = useBoard();
  const toast = useToast();
  const [shooting, setShooting] = useState(false);
  const options = (data ?? []).filter(photoReady);
  return (
    <>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-lg items-center">
          {TABS.map((t) => t ? (
            <li key={t[0]} className="flex-1">
              <Link href={t[0]} aria-current={path.startsWith(t[0]) ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-[13px] font-semibold ${path.startsWith(t[0]) ? "text-ink" : "text-soft"}`}>
                <Icon name={t[2]} />{t[1]}
              </Link>
            </li>
          ) : (
            <li key="foto" className="flex flex-1 justify-center">
              <button type="button" aria-label="Tirar foto" disabled={!data} onClick={() => options.length ? setShooting(true) : toast("Nenhum hábito esperando foto agora.")}
                className="-mt-7 grid size-18 place-items-center rounded-full border-4 border-bg bg-accent text-accent-ink transition active:scale-95">
                <Icon name="camera" size={32} />
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {shooting && <PhotoFlow options={options} status="done" onClose={() => setShooting(false)} />}
    </>
  );
}
