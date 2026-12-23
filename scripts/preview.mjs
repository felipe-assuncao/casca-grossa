// Serve a pasta out/ como a Vercel faz (URLs limpas e os mesmos cabeçalhos). Uso: npm run preview
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const headers = Object.fromEntries(JSON.parse(readFileSync("vercel.json", "utf8")).headers[0].headers.map((h) => [h.key, h.value]));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = [path, `${path}.html`, join(path, "index.html")].map((p) => join("out", p)).find((p) => existsSync(p) && statSync(p).isFile());
  res.writeHead(file ? 200 : 404, { ...headers, "content-type": TYPES[extname(file ?? ".html")] ?? "application/octet-stream" });
  res.end(readFileSync(file ?? "out/404.html"));
}).listen(3200, () => console.log("http://localhost:3200"));
