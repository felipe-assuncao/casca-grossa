// Cria um grupo de demonstração no Supabase LOCAL, com três amigos fictícios e histórico.
// Uso: npm run demo   (pode rodar de novo: apaga a demonstração anterior e refaz)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const env = Object.fromEntries(readFileSync(new URL("../.env.local", import.meta.url), "utf8")
  .split("\n").filter((l) => l.includes("=")).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error("A demonstração só roda no banco local.");

// Contas de teste, válidas só no banco local.
const PASSWORD = readFileSync(new URL("../.env.development", import.meta.url), "utf8").match(/NEXT_PUBLIC_DEMO_PASSWORD=(.+)/)[1].trim();
const PEOPLE = [["leo@demo.local", "Léo"], ["nina@demo.local", "Nina"], ["rafa@demo.local", "Rafa"]];

const sql = (q) => execFileSync("docker", ["exec", "-i", "supabase_db_ta-pago", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], { input: q, encoding: "utf8" }).trim();
const ok = async (q) => { const { data, error } = await q; if (error) throw error; return data; };

// só apaga grupos em que todo mundo é da demonstração
sql(`delete from public.groups g where exists (select 1 from public.group_members m where m.group_id=g.id)
       and not exists (select 1 from public.group_members m join auth.users u on u.id=m.user_id where m.group_id=g.id and u.email not like '%@demo.local');
     delete from auth.users where email like '%@demo.local';`);

const people = [];
for (const [email, nickname] of PEOPLE) {
  const c = createClient(url, env.NEXT_PUBLIC_SUPABASE_KEY, { auth: { persistSession: false } });
  const { user } = await ok(c.auth.signUp({ email, password: PASSWORD, options: { data: { name: `${nickname} (teste)`, nickname } } }));
  people.push({ c, id: user.id, nickname });
}
const [leo, nina, rafa] = people;
const day = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() - n * 864e5));

const g = await ok(leo.c.rpc("create_group", { p_name: "Galera do teste", p_timezone: "America/Sao_Paulo", p_challenge: "Dezembro sem desculpa", p_starts: day(20), p_ends: day(-25), p_stake: "100 flexões em vídeo" }));
const add = (h) => ok(leo.c.from("habits").insert({ group_id: g, ...h }).select("id").single()).then((r) => r.id);
const treino = await add({ name: "Treinar", icon: "🏋️", kind: "do_photo", freq: "weekly", per_week: 4 });
const acordar = await add({ name: "Acordar cedo", icon: "⏰", kind: "do_photo", has_time_target: true });
const ler = await add({ name: "Ler 1h", icon: "📚", kind: "do_photo", min_minutes: 60 });
const doce = await add({ name: "Não comer doces", icon: "🍬", kind: "avoid_photo" });
const porn = await add({ name: "Não ver pornografia", icon: "🛡️", kind: "avoid_discreet", points: 0 });
const agua = await add({ name: "Beber água", icon: "💧", kind: "do_check" });
const { invite_code } = await ok(leo.c.from("groups").select("invite_code").eq("id", g).single());
for (const p of [nina, rafa]) await ok(p.c.rpc("join_group", { p_code: invite_code }));
for (const p of people) { await ok(p.c.rpc("join_habit", { p_habit: porn })); await ok(p.c.rpc("set_target_time", { p_habit: acordar, p_time: "06:30" })); }
sql(`update public.habit_participants p set started_at = now() - interval '20 days' from public.habits h where h.id = p.habit_id and h.group_id = '${g}';
     update public.group_members set joined_at = joined_at - interval '20 days' where group_id='${g}';`);

async function picture(p, label, a, b) {
  const jpg = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1000"><defs><linearGradient id="g" x2="0.4" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="900" height="1000" fill="url(#g)"/><text x="450" y="500" fill="#fff" font-family="Helvetica" font-weight="700" font-size="64" text-anchor="middle">${label}</text><text x="450" y="570" fill="#fff" font-family="Helvetica" font-size="34" text-anchor="middle">foto de teste</text></svg>`)).jpeg().toBuffer();
  const path = `${p.id}/${crypto.randomUUID()}.jpg`;
  await ok(p.c.storage.from("photos").upload(path, jpg, { contentType: "image/jpeg" }));
  return path;
}
const rows = [];
const put = (p, h, kind, n, o = {}) => rows.push(`('${h}','${p.id}','${g}','${kind}','${day(n)}','${o.status ?? "done"}','group',${o.status === "slip" ? 0 : 1},${o.body ? `'${o.body}'` : "null"},${o.photo ? `'${o.photo}','camera'` : "null,null"},${o.min ?? "null"},${o.was ?? "null"},least(now() - interval '${n * 24 + (o.h ?? 0)} hours', now()))`);
const skip = { [leo.id]: 5, [nina.id]: 9, [rafa.id]: 3 };
for (const p of people) for (let n = 19; n >= 1; n--) {
  const miss = (n + skip[p.id]) % skip[p.id] === 0;
  if (n > 2 && !miss) { put(p, ler, "do_photo", n, { min: 60 }); if (n % 2) put(p, treino, "do_photo", n); }
  if (!miss) put(p, agua, "do_check", n, { h: 2 });
  if (p !== rafa || n !== 6) put(p, doce, "avoid_photo", n, { h: 3 });
}
put(rafa, doce, "avoid_photo", 6, { status: "slip", was: 13, body: "Aniversário da minha vó, não resisti ao brigadeiro", photo: await picture(rafa, "Brigadeiro", "#6b3a2a", "#24120c") });
put(rafa, porn, "avoid_discreet", 2, { status: "slip", was: 18, body: "Fiquei sem sono e peguei o celular na cama. Hoje ele vai dormir na sala." });
put(nina, treino, "do_photo", 0, { photo: await picture(nina, "Treino de perna", "#1f6f78", "#0c2b3a"), body: "Perna. Amanhã não ando.", h: 1 });
put(leo, ler, "do_photo", 0, { photo: await picture(leo, "Capítulo 7", "#8a5a2b", "#33200f"), min: 75 });
sql(`insert into public.entries (habit_id,user_id,group_id,kind,day,status,visibility,points,body,photo_path,photo_source,minutes,streak_days,created_at) values ${rows.join(",")};
     update public.habit_participants set best_days = 18 where habit_id='${porn}' and user_id='${rafa.id}';
     insert into public.comments (entry_id,user_id,body) select id,'${nina.id}','Tamo junto. Boa ideia deixar na sala.' from public.entries where habit_id='${porn}' and user_id='${rafa.id}';
     insert into public.reactions (entry_id,user_id,emoji) select id,u,'💪' from public.entries, unnest(array['${nina.id}','${leo.id}']::uuid[]) u where habit_id='${porn}' and user_id='${rafa.id}';`);

console.log(`Pronto. Convite: http://localhost:3100/convite?c=${invite_code}`);
console.log(`Contas de teste: ${PEOPLE.map((p) => p[0]).join(", ")} (entre pelos botões da tela de login)`);
