import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bajuUntuk, pasangBaju, DAFTAR_BAJU } from "../video/tools/baju.mjs";

test("baju Alvino mengikuti tempat dan isi kalimat", () => {
  const b = (kind, line, tema) => bajuUntuk({ kind, line }, tema);
  assert.equal(b("info", "Pabriknya memproduksi kaleng di Tangerang."), "pabrik");
  assert.equal(b("info", "Agung Sedayu membeli 80 persen sahamnya."), "kantor");
  assert.equal(b("info", "Bisnisnya jadi properti."), "proyek");
  assert.equal(b("tambang", "Produksinya naik.", "tambang"), "tambang", "tempat didahulukan dari kata");
  assert.equal(b("info", "Barista meracik kopi.", "pangan"), "kedai");
  assert.equal(b("sejarah", "Berdiri tahun 1970."), "jadul");
  assert.equal(b("nama", "Kini bernama X."), "batik");
  assert.equal(b("info", "Terus tumbuh.", "bank"), "kantor", "tanpa kata kunci: tema perusahaan");
  assert.equal(b("info", "Terus tumbuh."), "jaket");
  assert.equal(b("info", "Bank ini melayani nasabah."), "kantor");
  assert.equal(b("info", "Omzetnya bersahaja."), "jaket", "potongan kata tidak dihitung");
});

test("pembuka dan penutup memakai jaket khas; pilihan manual didahulukan", () => {
  const s = pasangBaju([{ kind: "hook", line: "Pabrik kaleng" }, { kind: "info", line: "Saham", baju: "santai" }, { kind: "info", baju: "ngawur" }, { kind: "penutup", line: "Bank" }], "kota");
  assert.deepEqual(s.map((x) => x.baju), ["jaket", "santai", "jaket", "jaket"]);
});

test("setiap baju di daftar punya gambarnya", () => {
  const js = fs.readFileSync(new URL("../video/web/tokoh.js", import.meta.url), "utf8");
  for (const k of DAFTAR_BAJU) assert.ok(k === "jaket" ? js.includes('"alvino:jaket"') : new RegExp(`^  ${k}: \\{ tunic`, "m").test(js) && js.includes(`case "${k}"`), k);
});
