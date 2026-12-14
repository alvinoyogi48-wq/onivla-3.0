// Server pratinjau lokal (D1/R2 simulasi). Pakai: npm run preview [-- --fixtures] [--port=8787]
// Bukan pengganti `wrangler dev` — hanya untuk melihat tampilan tanpa akun Cloudflare.
import http from "node:http";
import { createEnv, call, bearer, workerFirst, createAssets, TOKEN } from "../test/harness.mjs";
import { loadFixtures } from "../test/fixtures.mjs";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const args = process.argv.slice(2);
const port = Number((args.find((a) => a.startsWith("--port=")) || "--port=8787").split("=")[1]);
const env = createEnv();
if (args.includes("--fixtures")) { await loadFixtures(env, call, bearer); console.log("Fixture UJI dimuat (bukan data produksi)."); }
const headersFile = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
const globalHeaders = Object.fromEntries(headersFile.split("\n\n")[0].split("\n").slice(1).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const assets = createAssets();

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  headers.set("cf-connecting-ip", req.socket.remoteAddress || "127.0.0.1");
  const r = new Request(url, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body });
  let out = workerFirst(url.pathname) ? await worker.fetch(r, env) : await assets.fetch(r);
  if (!workerFirst(url.pathname)) { out = new Response(out.body, out); for (const [k, v] of Object.entries(globalHeaders)) out.headers.set(k, v); }
  const h = {}; out.headers.forEach((v, k) => (h[k] = v));
  const sc = out.headers.getSetCookie?.(); if (sc && sc.length) h["set-cookie"] = sc;
  res.writeHead(out.status, h);
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(port, () => console.log(`Pratinjau: http://localhost:${port}  (token admin uji: ${TOKEN})`));
