// Ajudas dos testes. Só funcionam no Supabase local.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

export const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n").filter((l) => l.includes("=")).map((l) => l.split(/=(.*)/s).slice(0, 2)),
);
export const url = env.NEXT_PUBLIC_SUPABASE_URL;
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):/, "os testes só rodam no banco local");

export const TZ = "America/Sao_Paulo";
export const JPG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z", "base64");
export const run = Date.now().toString(36);

export function sql(q) {
  try {
    return execFileSync("docker", ["exec", "-i", "supabase_db_ta-pago", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"],
      { input: q, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  } catch (e) { throw new Error(e.stderr); }
}
export async function person(nick) {
  const c = createClient(url, env.NEXT_PUBLIC_SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signUp({ email: `${nick}.${run}@teste.local`, password: `T-${run}-x9`, options: { data: { name: nick, nickname: nick } } });
  assert.ifError(error);
  c.uid = data.user.id;
  return c;
}
export const ok = async (q) => { const { data, error } = await q; assert.equal(error, null, error?.message); return data; };
export const fails = async (q, re) => { const { error } = await q; assert.ok(error, "deveria ter falhado"); if (re) assert.match(error.message, re); };
export async function photo(c) {
  const path = `${c.uid}/${crypto.randomUUID()}.jpg`;
  await ok(c.storage.from("photos").upload(path, JPG, { contentType: "image/jpeg" }));
  return path;
}
export const habit = (c, h) => ok(c.from("habits").insert(h).select("id").single()).then((r) => r.id);
export const visitor = () => createClient(url, env.NEXT_PUBLIC_SUPABASE_KEY, { auth: { persistSession: false } });

/** Apaga as pessoas de teste, com fotos e grupos. */
export async function cleanup(people, groups = []) {
  for (const p of people) {
    sql(`delete from public.entries where user_id='${p.uid}'; update public.profiles set avatar_path=null where id='${p.uid}'`);
    const { data } = await p.storage.from("photos").list(p.uid);
    if (data?.length) await p.storage.from("photos").remove(data.map((f) => `${p.uid}/${f.name}`));
  }
  for (const p of people) sql(`delete from auth.users where id='${p.uid}'`);
  for (const g of groups) sql(`delete from public.groups where id='${g}'`);
}
