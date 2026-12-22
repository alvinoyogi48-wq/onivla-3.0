import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cariFrasa, susunEpisode, episodeUntuk } from "../video/tools/episode.mjs";

const AKAR = path.join(import.meta.dirname, "../video/episode");
const kata = (t, d = 0.4) => t.split(/\s+/).map((w, i) => ({ w, s: i * d, e: (i + 1) * d }));

test("frasa dicari tanpa peduli huruf besar dan tanda baca", () => {
  const w = kata("Tahun dua ribu, Agung Sedayu: membeli.");
  assert.equal(cariFrasa(w, "agung sedayu"), 3);
  assert.equal(cariFrasa(w, "agung sedayu", 4), -1);
  assert.equal(cariFrasa(w, ""), -1);
});

test("klip mengikuti saat katanya diucapkan dan menutup seluruh video", () => {
  const ep = { segs: [{ ep: "a", mulai: "satu" }, { ep: "b", mulai: "empat", ev: ["x"] }], peristiwa: { x: { saat: "lima" } } };
  const r = susunEpisode(ep, kata("satu dua tiga empat lima enam", 1), 180);
  assert.deepEqual(r.segs.map((s) => [s.a, s.b]), [[0, 86], [87, 179]]);
  assert.equal(r.peristiwa.x, 120);
  assert.ok(Math.abs(r.segs[1].ev[0] - 33 / 92) < 0.01);
  assert.equal(susunEpisode(ep, kata("satu dua tiga"), 90), null, "naskah berubah: kembali ke adegan bawaan");
});

test("tanpa episode atau id aneh: null", () => {
  assert.equal(episodeUntuk(AKAR, "tidak-ada", [], 10), null);
  assert.equal(episodeUntuk(AKAR, "../web", [], 10), null);
});

test("setiap episode punya adegan.js lengkap dan frasa berurutan", async () => {
  const wajib = Object.keys(await import("../video/web/episode-kosong.js"));
  for (const id of fs.readdirSync(AKAR)) {
    const ep = JSON.parse(fs.readFileSync(path.join(AKAR, id, "episode.json"), "utf8")), js = fs.readFileSync(path.join(AKAR, id, "adegan.js"), "utf8");
    for (const f of wajib) assert.match(js, new RegExp(`export (const|function) ${f}\\b`), `${id}: ${f}`);
    for (const s of ep.segs) { assert.ok(s.ep && s.kind && s.mulai && s.line, `${id}: klip lengkap`); for (const e of s.ev || []) assert.ok(ep.peristiwa[e], `${id}: peristiwa ${e}`); }
  }
});
