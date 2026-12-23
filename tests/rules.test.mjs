// Testa as regras no Supabase local (npm run db:start antes). Uso: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cleanup, fails, habit, ok, person, photo, sql, TZ, visitor } from "./helpers.mjs";

const logAt = (when, uid, h, { day = null, status = "done", body = null, ph = null, src = null, min = null } = {}) => {
  const q = (v) => (v === null ? "null" : `'${v}'`);
  return sql(`select app.log_entry_at('${when}'::timestamp at time zone '${TZ}', '${uid}', '${h}', ${q(day)}, '${status}', ${q(body)}, ${q(ph)}, ${q(src)}, ${min ?? "null"})`);
};
const streakAt = (when, uid, h) => sql(`select current||'/'||best from app.streak_at('${h}','${uid}','${when}'::timestamp at time zone '${TZ}')`);
const since = (h, date) => sql(`update public.habit_participants set started_at='${date}' where habit_id='${h}'`);

let ana, bia, caio, fora, g, treino, agua, doce, porn, acordar;
const people = [];

before(async () => {
  [ana, bia, caio, fora] = [await person("Ana"), await person("Bia"), await person("Caio"), await person("Fora")];
  people.push(ana, bia, caio, fora);
  g = await ok(ana.rpc("create_group", { p_name: "Teste", p_timezone: TZ, p_challenge: "Desafio", p_starts: "2020-01-01", p_ends: "2099-12-31" }));
  treino = await habit(ana, { group_id: g, name: "Treinar", kind: "do_photo" });
  agua = await habit(ana, { group_id: g, name: "Água", kind: "do_check" });
  const { invite_code } = await ok(ana.from("groups").select("invite_code").eq("id", g).single());
  assert.match(invite_code, /^[A-Z0-9]{8}$/);
  await ok(bia.rpc("join_group", { p_code: invite_code.toLowerCase() }));
  await ok(caio.rpc("join_group", { p_code: invite_code }));
  doce = await habit(ana, { group_id: g, name: "Sem doce", kind: "avoid_photo" });
  porn = await habit(ana, { group_id: g, name: "Sem pornografia", kind: "avoid_discreet", points: 0 });
  acordar = await habit(ana, { group_id: g, name: "Acordar cedo", kind: "do_photo", has_time_target: true });
});
after(() => cleanup(people, [g]));

test("foto é obrigatória, conta ponto uma vez por dia e não pode ser reutilizada", async () => {
  await fails(bia.rpc("log_entry", { p_habit: treino, p_status: "done" }), /só conta com foto/);
  const ph = await photo(bia);
  await fails(bia.rpc("log_entry", { p_habit: treino, p_status: "done", p_photo: ph, p_source: "gallery" }), /tirada na hora/);
  await fails(caio.rpc("log_entry", { p_habit: treino, p_status: "done", p_photo: ph, p_source: "camera" }), /foto não chegou/);
  await ok(bia.rpc("log_entry", { p_habit: treino, p_status: "done", p_photo: ph, p_source: "camera" }));
  const ph2 = await photo(bia);
  await fails(bia.rpc("log_entry", { p_habit: treino, p_status: "done", p_photo: ph2, p_source: "camera" }), /já registrou/);
  const r = await ok(ana.rpc("ranking", { p_group: g, p_period: "week" }));
  assert.equal(r.find((x) => x.user_id === bia.uid).points, 1);
});

