// Jornada do herói: conta os dias em que a pessoa cumpriu algo. Não precisa ser seguido e nunca volta atrás.
export const STAGES = [
  { at: 0, name: "O chamado", text: "Todo mundo começa do chão. Apareça uma vez." },
  { at: 1, name: "Primeiro round", text: "Você subiu no ringue. Agora volte amanhã." },
  { at: 7, name: "Porão de ferro", text: "Sem plateia e sem desculpa. Só repetição." },
  { at: 21, name: "A provação", text: "A novidade acabou. É aqui que a maioria para." },
  { at: 45, name: "Contra as cordas", text: "Cansou? Aparece assim mesmo." },
  { at: 90, name: "A virada", text: "O que era esforço virou rotina." },
  { at: 180, name: "Casca grossa", text: "Pouca coisa te tira do lugar agora." },
  { at: 365, name: "Lenda", text: "Um ano inteiro de dias vencidos." },
];

export function stageOf(days: number) {
  const index = STAGES.findLastIndex((s) => days >= s.at);
  const next = STAGES[index + 1];
  return { index, ...STAGES[index], next, left: next ? next.at - days : 0 };
}
