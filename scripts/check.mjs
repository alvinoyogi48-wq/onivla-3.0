// Pemeriksaan statis: sintaks JS, tanpa inline style/handler/script (CSP), tautan aset ada, JSON-LD valid.
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let bad = 0; const fail = (m) => { bad++; console.error("✗", m); };
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...walk(join(ROOT, "public")), ...walk(join(ROOT, "src")), join(ROOT, "worker.js")];
for (const f of files.filter((f) => f.endsWith(".js"))) { try { execFileSync("node", ["--check", f], { stdio: "pipe" }); } catch (e) { fail("sintaks " + f + "\n" + e.stderr); } }
for (const f of files.filter((f) => /\.(html|tpl)$/.test(f))) {
  const s = readFileSync(f, "utf8");
  if (/\sstyle=/.test(s)) fail("inline style (diblokir CSP): " + f);
  if (/\son[a-z]+=["']/i.test(s)) fail("inline event handler: " + f);
  if (/<script(?![^>]*(src=|type="application\/ld\+json"))/.test(s)) fail("inline script: " + f);
  for (const m of s.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)) if (!existsSync(join(ROOT, "public", m[1]))) fail(`aset hilang ${m[1]} di ${f}`);
  for (const m of s.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) { try { JSON.parse(m[1]); } catch { fail("JSON-LD rusak di " + f); } }
}
// Brand: selalu "OnivLa" — tidak boleh "ONIVLA" atau "Onivla" di berkas yang di-deploy.
for (const f of files.filter((f) => /\.(html|tpl|js|css)$/.test(f))) { const m = readFileSync(f, "utf8").match(/\b(ONIVLA|Onivla)\b/); if (m) fail(`penulisan brand "${m[1]}" (harus OnivLa) di ${f}`); }
for (const f of files.filter((f) => f.endsWith(".css"))) if (/@import|url\(["']?https?:/.test(readFileSync(f, "utf8"))) fail("CSS memuat sumber eksternal: " + f);
if (readFileSync(join(ROOT, "wrangler.toml"), "utf8").includes("PASTE_YOUR_D1")) console.log("• wrangler.toml: database_id masih placeholder (isi saat deploy).");
console.log(bad ? `\n${bad} masalah` : "check OK"); process.exit(bad ? 1 : 0);