test("quem está fora não vê nem altera nada", async () => {
  for (const t of ["groups", "group_members", "habits", "challenges"]) {
    const { data } = await fora.from(t).select("*");
    assert.deepEqual(data, [], t);
  }
  assert.deepEqual((await fora.from("entries").select("*")).data, []);
  assert.deepEqual((await fora.from("profiles").select("id")).data, [{ id: fora.uid }]);
  await fails(fora.rpc("ranking", { p_group: g, p_period: "week" }), /não está neste grupo/);
  await fails(fora.rpc("habit_streaks", { p_habit: porn }), /não encontrado/);
  await fails(fora.rpc("join_habit", { p_habit: porn }), /não encontrado/);
  await fails(fora.rpc("log_entry", { p_habit: agua, p_status: "done" }), /não participa/);
  assert.deepEqual(await ok(fora.rpc("my_board", { p_group: g })), []);
  const [e] = await ok(ana.from("entries").select("id,photo_path").eq("user_id", bia.uid).not("photo_path", "is", null));
  assert.ok((await fora.storage.from("photos").createSignedUrl(e.photo_path, 60)).error);
  assert.equal((await ana.storage.from("photos").createSignedUrl(e.photo_path, 60)).error, null);
  await fails(fora.from("comments").insert({ entry_id: e.id, body: "oi" }));
  const anon = visitor();
  for (const t of ["profiles", "entries", "groups", "habits"]) assert.ok((await anon.from(t).select("*")).error, `anon ${t}`);
  assert.ok((await anon.rpc("preview_invite", { p_code: "X" })).error);
});

test("membro comum não escreve direto nas tabelas nem vira admin", async () => {
  await fails(bia.from("entries").insert({ habit_id: treino, user_id: bia.uid, kind: "do_photo", day: "2026-01-01", status: "done", visibility: "group", points: 10 }));
  await fails(bia.from("entries").update({ points: 10 }).eq("user_id", bia.uid));
  await fails(bia.from("group_members").update({ role: "admin" }).eq("user_id", bia.uid));
  await fails(bia.from("habits").insert({ group_id: g, name: "x", kind: "do_check" }));
  await ok(bia.from("groups").update({ allow_gallery: true }).eq("id", g));
  assert.equal((await ok(ana.from("groups").select("allow_gallery").eq("id", g).single())).allow_gallery, false);
  await fails(bia.rpc("remove_member", { p_group: g, p_user: caio.uid }), /Só o admin/);
  await fails(bia.rpc("rotate_invite", { p_group: g }), /Só o admin/);
  await fails(bia.schema("app").rpc("log_entry_at", {}));
});

test("hábito discreto: entra quem quer, texto obrigatório, vai para o grupo, só zera o contador de quem caiu", async () => {
  await fails(bia.rpc("log_entry", { p_habit: porn, p_status: "slip", p_body: "x".repeat(30) }), /não participa/);
  await ok(bia.rpc("join_habit", { p_habit: porn }));
  await ok(caio.rpc("join_habit", { p_habit: porn }));
  sql(`update public.habit_participants set started_at = now() - interval '12 days' where habit_id='${porn}'`);
  await fails(bia.rpc("log_entry", { p_habit: porn, p_status: "slip", p_body: "  curto             " }), /20 caracteres/);
  await fails(bia.rpc("log_entry", { p_habit: porn, p_status: "slip" }), /20 caracteres/);
  await fails(bia.rpc("log_entry", { p_habit: porn, p_status: "slip", p_body: "x".repeat(30), p_photo: await photo(bia), p_source: "camera" }), /não aceita foto/);
  await fails(bia.rpc("set_visibility", { p_habit: porn, p_visibility: "only_me" }), /fixa/);
  const id = await ok(bia.rpc("log_entry", { p_habit: porn, p_status: "slip", p_body: "Fiquei no celular até tarde, vou deixar fora do quarto." }));
  const seen = await ok(ana.from("entries").select("body,streak_days").eq("id", id).single());
  assert.match(seen.body, /celular/); assert.equal(seen.streak_days, 12);
  let s = await ok(ana.rpc("habit_streaks", { p_habit: porn }));
  assert.deepEqual(s.map((x) => [x.nickname, x.streak, x.best, x.slips_month]), [["Caio", 12, 12, 0], ["Bia", 0, 12, 1]]);
  await ok(bia.rpc("delete_entry", { p_entry: id }));
  assert.deepEqual(await ok(ana.from("entries").select("id").eq("id", id)), []);
  s = await ok(ana.rpc("habit_streaks", { p_habit: porn }));
  assert.deepEqual([s[1].streak, s[1].slips_month], [0, 1], "apagar o texto não desfaz a queda");
  await ok(bia.rpc("leave_habit", { p_habit: porn }));
  s = await ok(ana.rpc("habit_streaks", { p_habit: porn }));
  assert.deepEqual(s.map((x) => x.nickname), ["Caio"]);
  sql(`update public.profiles set last_seen_at = now() - interval '4 days' where id='${caio.uid}'`);
  assert.equal((await ok(ana.rpc("habit_streaks", { p_habit: porn })))[0].stale, true);
});

