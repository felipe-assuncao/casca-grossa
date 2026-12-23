"use client";

import { useState } from "react";
import { must, supabase } from "@/lib/supabase";
import type { BoardHabit, Challenge } from "@/lib/types";
import { useApp } from "./app-data";
import { useRefreshAll } from "./log-flow";
import { Btn, Field, HabitIcon, inputCls, Sheet, Stepper, useAction } from "./ui";

const FORFEITS = ["100 flexões em vídeo", "Pagar o açaí da galera", "Subir uma escadaria correndo", "Lavar a louça do churrasco", "Treinar com a roupa que o grupo escolher", "Fazer o café da manhã de todo mundo"];

/** Campo opcional, com sorteio para quem não quer pensar. */
export function ForfeitField({ initial = "" }: { initial?: string }) {
  const [v, setV] = useState(initial);
  const draw = () => { const rest = FORFEITS.filter((f) => f !== v); setV(rest[Math.floor(Math.random() * rest.length)]); };
  return (
    <div>
      <Field label="Prenda de quem ficar por último (opcional)"><input name="stake" maxLength={140} value={v} onChange={(e) => setV(e.target.value)} placeholder="Escreva ou sorteie" className={inputCls} /></Field>
      <Btn look="plain" className="mt-2" onClick={draw}>Sortear prenda</Btn>
    </div>
  );
}

export function ForfeitSheet({ challenge, onClose }: { challenge: Challenge; onClose: () => void }) {
  const { refresh } = useApp();
  const { busy, run } = useAction();
  return (
    <Sheet title="Prenda" onClose={onClose}>
      <form className="grid gap-5" onSubmit={(e) => {
        e.preventDefault();
        const stake = String(new FormData(e.currentTarget).get("stake")).trim() || null;
        void run(async () => { await must(supabase.from("challenges").update({ stake }).eq("id", challenge.id)); await refresh(); onClose(); });
      }}>
        <ForfeitField initial={challenge.stake ?? ""} />
        <Btn type="submit" busy={busy}>Salvar</Btn>
      </form>
    </Sheet>
  );
}

export function PointsSheet({ habits, onClose }: { habits: BoardHabit[]; onClose: () => void }) {
  const list = habits.filter((h) => h.kind !== "avoid_discreet");
  const [pts, setPts] = useState<Record<string, number>>(() => Object.fromEntries(list.map((h) => [h.id, h.points])));
  const { busy, run } = useAction();
  const refresh = useRefreshAll();
  return (
    <Sheet title="Definir pontos" onClose={onClose}>
      <p className="mb-2 text-soft">Quanto vale cada vez que alguém cumpre. Muda só os próximos registros.</p>
      <ul className="mb-5 divide-y divide-line">
        {list.map((h) => (
          <li key={h.id} className="flex min-h-16 items-center gap-3 py-2"><HabitIcon icon={h.icon} /><span className="min-w-0 flex-1 font-semibold">{h.name}</span>
            <Stepper label={`pontos de ${h.name}`} value={pts[h.id]} min={1} max={10} onChange={(n) => setPts({ ...pts, [h.id]: n })} /></li>
        ))}
      </ul>
      <Btn className="w-full" busy={busy} onClick={() => run(async () => {
        for (const h of list) if (pts[h.id] !== h.points) await must(supabase.from("habits").update({ points: pts[h.id] }).eq("id", h.id));
        await refresh();
        onClose();
      })}>Salvar pontos</Btn>
    </Sheet>
  );
}
