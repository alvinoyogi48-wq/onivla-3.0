// Pipa video otomatis OnivLa (dijalankan GitHub Actions, lihat .github/workflows/video.yml):
// 1. minta pekerjaan ke Worker (/api/admin/kantor/video/next)  2. unduh audio narasi  3. timing kata
// 4. pilih adegan per kalimat → web/job.json  5. render frame (Chromium, paralel)  6. musik + SFX + mix
// 7. subtitle + encode MP4 + thumbnail berjudul  8. unggah ke YouTube (OAuth refresh token)  9. lapor ke Worker.
// Kunci hanya dari environment (GitHub Secrets): ONIVLA_ADMIN_TOKEN, YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN.
// Opsi: JOB_ID=<id naskah> (paksa satu naskah), NO_UPLOAD=1 (render saja, tidak mengunggah dan tidak melapor),
//       JOB_FILE=<path job.json> (uji lokal tanpa Worker; butuh AUDIO_FILE).
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { displayWords } from './tools/display.mjs';
import { temaOf } from './tools/tema.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname), WEB = path.join(HERE, 'web'), TOOLS = path.join(HERE, 'tools');
const WORK = path.resolve(process.env.WORK_DIR || path.join(HERE, 'work')), FR = path.join(WORK, 'frames');
const SITE = String(process.env.ONIVLA_SITE || '').replace(/\/+$/, ''), TOKEN = process.env.ONIVLA_ADMIN_TOKEN || '';
const NO_UPLOAD = process.env.NO_UPLOAD === '1';
const SCALE = Math.min(1, Math.max(0.4, Number(process.env.RENDER_SCALE) || 1)); // <1: render lebih kecil lalu diperbesar ffmpeg (lebih cepat)
const BENCH = Math.max(0, Number(process.env.BENCH) || 0); // uji kecepatan: render N frame contoh, cek token YouTube, tanpa unggah
const log = (...a) => console.log('[video]', ...a);
const sh = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26, ...opt }).toString();
const api = async (p, body) => {
  const r = await fetch(SITE + p, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', 'user-agent': 'onivla-video' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(`${p}: ${j.error || 'HTTP ' + r.status}`); return j.data;
};

// ---------- pilih adegan dari isi kalimat ----------
const COUNTRIES = ['Australia', 'Asia', 'Eropa', 'Afrika', 'Amerika', 'Timur Tengah', 'Jepang', 'Tiongkok', 'China', 'Korea', 'India', 'Malaysia', 'Singapura', 'Thailand', 'Vietnam', 'Filipina', 'Arab Saudi', 'Nigeria', 'Mesir', 'Belanda', 'Inggris', 'Jerman', 'Turki'];
const NUMW = /^(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|seratus|seribu|sejuta|semiliar|setengah|\d+)$/;
export function planSegments(job, words, frames) {
  const paras = job.narration.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const lines = job.lines.length === paras.length ? job.lines : paras;
  const counts = paras.map((p) => p.split(/\s+/).filter(Boolean).length);
  const starts = []; let k = 0;
  for (const c of counts) { starts.push(words[Math.min(k, words.length - 1)]?.s ?? 0); k += c; }
  const used = new Set(), c = job.company || {}, n = lines.length, segs = [];
  const tema = temaOf(c.category); // rak makanan hanya untuk perusahaan pangan/ritel
  lines.forEach((line, i) => {
    const t = String(line || '');
    let kind = 'info';
    if (i === 0) kind = 'hook';
    else if (i === n - 1) kind = 'penutup';
    else {
      const tries = [
        ['bursa', c.ticker && /saham|bursa|\bBEI\b|\bIDX\b|melantai|go public|\bIPO\b|tercatat/i.test(t)],
        // "Forbes Global 2000" adalah nama daftar peringkat, bukan cerita ekspor
        ['ekspor', /ekspor|negara|mancanegara|internasional|global|seluruh dunia|luar negeri/i.test(t.replace(/\bForbes\s+Global\s+2000\b|\bGlobal\s+2000\b/gi, ''))],
        ['sejarah', /didirikan|berdiri|sejarah|awal mula|pada tahun|\b(18|19|20)\d\d\b|bermula|berganti nama/i.test(t)],
        ['tambang', tema === 'tambang' && /\b(tambang|tambangnya|pertambangan|menambang|batu ?bara|produksi|nikel|emas|bijih|mineral|energi|pembangkit|listrik|alat berat|konsesi|cadangan)\b/i.test(t)],
        ['layanan', tema === 'bank' && /\b(bank|perbankan|nasabah|tabungan|kredit|pinjaman|transaksi|ATM|cabang|rekening|layanan|simpanan|dana)\b/i.test(t)],
        ['layanan', tema === 'digital' && /\b(aplikasi|pengguna|pengemudi|ojek|transportasi|pesan antar|belanja|e-?commerce|digital|platform|teknologi|mitra|pembayaran|layanan|online|daring)\b/i.test(t)],
        // "produksi" bukan "produk": kata dicocokkan utuh
        ['produk', tema === 'pangan' && /\b(produk|produknya|merek|mereknya|makanan|minuman|camilan|toko|warung|ritel|pasar|konsumen|mi instan)\b/i.test(t)],
      ];
      for (const [kd, ok] of tries) if (ok && !used.has(kd)) { kind = kd; break; }
    }
    used.add(kind);
    const a = i === 0 ? 0 : Math.round(starts[i] * 30) - 3;
    segs.push({ kind, a: Math.max(0, a), line: t, text: (job.onscreen || [])[i - 1] || t.split(/\s+/).slice(0, 5).join(' '),
      countries: kind === 'ekspor' ? COUNTRIES.filter((x) => new RegExp(`\\b${x}\\b`, 'i').test(t)).slice(0, 3).map((x) => x.toUpperCase()) : [],
      grow: /tumbuh|berkembang|ekspansi|mengembangkan|terbesar|memperluas/i.test(t) });
  });
  // Adegan khas tema jadi inti video: kalimat info diubah menjadi adegan tambang (tambang) atau layanan (bank/digital)
  // sampai adegan khas muncul dua kali. Adegan khas kedua memakai lokasi lain di zona itu dengan papan teks layar
  // (board), sehingga teks layar naskah tetap tampil. Yang dipilih jadi papan: hasil ubahan dari info bila ada adegan khas asli.
  const khas = { tambang: 'tambang', bank: 'layanan', digital: 'layanan' }[tema];
  if (khas) {
    for (const s of segs) { if (segs.filter((x) => x.kind === khas).length >= 2) break; if (s.kind === 'info') { s.kind = khas; s.countries = []; s.conv = true; } }
    const ks = segs.filter((x) => x.kind === khas);
    if (ks.length === 2) (ks.filter((x) => x.conv).length === 1 ? ks.find((x) => x.conv) : ks[1]).board = true;
    segs.forEach((s) => { delete s.conv; });
  }
  segs.forEach((s, i) => { s.b = i < segs.length - 1 ? segs[i + 1].a - 1 : frames - 1; });
  // Ketukan mengikuti narasi: momen animasi (letupan, reaksi, kamera menyentak) jatuh tepat saat kata kunci diucapkan
  // (kata di teks layar, nama diri, awal sebutan angka). Kata papan muncul saat kata itu diucapkan.
  let w0 = 0;
  segs.forEach((s, i) => {
    const ws = words.slice(w0, w0 + (counts[i] || 0)); w0 += counts[i] || 0;
    const L = Math.max(1, s.b - s.a), uOf = (w) => (w.s * 30 - s.a) / L;
    const norm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const scr = String(s.text || '').split(/\s+/).map(norm).filter((x) => x.length >= 3);
    const hit = (w) => { const v = norm(w.w); return v.length >= 3 && scr.some((x) => x.startsWith(v) || v.startsWith(x)); };
    const cand = ws.map((w, j) => {
      const prev = ws[j - 1], v = norm(w.w), isNum = NUMW.test(v), prevNum = prev && NUMW.test(norm(prev.w));
      const score = hit(w) ? 4 : isNum && !prevNum ? 3 : j > 0 && /^\p{Lu}/u.test(w.w) && !/[.!?]$/.test(prev.w) ? 2 : 0;
      return { u: uOf(w), score };
    }).filter((c) => c.score && c.u >= 0.08 && c.u <= 0.9).sort((x, y) => y.score - x.score || x.u - y.u);
    const keys = [], gap = Math.max(24, 0.2 * L); // ketukan menyebar di sepanjang adegan
    for (const c of cand) if (keys.length < 3 && keys.every((k) => Math.abs(k - c.u) * L >= gap)) keys.push(c.u);
    for (const d of [0.3, 0.55, 0.8, 0.12, 0.42, 0.68, 0.9]) if (keys.length < 3 && keys.every((k) => Math.abs(k - d) * L >= gap)) keys.push(d);
    s.keys = keys.sort((x, y) => x - y).map((u) => Math.round(u * 1000) / 1000);
    if (s.board) { // urutan kata papan: waktu ucapannya, atau disisipkan rata di antara kata yang ditemukan
      const tw = String(s.text || '').split(/\s+/).filter(Boolean).slice(0, 6), found = tw.map((t) => { const x = norm(t); const w = x.length >= 3 && ws.find((w) => { const v = norm(w.w); return v.length >= 3 && (x.startsWith(v) || v.startsWith(x)); }); return w ? uOf(w) : null; });
      let last = 0.1; s.reveal = found.map((u, k) => { if (u != null && u > last && u < 0.92) { last = u; return Math.round(u * 1000) / 1000; } const nx = found.slice(k + 1).find((v) => v != null && v > last) ?? Math.min(0.9, last + 0.2); last = last + Math.max(0.03, (nx - last) / (found.slice(k + 1).findIndex((v) => v != null && v > last) + 2 || 2)); return Math.round(last * 1000) / 1000; });
    }
  });
  return segs.filter((s) => s.b > s.a);
}

async function render(frames, list) {
  if (STAGE === 'all') fs.rmSync(FR, { recursive: true, force: true });
  fs.mkdirSync(FR, { recursive: true });
  const all = list || Array.from({ length: frames }, (_, k) => k);
  const n = Math.max(1, Math.min(6, Number(process.env.RENDER_PROCS) || os.cpus().length)), per = Math.ceil(all.length / n);
  log(`render ${all.length} frame, ${n} proses, skala ${SCALE}`);
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, bad) => {
    const part = all.slice(i * per, (i + 1) * per); if (!part.length) return ok();
    const spec = list ? part.join(',') : `${part[0]}-${part[part.length - 1]}`;
    const p = spawn('node', [path.join(TOOLS, 'render.mjs'), FR, spec], { env: { ...process.env, WEB, RESUME: '1', QUERY: SCALE < 1 ? `?s=${SCALE}` : '' }, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; for (const l of String(d).split('\n')) if (l.startsWith('prog ')) log(`proses ${i}: ${l.slice(5)}`); }); p.on('close', (code) => { const m = out.match(/done .*/); if (m) log(`proses ${i}: ${m[0]}`); code ? bad(new Error(`render proses ${i} gagal (${code}): ${out.split('\n').filter((l) => /ERR|error/i.test(l)).slice(-3).join(' | ')}`)) : ok(); });
  })));
  const have = fs.readdirSync(FR).filter((f) => f.endsWith('.jpg')).length;
  if (have < all.length) throw new Error(`render tidak lengkap: ${have}/${all.length} frame`);
}

