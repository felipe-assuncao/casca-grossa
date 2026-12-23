import type { Freq, Kind } from "./types";

export type HabitDraft = {
  name: string; icon: string; kind: Kind; freq: Freq; weekdays: number[]; per_week: number;
  points: number; has_time_target: boolean; min_minutes: number | null;
};

const base = { freq: "daily" as Freq, weekdays: [1, 2, 3, 4, 5], per_week: 4, points: 1, has_time_target: false, min_minutes: null };

export const BLANK: HabitDraft = { ...base, name: "", icon: "⭐", kind: "do_photo" };

export const TEMPLATES: HabitDraft[] = [
  { ...base, name: "Treinar", icon: "🏋️", kind: "do_photo", freq: "weekly" },
  { ...base, name: "Acordar cedo", icon: "⏰", kind: "do_photo", has_time_target: true },
  { ...base, name: "Ler 1h", icon: "📚", kind: "do_photo", min_minutes: 60 },
  { ...base, name: "Estudar para a faculdade", icon: "🎓", kind: "do_photo", freq: "weekdays" },
  { ...base, name: "Não comer doces", icon: "🍬", kind: "avoid_photo" },
  { ...base, name: "Não ver pornografia", icon: "🛡️", kind: "avoid_discreet", points: 0 },
  { ...base, name: "Beber água", icon: "💧", kind: "do_check" },
  { ...base, name: "Meditar", icon: "🧘", kind: "do_check" },
];

type Owner = { group_id?: string; owner_id?: string; timezone?: string };

/** O dono é um grupo ou uma pessoa; o banco recusa os dois juntos. */
export function toRow(d: HabitDraft, owner: Owner) {
  const doing = d.kind === "do_photo" || d.kind === "do_check";
  const freq = d.kind === "avoid_discreet" || (!doing && d.freq === "weekly") ? "daily" : d.freq;
  return {
    ...owner,
    name: d.name.trim(),
    icon: d.icon.trim() || "⭐",
    kind: d.kind,
    freq,
    weekdays: freq === "weekdays" ? d.weekdays : null,
    per_week: freq === "weekly" ? d.per_week : null,
    points: d.kind === "avoid_discreet" ? 0 : d.points,
    has_time_target: d.kind === "do_photo" && d.has_time_target,
    min_minutes: doing ? d.min_minutes : null,
  };
}
