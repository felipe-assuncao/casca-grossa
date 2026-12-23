// Aviso web push sem conteúdo, assinado com VAPID (RFC 8292). Só usa recursos padrão da web.
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const text = (o: unknown) => b64(new TextEncoder().encode(JSON.stringify(o)));

export type Vapid = { publicKey: string; privateJwk: JsonWebKey; subject: string };

export async function vapidHeader(endpoint: string, v: Vapid, now = Date.now()): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", v.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const data = `${text({ typ: "JWT", alg: "ES256" })}.${text({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject })}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(data));
  return `vapid t=${data}.${b64(sig)}, k=${v.publicKey}`;
}

/** Devolve false quando o aparelho cancelou os avisos e pode ser esquecido. */
export async function push(endpoint: string, v: Vapid): Promise<boolean> {
  const r = await fetch(endpoint, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: { authorization: await vapidHeader(endpoint, v), ttl: "3600", urgency: "normal", "content-length": "0" },
  });
  if (!r.ok && r.status !== 404 && r.status !== 410) console.error("aviso recusado", new URL(endpoint).host, r.status);
  return r.status !== 404 && r.status !== 410;
}
