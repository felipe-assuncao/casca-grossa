// Vídeo do dia, resumo da semana e lembrete. Uso: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cleanup, fails, habit, ok, person, photo, sql, TZ, visitor } from "./helpers.mjs";

let ana, bia, fora, g, agua;
const people = [];
const video = async (c, type = "video/mp4") => {
  const path = `${c.uid}/${crypto.randomUUID()}.mp4`;
  await ok(c.storage.from("videos").upload(path, Buffer.from("video de teste"), { contentType: type }));
  return path;
};
const points = async (c, uid) => (await ok(c.rpc("ranking", { p_group: g, p_period: "week" }))).find((r) => r.user_id === uid).points;
const at = (t) => `'${t}'::timestamp at time zone '${TZ}'`;

before(async () => {
  [ana, bia, fora] = await Promise.all(["DiaAna", "DiaBia", "DiaFora"].map(person));
  people.push(ana, bia, fora);
  g = await ok(ana.rpc("create_group", { p_name: "Dia", p_timezone: TZ, p_challenge: "D", p_starts: "2020-01-01", p_ends: "2099-12-31" }));
  agua = await habit(ana, { group_id: g, name: "Água", kind: "do_check" });
  const { invite_code } = await ok(ana.from("groups").select("invite_code").eq("id", g).single());
  await ok(bia.rpc("join_group", { p_code: invite_code }));
});
after(async () => {
  for (const p of people) {
    sql(`delete from public.day_videos where user_id='${p.uid}'`);
    const { data } = await p.storage.from("videos").list(p.uid);
    if (data?.length) await p.storage.from("videos").remove(data.map((f) => `${p.uid}/${f.name}`));
  }
  await cleanup(people, [g]);
});

test("vídeo do dia: um por dia, vale 1 ponto, só o grupo vê, e apagar desfaz", async () => {
  const v = await video(bia);
  await fails(fora.rpc("post_video", { p_group: g, p_path: v }), /não está neste grupo/);
  await fails(ana.rpc("post_video", { p_group: g, p_path: v }), /não chegou/);
  const id = await ok(bia.rpc("post_video", { p_group: g, p_path: v }));
  await fails(bia.rpc("post_video", { p_group: g, p_path: v }), /não chegou/);
  await fails(bia.rpc("post_video", { p_group: g, p_path: await video(bia) }), /já postou/);
  assert.equal(await points(ana, bia.uid), 1);
  assert.equal((await ana.storage.from("videos").createSignedUrl(v, 60)).error, null);
  for (const c of [fora, visitor()]) assert.ok((await c.storage.from("videos").createSignedUrl(v, 60)).error);
  assert.deepEqual(await ok(fora.from("day_videos").select("id")), []);
  await bia.storage.from("videos").remove([v]);
  assert.equal((await ana.storage.from("videos").createSignedUrl(v, 60)).error, null, "vídeo publicado não sai por fora");
  await fails(ana.rpc("delete_video", { p_video: id }), /não encontrado/);
  await fails(bia.from("day_videos").insert({ user_id: bia.uid, group_id: g, day: "2026-01-01", points: 9 }));
  assert.equal(await ok(bia.rpc("delete_video", { p_video: id })), v);
  assert.equal(await points(ana, bia.uid), 0);
});

test("depois de 7 dias o vídeo some e o ponto fica; envio perdido entra na limpeza e foto em uso não", async () => {
  const v = await video(ana), usada = await photo(ana), perdida = await photo(ana);
  const id = await ok(ana.rpc("post_video", { p_group: g, p_path: v }));
  await ok(ana.rpc("log_entry", { p_habit: agua, p_status: "done", p_photo: usada, p_source: "camera" }));
  sql(`update public.day_videos set created_at = now() - interval '8 days' where id='${id}';
       update storage.objects set created_at = now() - interval '8 days' where name in ('${v}','${usada}','${perdida}')`);
  assert.ok((await bia.storage.from("videos").createSignedUrl(v, 60)).error, "já não abre antes mesmo da limpeza");
  assert.deepEqual(await ok(bia.from("day_videos").select("id").eq("id", id)), []);
  const saem = sql("select path from public.expired_files()").split("\n");
  assert.ok(saem.includes(v) && saem.includes(perdida));
  assert.ok(!saem.includes(usada));
  assert.equal(await points(bia, ana.uid), 2, "1 da água e 1 do vídeo");
});

test("resumo da semana usa a semana passada e não expõe hábito discreto", async () => {
  const porn = await habit(ana, { group_id: g, name: "Discreto", kind: "avoid_discreet", points: 0 });
  await ok(bia.rpc("join_habit", { p_habit: porn }));
  sql(`update public.habit_participants set started_at='2026-11-01' where habit_id in ('${porn}','${agua}')`);
  for (const d of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"])
    sql(`select app.log_entry_at(${at(`${d} 10:00`)}, '${bia.uid}', '${agua}', null, 'done', null, null, null, null)`);
  const r = JSON.parse(sql(`select app.week_recap_at(${at("2026-12-21 08:00")}, '${ana.uid}', '${g}')`));
  assert.deepEqual([r.from, r.to], ["2026-12-14", "2026-12-20"]);
  assert.equal(r.rows[0].nickname, "DiaBia");
  assert.equal(r.rows[0].points, 7);
  assert.deepEqual(r.streak, { nickname: "DiaBia", habit: "Água", days: 7 });
  await fails(fora.rpc("week_recap", { p_group: g }), /não está neste grupo/);
});

test("lembrete: só no horário, uma vez por dia, e só se falta algo", async () => {
  const ep = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`;
  const claim = (t) => sql(`select x from app.claim_reminders_at(${at(t)}) x where x='${ep}'`);
  await fails(bia.rpc("set_reminder", { p_at: "20:00", p_timezone: TZ, p_endpoint: "https://malandro.example.com/x" }), /não aceita avisos/);
  await fails(bia.rpc("set_reminder", { p_at: "20:00", p_timezone: TZ, p_endpoint: "https://fcm.googleapis.com.example.com/x" }), /não aceita avisos/);
  await fails(bia.rpc("set_reminder", { p_at: "02:00", p_timezone: TZ, p_endpoint: ep }), /entre 5h e 23h/);
  assert.equal(await ok(bia.rpc("my_reminder")), null, "desligado por padrão");
  await ok(bia.rpc("set_reminder", { p_at: "20:00", p_timezone: TZ, p_endpoint: ep }));
  assert.equal(claim("2027-01-04 19:55"), "");
  assert.equal(claim("2027-01-04 20:05"), ep);
  assert.equal(claim("2027-01-04 20:10"), "", "não repete");
  sql(`select app.log_entry_at(${at("2027-01-05 10:00")}, '${bia.uid}', '${agua}', null, 'done', null, null, null, null)`);
  assert.equal(claim("2027-01-05 20:05"), "", "dia vencido não recebe aviso");
  await ok(bia.rpc("set_reminder", { p_at: null, p_timezone: null, p_endpoint: null }));
  assert.equal(sql(`select count(*) from public.push_devices where user_id='${bia.uid}'`), "0");
  for (const fn of ["claim_reminders", "expired_files"]) await fails(bia.rpc(fn));
  for (const t of ["reminders", "push_devices"]) assert.ok((await bia.from(t).select("*")).error);
});