async function ytToken() {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.YT_CLIENT_ID || '', client_secret: process.env.YT_CLIENT_SECRET || '', refresh_token: process.env.YT_REFRESH_TOKEN || '', grant_type: 'refresh_token' }) });
  const j = await r.json().catch(() => ({})); if (!j.access_token) throw new Error(`token YouTube ditolak: ${j.error_description || j.error || r.status}`); return j.access_token;
}
async function upload(mp4, job, thumb) {
  const tok = await ytToken(), size = fs.statSync(mp4).size;
  const meta = { snippet: { title: job.meta.title, description: job.meta.description, tags: job.meta.tags, categoryId: job.meta.categoryId, defaultLanguage: job.meta.defaultLanguage, defaultAudioLanguage: job.meta.defaultAudioLanguage },
    status: { privacyStatus: job.privacy || 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true } };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST',
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'video/mp4', 'x-upload-content-length': String(size) }, body: JSON.stringify(meta) });
  if (!init.ok) throw new Error(`YouTube menolak unggahan: ${(await init.text()).slice(0, 300)}`);
  const loc = init.headers.get('location');
  const put = await fetch(loc, { method: 'PUT', headers: { 'content-type': 'video/mp4', 'content-length': String(size) }, body: fs.readFileSync(mp4) });
  const v = await put.json().catch(() => ({})); if (!put.ok || !v.id) throw new Error(`unggah gagal: ${JSON.stringify(v).slice(0, 300)}`);
  let thumbnail = false;
  try { // butuh channel terverifikasi nomor HP; untuk Shorts YouTube umumnya tetap memakai frame video di feed
    const t = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${v.id}`, { method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'image/jpeg' }, body: fs.readFileSync(thumb) });
    thumbnail = t.ok; if (!t.ok) log('thumbnail tidak dipasang:', (await t.text()).slice(0, 200));
  } catch (e) { log('thumbnail gagal:', e.message); }
  return { id: v.id, privacy: v.status?.privacyStatus || job.privacy, thumbnail };
}

// Tahap (STAGE): all (bawaan, satu mesin) | prep (ambil naskah + audio + adegan) | render (SHARD=i/n, sebagian frame) | finish (gabung, subtitle, unggah).
// Di GitHub, render dibagi ke beberapa server sekaligus (lihat .github/workflows/video.yml).
const STAGE = process.env.STAGE || 'all';
const readJob = () => JSON.parse(fs.readFileSync(path.join(WORK, 'job.json'), 'utf8'));
const outp = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
function stageWeb(full) {
  fs.writeFileSync(path.join(WEB, 'job.json'), JSON.stringify(full));
  fs.writeFileSync(path.join(WEB, 'toon.js'), fs.readFileSync(path.join(WEB, 'toonbase.js'), 'utf8') + fs.readFileSync(path.join(WEB, 'tokoh.js'), 'utf8'));
}
const reportFail = async (job, e) => {
  log('GAGAL:', e.message);
  if (job && !NO_UPLOAD && !BENCH && !process.env.JOB_FILE) await api('/api/admin/kantor/video/done', { id: job.id, ok: false, error: e.message.slice(0, 280) }).catch(() => {});
  process.exitCode = 1;
};

async function prepare() {
  fs.mkdirSync(WORK, { recursive: true });
  let job;
  if (process.env.JOB_FILE) job = JSON.parse(fs.readFileSync(process.env.JOB_FILE, 'utf8'));
  else {
    if (!SITE || !TOKEN) throw new Error('ONIVLA_SITE dan ONIVLA_ADMIN_TOKEN wajib diisi');
    const d = await api('/api/admin/kantor/video/next', { id: process.env.JOB_ID || '', peek: NO_UPLOAD || BENCH > 0 });
    if (!d.job) { log('tidak ada pekerjaan:', d.reason || ''); return null; }
    job = d.job;
  }
  log(`naskah ${job.id}: ${job.title}`);
  try {
    const voice = path.join(WORK, 'voice.mp3');
    if (process.env.AUDIO_FILE) fs.copyFileSync(process.env.AUDIO_FILE, voice);
    else { const r = await fetch(SITE + job.audio, { headers: { authorization: `Bearer ${TOKEN}`, 'user-agent': 'onivla-video' } }); if (!r.ok) throw new Error(`audio tidak bisa diunduh (HTTP ${r.status})`); fs.writeFileSync(voice, Buffer.from(await r.arrayBuffer())); }
    fs.writeFileSync(path.join(WORK, 'naskah.txt'), job.narration);
    sh('python3', [path.join(TOOLS, 'timing.py'), voice, path.join(WORK, 'naskah.txt'), '--out', WORK]);
    // Waktu kata asli dari ElevenLabs (bila ada) menggantikan perkiraan timing.py → subtitle tepat dengan suara.
    if (job.timing && !process.env.JOB_FILE) {
      try {
        const r = await fetch(SITE + job.timing, { headers: { authorization: `Bearer ${TOKEN}`, 'user-agent': 'onivla-video' } });
        const w = r.ok ? await r.json() : null;
        if (Array.isArray(w) && w.length >= 10) { fs.writeFileSync(path.join(WORK, 'words.json'), JSON.stringify(w)); log(`waktu kata dari ElevenLabs: ${w.length} kata`); }
      } catch (e) { log('waktu kata ElevenLabs tidak terbaca, pakai perkiraan:', e.message); }
    }
    const ph = JSON.parse(fs.readFileSync(path.join(WORK, 'phrases.json'), 'utf8')), words = JSON.parse(fs.readFileSync(path.join(WORK, 'words.json'), 'utf8'));
    const frames = Math.round(ph.duration * 30);
    const segs = planSegments(job, words, frames);
    log('adegan:', segs.map((s) => `${s.kind}@${s.a}`).join(' '));
    const full = { ...job, frames, segs, tema: temaOf((job.company || {}).category) };
    fs.writeFileSync(path.join(WORK, 'job.json'), JSON.stringify(full, null, 1));
    return full;
  } catch (e) { await reportFail(job, e); return null; }
}

async function finish(job) {
  const frames = job.frames, segs = job.segs, voice = path.join(WORK, 'voice.mp3');
  const have = fs.existsSync(FR) ? fs.readdirSync(FR).filter((f) => /^f\d{4}\.jpg$/.test(f)).length : 0;
  if (have < frames) throw new Error(`render tidak lengkap: ${have}/${frames} frame`);
  sh('python3', [path.join(TOOLS, 'audio.py'), path.join(WORK, 'job.json'), WORK]);
  sh('python3', [path.join(TOOLS, 'mix.py'), voice, path.join(WORK, 'music.wav'), path.join(WORK, 'sfx.wav'), '--sfx-db', '-10', '--out', path.join(WORK, 'mix_raw.wav')]);
  // subtitle gaya Shorts dari waktu kata (font Anton di video/fonts)
  // subtitle ditulis seperti naskah (1990, INDF, PT), bukan seperti ucapan; posisi atas di adegan papan
  const shown = displayWords(job.lines || [], JSON.parse(fs.readFileSync(path.join(WORK, 'words.json'), 'utf8')));
  fs.writeFileSync(path.join(WORK, 'words_tampil.json'), JSON.stringify(shown));
  sh('python3', [path.join(TOOLS, 'subs.py'), path.join(WORK, 'words_tampil.json'), path.join(WORK, 'subs.ass'), path.join(WORK, 'job.json')]);
  const vf = [...(SCALE < 1 ? ['scale=1080:1920:flags=lanczos'] : []), `ass=${path.join(WORK, 'subs.ass')}:fontsdir=${path.join(HERE, 'fonts')}`].join(',');
  const mp4 = path.join(WORK, `onivla-${job.id}.mp4`);
  sh('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', path.join(FR, 'f%04d.jpg'), '-i', path.join(WORK, 'mix_raw.wav'), '-af', 'loudnorm=I=-14:TP=-1.5:LRA=7', '-ar', '48000', '-ac', '2',
    '-map', '0:v:0', '-map', '1:a:0', '-vf', vf, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', mp4]);
  const qa = String(spawnSync('ffmpeg', ['-i', mp4, '-vf', 'freezedetect=n=0.0005:d=0.4,blackdetect=d=0.05', '-an', '-f', 'null', '-']).stderr || '');
  if (/black_start/.test(qa)) log('peringatan QA: ada frame hitam');
  // thumbnail: akhir adegan pembuka (papan nama + Alvino) + judul besar dari judul naskah (tools/thumb.py)
  const h = segs[0], tf = Math.round(h.a + 0.95 * (h.b - h.a)), thumb = path.join(WORK, 'thumbnail.jpg');
  sh('python3', [path.join(TOOLS, 'thumb.py'), path.join(FR, `f${String(tf).padStart(4, '0')}.jpg`), path.join(WORK, 'job.json'), thumb]);
  log('video jadi:', mp4, `${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
  if (NO_UPLOAD || process.env.JOB_FILE) { log('NO_UPLOAD: tidak diunggah'); return; }
  const up = await upload(mp4, job, thumb);
  log(`terunggah: https://youtu.be/${up.id} (${up.privacy})`);
  await api('/api/admin/kantor/video/done', { id: job.id, ok: true, youtube_id: up.id, thumbnail: up.thumbnail, privacy: up.privacy });
}

async function main() {
  if (STAGE === 'prep') { const full = await prepare(); outp('ada', full ? 1 : 0); if (full) outp('frames', full.frames); return; }
  if (STAGE === 'render') {
    const job = readJob(); stageWeb(job);
    const [i, n] = String(process.env.SHARD || '0/1').split('/').map(Number), per = Math.ceil(job.frames / n);
    const list = Array.from({ length: Math.max(0, Math.min(job.frames, (i + 1) * per) - i * per) }, (_, k) => i * per + k);
    log(`bagian ${i + 1}/${n}: frame ${list[0]}-${list[list.length - 1]}`);
    await render(job.frames, list); return;
  }
  if (STAGE === 'finish') { const job = readJob(); try { await finish(job); } catch (e) { await reportFail(job, e); } return; }
  // all: semua tahap di satu mesin (uji lokal, BENCH)
  const job = await prepare(); if (!job) return;
  try {
    stageWeb(job);
    if (BENCH) {
      const frames = job.frames, list = Array.from({ length: Math.min(BENCH, frames) }, (_, k) => Math.floor((k + 0.5) * frames / Math.min(BENCH, frames)));
      const t = Date.now(); await render(frames, list); const sec = (Date.now() - t) / 1000;
      log(`UJI: ${list.length} frame dalam ${sec.toFixed(0)} dtk; perkiraan video penuh ${(sec / list.length * frames / 60).toFixed(0)} menit`);
      if (process.env.YT_REFRESH_TOKEN) { try { await ytToken(); log('UJI: token YouTube diterima Google'); } catch (e) { log('UJI GAGAL:', e.message); process.exitCode = 1; } }
      return;
    }
    await render(job.frames);
    await finish(job);
  } catch (e) { await reportFail(job, e); }
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
