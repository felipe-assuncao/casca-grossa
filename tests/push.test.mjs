// Confere a assinatura do aviso e o tratamento de aparelho que cancelou.
import { test } from "node:test";
import assert from "node:assert/strict";
import { push, vapidHeader } from "../supabase/functions/rotina/push.ts";

test("aviso: assinatura VAPID válida para o servidor certo, sem conteúdo, e 410 descarta o aparelho", async (t) => {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = Buffer.from(await crypto.subtle.exportKey("raw", k.publicKey)).toString("base64url");
  const v = { publicKey, privateJwk: await crypto.subtle.exportKey("jwk", k.privateKey), subject: "https://exemplo.com" };
  const url = "https://fcm.googleapis.com/fcm/send/abc";
  const [, h, p, s, key] = (await vapidHeader(url, v)).match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.equal(key, publicKey);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k.publicKey, Buffer.from(s, "base64url"), Buffer.from(`${h}.${p}`)));
  const claims = JSON.parse(Buffer.from(p, "base64url"));
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.ok(claims.exp * 1000 - Date.now() < 24 * 3600e3);
  for (const [status, keep] of [[201, true], [500, true], [410, false], [404, false]]) {
    t.mock.method(globalThis, "fetch", async (_u, o) => { assert.equal(o.body, undefined); return new Response(null, { status }); });
    t.mock.method(console, "error", () => undefined);
    assert.equal(await push(url, v), keep);
  }
});
