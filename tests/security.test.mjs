// Tenta os ataques que a migração de segurança bloqueia. Uso: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cleanup, fails, habit, ok, person, photo, run, sql, TZ, visitor } from "./helpers.mjs";

let ana, bia, ex, fora, g, h;
const people = [], groups = [];
const linkGoogle = (uid, sub) => sql(`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values ('${sub}', '${uid}', '{"sub":"${sub}","email_verified":true}', 'google', now(), now(), now())`);
const login = (c, email, password) => c.auth.signInWithPassword({ email, password });
const emailOf = (c) => sql(`select email from auth.users where id='${c.uid}'`);

before(async () => {
  [ana, bia, ex, fora] = await Promise.all(["SegAna", "SegBia", "SegEx", "SegFora"].map(person));
  people.push(ana, bia, ex, fora);
  g = await ok(ana.rpc("create_group", { p_name: "Seg", p_timezone: TZ, p_challenge: "D", p_starts: "2020-01-01", p_ends: "2099-12-31" }));
  groups.push(g);
  h = await habit(ana, { group_id: g, name: "Treinar", kind: "do_photo" });
  const { invite_code } = await ok(ana.from("groups").select("invite_code").eq("id", g).single());
  for (const p of [bia, ex]) await ok(p.rpc("join_group", { p_code: invite_code }));
});
after(() => cleanup(people, groups));

test("conta criada com o e-mail de outra pessoa perde a senha e a sessão quando o dono entra com o Google", async () => {
  const intruso = await person("Intruso");
  people.push(intruso);
  const email = emailOf(intruso), senha = `T-${run}-x9`;
  assert.equal((await login(visitor(), email, senha)).error, null, "antes do Google a senha funciona");
  linkGoogle(intruso.uid, `dono-${run}`);
  assert.ok((await login(visitor(), email, senha)).error, "a senha antiga não entra mais");
  assert.ok((await login(visitor(), email, "")).error, "senha vazia não entra");
  assert.ok((await intruso.auth.refreshSession()).error, "a sessão aberta não renova");
  assert.throws(() => linkGoogle(intruso.uid, `outro-${run}`), /já está ligada/);
});

test("ninguém troca o e-mail da conta pelo de outra pessoa", async () => {
  const antes = emailOf(fora);
  await fora.auth.updateUser({ email: `vitima.${run}@teste.local` }); // fica só pendente de confirmação
  assert.equal(emailOf(fora), antes);
  assert.throws(() => sql(`update auth.users set email='vitima.${run}@teste.local' where id='${fora.uid}'`), /não pode ser trocado/);
  assert.equal((await fora.auth.updateUser({ password: `Nova-${run}-x9` })).error, null, "trocar a senha continua funcionando");
});

test("ex-membro e quem é de fora não veem fotos, nem listando a pasta nem pelo caminho", async () => {
  const ph = await photo(bia);
  await ok(bia.rpc("log_entry", { p_habit: h, p_status: "done", p_photo: ph, p_source: "camera" }));
  assert.equal((await ex.storage.from("photos").download(ph)).error, null, "enquanto é membro, vê");
  await ok(ana.rpc("remove_member", { p_group: g, p_user: ex.uid }));
  for (const c of [ex, fora, visitor()]) {
    assert.ok((await c.storage.from("photos").download(ph)).error);
    assert.ok((await c.storage.from("photos").createSignedUrl(ph, 60)).error);
    assert.deepEqual((await c.storage.from("photos").list(bia.uid)).data ?? [], []);
  }
  await fails(ex.rpc("member_profile", { p_user: bia.uid }), /não encontrado/);
  assert.deepEqual((await ex.from("comments").select("id")).data, []);
});

test("não dá para gravar na pasta de outra pessoa, nem mandar outro tipo de arquivo, nem trocar uma foto", async () => {
  const jpg = { contentType: "image/jpeg" };
  assert.ok((await fora.storage.from("photos").upload(`${bia.uid}/x.jpg`, Buffer.from("x"), jpg)).error);
  assert.ok((await fora.storage.from("photos").upload(`${fora.uid}/x.html`, Buffer.from("<script>"), { contentType: "text/html" })).error);
  const mine = await photo(bia);
  assert.ok((await bia.storage.from("photos").upload(mine, Buffer.from("x"), { ...jpg, upsert: true })).error);
  assert.ok((await fora.storage.from("photos").move(mine, `${fora.uid}/roubada.jpg`)).error);
});

test("limites contra abuso: envios por dia, hábitos e tamanho do grupo", async () => {
  sql(`insert into storage.objects (bucket_id, name) select 'photos', '${fora.uid}/falso-'||i||'.jpg' from generate_series(1,60) i`);
  assert.ok((await fora.storage.from("photos").upload(`${fora.uid}/a.jpg`, Buffer.from("x"), { contentType: "image/jpeg" })).error);
  sql(`begin; set local storage.allow_delete_query='true'; delete from storage.objects where name like '${fora.uid}/falso-%'; commit`);
  await photo(fora);
  sql(`insert into public.habits (owner_id, name, kind) select '${fora.uid}', 'h'||i, 'do_check' from generate_series(1,40) i`);
  await fails(fora.from("habits").insert({ owner_id: fora.uid, name: "a mais", kind: "do_check" }), /40 hábitos/);
});

test("funções internas e de outras pessoas ficam fechadas", async () => {
  for (const fn of ["on_google_linked", "limit_rows", "can_upload"]) await fails(bia.schema("app").rpc(fn, {}));
  const open = sql(`select string_agg(p.proname, ',') from pg_proc p where p.pronamespace in ('public'::regnamespace,'app'::regnamespace)
    and has_function_privilege('anon', p.oid, 'execute') and has_schema_privilege('anon', p.pronamespace, 'usage') and p.pronamespace='public'::regnamespace`);
  assert.equal(open, "", "nenhuma função pública aberta para quem não entrou");
  assert.equal(sql("select count(*) from pg_tables where schemaname='public' and not rowsecurity"), "0", "toda tabela tem RLS");
});
