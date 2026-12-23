// Roda a cada 5 minutos, chamada pelo pg_cron: envia os lembretes do horário e apaga arquivos vencidos.
import { createClient } from "npm:@supabase/supabase-js@2";
import { push, type Vapid } from "./push.ts";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Falta configurar ${k}`);
  return v;
};
const same = (a: string, b: string) => {
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  return diff === 0;
};

Deno.serve(async (req) => {
  if (!same(req.headers.get("x-rotina") ?? "", env("ROTINA_SECRET"))) return new Response("não autorizado", { status: 401 });
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const vapid: Vapid = { publicKey: env("VAPID_PUBLIC"), privateJwk: JSON.parse(env("VAPID_PRIVATE_JWK")), subject: env("APP_URL") };

  const due = await db.rpc("claim_reminders");
  if (due.error) throw due.error;
  const endpoints = due.data as string[];
  const alive = await Promise.all(endpoints.map((e) => push(e, vapid).catch((err) => { console.error("falha no envio", String(err)); return true; })));
  const gone = endpoints.filter((_, i) => !alive[i]);
  if (gone.length) await db.rpc("drop_devices", { p_endpoints: gone });

  const old = await db.rpc("expired_files");
  if (old.error) throw old.error;
  let removed = 0;
  for (const bucket of ["videos", "photos"]) {
    const paths = (old.data as { bucket: string; path: string }[]).filter((f) => f.bucket === bucket).map((f) => f.path);
    if (paths.length) removed += (await db.storage.from(bucket).remove(paths)).data?.length ?? 0;
  }
  return Response.json({ avisos: endpoints.length, apagados: removed });
});