test("evitar com foto: prazo de 12h, recaída com foto, confirmação trocada por recaída", async () => {
  since(doce, "2026-03-01");
  logAt("2026-03-02 22:00", bia.uid, doce);
  logAt("2026-03-04 11:59", bia.uid, doce, { day: "2026-03-03" });
  assert.throws(() => logAt("2026-03-05 12:00", bia.uid, doce, { day: "2026-03-04" }), /prazo/);
  assert.equal(streakAt("2026-03-05 11:00", bia.uid, doce), "2/2", "até 12h o dia anterior ainda está aberto");
  assert.equal(streakAt("2026-03-05 12:01", bia.uid, doce), "0/2");
  logAt("2026-03-05 20:00", bia.uid, doce);
  assert.throws(() => logAt("2026-03-05 21:00", bia.uid, doce, { status: "slip" }), /tire a foto/);
  logAt("2026-03-05 21:00", bia.uid, doce, { status: "slip", ph: await photo(bia), src: "camera" });
  assert.throws(() => logAt("2026-03-05 22:00", bia.uid, doce), /já registrou/);
  assert.equal(streakAt("2026-03-05 23:00", bia.uid, doce), "0/2");
});

test("acordar cedo: só dentro da janela, e meta nova só vale no dia seguinte", async () => {
  since(acordar, "2026-03-01");
  const ph = await photo(bia), o = { ph, src: "camera" };
  assert.throws(() => logAt("2026-03-02 05:50", bia.uid, acordar, o), /Defina primeiro/);
  await ok(bia.rpc("set_target_time", { p_habit: acordar, p_time: "06:00" }));
  assert.throws(() => logAt("2026-03-02 06:01", bia.uid, acordar, o), /Passou do seu horário/);
  assert.throws(() => logAt("2026-03-02 02:59", bia.uid, acordar, o), /cedo demais/);
  logAt("2026-03-02 05:59", bia.uid, acordar, o);
  await ok(bia.rpc("set_target_time", { p_habit: acordar, p_time: "09:00" }));
  const h = (await ok(bia.rpc("my_board", { p_group: g }))).find((x) => x.id === acordar);
  assert.deepEqual([h.target_time, h.next_target_time], ["06:00:00", "09:00:00"]);
  await ok(bia.rpc("set_target_time", { p_habit: acordar, p_time: "10:00" }));
  const h2 = (await ok(bia.rpc("my_board", { p_group: g }))).find((x) => x.id === acordar);
  assert.deepEqual([h2.target_time, h2.next_target_time], ["06:00:00", "10:00:00"]);
});

test("frequência semanal: passa da meta sem ponto extra; minutos mínimos", async () => {
  const ler = await habit(ana, { group_id: g, name: "Ler", kind: "do_check", freq: "weekly", per_week: 2, min_minutes: 60 });
  since(ler, "2026-03-01");
  assert.throws(() => logAt("2026-03-02 20:00", caio.uid, ler, { min: 30 }), /pelo menos 60/);
  for (const d of ["02", "03", "04", "09", "10"]) logAt(`2026-03-${d} 20:00`, caio.uid, ler, { min: 60 });
  const pts = (t) => sql(`select points from app.ranking_at('${t}'::timestamp at time zone '${TZ}','${ana.uid}','${g}','week') where user_id='${caio.uid}'`);
  // ranking da semana corrente: 02–04/03 tem 3 registros, só 2 pontuam
  const week1 = sql(`select sum(points) from app.ranking_at('2026-03-04 23:00'::timestamp at time zone '${TZ}','${ana.uid}','${g}','week') where user_id='${caio.uid}'`);
  assert.equal(week1, "2"); assert.equal(pts("2026-03-10 23:00"), "2");
  assert.equal(streakAt("2026-03-11 10:00", caio.uid, ler), "2/2");
  assert.equal(streakAt("2026-03-23 10:00", caio.uid, ler), "0/2");
});

