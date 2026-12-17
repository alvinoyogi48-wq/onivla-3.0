// Posting otomatis kartu berita OnivLa ke Halaman Facebook (dijalankan GitHub Actions, workflow "Kartu Facebook OnivLa").
// 1) minta kartu yang lolos masa tinjau 24 jam + cek angka ke situs, 2) gambar dengan penggambar yang sama dengan admin
// (public/assets/kartu.js) di Chromium, 3) posting foto + keterangan, 4) laporkan post_id atau galat ke situs.
// Kunci hanya dari environment: ONIVLA_SITE, ONIVLA_ADMIN_TOKEN, FB_PAGE_ID, FB_PAGE_TOKEN. KARTU_UJI=1: gambar saja, tanpa posting.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fbPhoto } from './tools/facebook.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PUB = path.join(HERE, '..', 'public');
const SITE = String(process.env.ONIVLA_SITE || '').replace(/\/+$/, ''), TOKEN = process.env.ONIVLA_ADMIN_TOKEN || '';
const log = (...a) => console.log('[kartu]', ...a);
const api = async (p, body) => {
  const r = await fetch(SITE + p, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', 'user-agent': 'onivla-kartu' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(`${p}: ${j.error || 'HTTP ' + r.status}`); return j.data;
};

/** Gambar kartu jadi JPEG (Buffer) dengan public/assets/kartu.js. */
export async function drawCard(item) {
  const { chromium } = await import('playwright');
  const b = await chromium.launch();
  try {
    const p = await b.newPage();
    await p.route('http://kartu.local/**', (r) => {
      const u = new URL(r.request().url());
      if (u.pathname === '/') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><canvas id="c"></canvas><script src="/assets/kartu.js"></script>' });
      const f = path.join(PUB, path.normalize(u.pathname).replace(/^([/\\])+/, ''));
      if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
      return r.fulfill({ path: f });
    });
    await p.goto('http://kartu.local/');
    const url = await p.evaluate(async (it) => { const c = document.getElementById('c'); await window.OnivLaKartu.draw(c, it); return window.OnivLaKartu.toJpeg(c); }, item);
    return Buffer.from(url.split(',')[1], 'base64');
  } finally { await b.close(); }
}

async function main() {
  if (!SITE || !TOKEN) throw new Error('ONIVLA_SITE dan ONIVLA_ADMIN_TOKEN wajib diisi');
  const { item, reason } = await api('/api/admin/facebook/kartu/next');
  if (!item) { log('tidak ada yang diposting:', reason); return; }
  log('kartu:', item.id, item.judul);
  const jpeg = await drawCard(item);
  fs.writeFileSync(path.join(HERE, 'kartu-terakhir.jpg'), jpeg);
  if (process.env.KARTU_UJI === '1') { log('mode uji: gambar disimpan di video/kartu-terakhir.jpg, tidak diposting'); return; }
  try {
    const post_id = await fbPhoto(jpeg, item.post_caption);
    await api('/api/admin/facebook/kartu/done', { id: item.id, post_id });
    log('terposting:', post_id);
  } catch (e) {
    await api('/api/admin/facebook/kartu/done', { id: item.id, error: String(e.message || e) }).catch(() => {});
    throw e;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('[kartu] gagal:', e.message || e); process.exit(1); });
