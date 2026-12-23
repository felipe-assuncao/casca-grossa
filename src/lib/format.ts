import type { BoardHabit, Freq, Kind, Visibility } from "./types";

export const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export const KIND_LABEL: Record<Kind, string> = {
  do_photo: "Fazer, com foto",
  do_check: "Fazer, sem foto",
  avoid_photo: "Evitar, com foto na recaída",
  avoid_discreet: "Evitar, discreto",
};
export const KIND_HELP: Record<Kind, string> = {
  do_photo: "Só conta com foto tirada na hora.",
  do_check: "Basta marcar. A foto é opcional.",
  avoid_photo: "Confirma que resistiu. Se cair, posta a foto.",
  avoid_discreet: "O contador corre sozinho. Se cair, escreve um texto. Nunca tem foto e não dá pontos.",
};
export const VISIBILITY_LABEL: Record<Visibility, string> = {
  group: "Público",
  streak: "Só a sequência",
  only_me: "Só eu",
};
export const VISIBILITY_HELP: Record<Visibility, string> = {
  group: "Seus amigos veem. É o padrão.",
  streak: "Veem os números, mas não os dias, as fotos nem os posts.",
  only_me: "Ninguém vê e não dá pontos.",
};

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function freqLabel(h: { freq: Freq; weekdays: number[] | null; per_week: number | null }) {
  if (h.freq === "weekly") return `${h.per_week}x por semana`;
  if (h.freq === "weekdays") {
    const days = [...(h.weekdays ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    return days.join() === "1,2,3,4,5" ? "seg a sex" : days.map((d) => WEEKDAYS[d]).join(", ");
  }
  return "todo dia";
}

export const streakUnit = (h: Pick<BoardHabit, "freq">, n: number) =>
  h.freq === "weekly" ? (n === 1 ? "semana" : "semanas") : n === 1 ? "dia" : "dias";

export const hhmm = (t: string) => t.slice(0, 5);

/** "2026-03-05" → data local, sem escorregar de dia por causa do fuso. */
export const parseDay = (d: string) => new Date(`${d}T12:00:00`);
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: string, n: number) => {
  const x = parseDay(d);
  x.setDate(x.getDate() + n);
  return dayKey(x);
};
export const daysBetween = (a: string, b: string) => Math.round((+parseDay(b) - +parseDay(a)) / 864e5);
export const todayIn = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
export const shortDay = (d: string) => parseDay(d).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });

export function ago(iso: string) {
  const min = Math.floor((Date.now() - +new Date(iso)) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 60 * 12) return `há ${Math.floor(min / 60)} h`;
  return new Date(iso).toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Hábitos que aceitam uma foto de "cumprido" agora. */
export const photoReady = (h: BoardHabit) =>
  h.participating && h.due_today && !h.entry &&
  (h.kind === "do_check" || (h.kind === "do_photo" && (!h.has_time_target || h.window_state === "open")));
