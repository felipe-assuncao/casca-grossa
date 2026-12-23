// Roda depois do build: escreve em cada página uma política que só aceita os scripts que nós geramos.
// Scripts embutidos entram pelo hash, então não precisa de 'unsafe-inline'.
import { createHash } from "node:crypto";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error: console.error });
const api = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
const pages = globSync("out/**/*.html");
for (const page of pages) {
  const html = readFileSync(page, "utf8").replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "");
  const hashes = new Set([...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`));
  const policy = [
    "default-src 'none'",
    `script-src 'self' ${[...hashes].join(" ")}`,
    "style-src 'self' 'unsafe-inline'", // o React escreve tamanhos em style=""
    `img-src 'self' blob: data: ${api}`,
    `media-src 'self' blob: ${api}`,
    `connect-src 'self' ${api}`,
    "font-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
  if (!html.includes("<head>")) throw new Error(`${page} sem <head>`);
  writeFileSync(page, html.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`));
}
console.log(`CSP escrita em ${pages.length} páginas.`);