test("dias específicos: folga não quebra a sequência", async () => {
  const est = await habit(ana, { group_id: g, name: "Estudar", kind: "do_check", freq: "weekdays", weekdays: [1, 3, 5] });
  since(est, "2026-03-01");
  logAt("2026-03-02 20:00", caio.uid, est); logAt("2026-03-04 20:00", caio.uid, est);
  assert.throws(() => logAt("2026-03-05 20:00", caio.uid, est), /não vale hoje/);
  assert.equal(streakAt("2026-03-06 10:00", caio.uid, est), "2/2");
  assert.equal(streakAt("2026-03-07 10:00", caio.uid, est), "0/2");
});

test("privacidade por hábito: só a sequência / só eu", async () => {
  await ok(caio.rpc("set_visibility", { p_habit: agua, p_visibility: "streak" }));
  const id = await ok(caio.rpc("log_entry", { p_habit: agua, p_status: "done" }));
  const pts = async () => (await ok(ana.rpc("ranking", { p_group: g, p_period: "week" }))).find((x) => x.user_id === caio.uid).points;
  assert.deepEqual(await ok(ana.from("entries").select("id").eq("id", id)), []);
  const before = await pts();
  assert.ok(before >= 1);
  await ok(caio.rpc("set_visibility", { p_habit: agua, p_visibility: "only_me" }));
  assert.equal(await pts(), before - 1);
  assert.ok(!(await ok(ana.rpc("habit_streaks", { p_habit: agua }))).some((x) => x.user_id === caio.uid));
  await ok(caio.rpc("set_visibility", { p_habit: agua, p_visibility: "group" }));
  assert.deepEqual(await ok(ana.from("entries").select("id").eq("id", id)), [], "registro antigo continua fora do feed");
});

test("perfil do amigo: público por padrão, respeita cada privacidade e bloqueia quem é de fora", async () => {
  const view = (c, u) => ok(c.rpc("member_profile", { p_user: u.uid }));
  const before = await view(ana, bia);
  const violao = await habit(bia, { owner_id: bia.uid, name: "Violão", kind: "do_check", timezone: TZ });
  const id = await ok(bia.rpc("log_entry", { p_habit: violao, p_status: "done", p_photo: await photo(bia), p_source: "camera" }));
  let p = await view(ana, bia);
  assert.equal(p.done, before.done + 1);
  assert.ok(p.habits.some((h) => h.name === "Violão" && h.done === 1));
  const shot = p.photos.find((x) => x.id === id);
  assert.equal((await ana.storage.from("photos").createSignedUrl(shot.photo_path, 60)).error, null);
  assert.ok((await fora.storage.from("photos").createSignedUrl(shot.photo_path, 60)).error);
  await fails(fora.rpc("member_profile", { p_user: bia.uid }), /não encontrado/);

  await ok(bia.rpc("set_visibility", { p_habit: violao, p_visibility: "streak" }));
  p = await view(ana, bia);
  assert.ok(p.habits.some((h) => h.name === "Violão") && !p.photos.some((x) => x.id === id));
  await ok(bia.rpc("set_visibility", { p_habit: violao, p_visibility: "only_me" }));
  p = await view(ana, bia);
  assert.equal(p.done, before.done);
  assert.ok(!p.habits.some((h) => h.name === "Violão") && !p.photos.some((x) => x.id === id));
  assert.ok((await view(bia, bia)).habits.some((h) => h.name === "Violão"));
  assert.equal((await ok(ana.rpc("ranking", { p_group: g, p_period: "week" }))).find((x) => x.user_id === bia.uid).points, 1, "pessoal não dá ponto");
});

test("calendário por hábito: o amigo vê os dias só quando o hábito é público, e quem é de fora não vê nada", async () => {
  const bike = await habit(bia, { owner_id: bia.uid, name: "Bike", kind: "do_check", timezone: TZ });
  await ok(bia.rpc("log_entry", { p_habit: bike, p_status: "done" }));
  const days = (c) => ok(c.from("entries").select("day,status").eq("user_id", bia.uid).eq("habit_id", bike));
  const flag = async (c) => (await ok(c.rpc("member_profile", { p_user: bia.uid }))).habits.find((h) => h.name === "Bike");
  assert.equal((await days(ana)).length, 1);
  assert.equal((await flag(ana)).calendar, true);
  assert.equal((await days(fora)).length, 0);
  await ok(bia.rpc("set_visibility", { p_habit: bike, p_visibility: "streak" }));
  assert.equal((await days(ana)).length, 0, "só a sequência: os dias somem para o amigo");
  assert.equal((await flag(ana)).calendar, false);
  assert.equal((await days(bia)).length, 1, "a própria pessoa sempre vê");
  assert.equal((await flag(bia)).calendar, true);
  await ok(bia.rpc("set_visibility", { p_habit: bike, p_visibility: "only_me" }));
  assert.equal(await flag(ana), undefined);
  assert.equal((await days(ana)).length, 0);
});

test("hábito pessoal discreto começa privado e o texto nunca aparece", async () => {
  const p = await habit(bia, { owner_id: bia.uid, name: "Segredo", kind: "avoid_discreet", points: 0, timezone: TZ });
  const seen = async () => (await ok(ana.rpc("member_profile", { p_user: bia.uid }))).habits.some((h) => h.name === "Segredo");
  assert.equal(await seen(), false);
  await fails(bia.rpc("set_visibility", { p_habit: p, p_visibility: "group" }), /só a sequência/);
  await ok(bia.rpc("set_visibility", { p_habit: p, p_visibility: "streak" }));
  const id = await ok(bia.rpc("log_entry", { p_habit: p, p_status: "slip", p_body: "texto só meu, ninguém mais lê" }));
  assert.equal(await seen(), true);
  assert.deepEqual(await ok(ana.from("entries").select("id").eq("id", id)), []);
  await fails(ana.from("habits").insert({ owner_id: bia.uid, name: "x", kind: "do_check" }));
});

test("comentários e reações; foto em uso não pode ser apagada por fora", async () => {
  const [e] = await ok(ana.from("entries").select("id,photo_path").eq("user_id", bia.uid).eq("habit_id", treino));
  await ok(ana.from("comments").insert({ entry_id: e.id, body: "Boa!" }));
  await ok(ana.from("reactions").insert({ entry_id: e.id, emoji: "💪" }));
  await fails(ana.from("reactions").insert({ entry_id: e.id, emoji: "🖕" }));
  assert.equal((await ok(bia.from("comments").select("body").eq("entry_id", e.id)))[0].body, "Boa!");
  await bia.storage.from("photos").remove([e.photo_path]);
  assert.equal((await ana.storage.from("photos").createSignedUrl(e.photo_path, 60)).error, null);
  const path = await ok(bia.rpc("delete_entry", { p_entry: e.id }));
  assert.equal(path, e.photo_path);
  const removed = await ok(bia.storage.from("photos").remove([path]));
  assert.equal(removed.length, 1);
});

test("remover membro esconde tudo e invalida o convite; admin que sai passa o posto; apagar conta", async () => {
  const { invite_code } = await ok(ana.from("groups").select("invite_code").eq("id", g).single());
  await ok(ana.rpc("remove_member", { p_group: g, p_user: caio.uid }));
  assert.deepEqual(await ok(caio.from("groups").select("id")), []);
  assert.deepEqual(await ok(ana.from("entries").select("id").eq("user_id", caio.uid)), []);
  await fails(caio.rpc("join_group", { p_code: invite_code }), /Convite não encontrado/);
  await ok(ana.rpc("leave_group", { p_group: g }));
  assert.equal((await ok(bia.from("group_members").select("role").eq("group_id", g)))[0].role, "admin");
  await ok(bia.rpc("erase_my_data"));
  const files = await ok(bia.storage.from("photos").list(bia.uid));
  const gone = await ok(bia.storage.from("photos").remove(files.map((f) => `${bia.uid}/${f.name}`)));
  assert.equal(gone.length, files.length, "todas as fotos saem junto com a conta");
  await ok(bia.rpc("delete_account"));
  assert.equal(sql(`select count(*) from auth.users where id='${bia.uid}'`), "0");
  assert.equal(sql(`select count(*) from public.groups where id='${g}'`), "0");
});
