// Pipa video otomatis OnivLa (dijalankan GitHub Actions, lihat .github/workflows/video.yml):
// 1. minta pekerjaan ke Worker (/api/admin/kantor/video/next)  2. unduh audio narasi  3. timing kata
// 4. pilih adegan per kalimat → web/job.json  5. render frame (Chromium, paralel)  6. musik + SFX + mix
// 7. subtitle + encode MP4 + thumbnail berjudul  8. unggah ke YouTube (OAuth refresh token)  9. lapor ke Worker.
// Kunci hanya dari environment (GitHub Secrets): ONIVLA_ADMIN_TOKEN, YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN,
// serta FB_PAGE_ID + FB_PAGE_TOKEN (opsional: juga unggah ke Facebook Reels, lihat tools/facebook.mjs).
// Opsi: JOB_ID=<id naskah> (paksa satu naskah), NO_UPLOAD=1 (render saja, tidak mengunggah dan tidak melapor),
//       JOB_FILE=<path job.json> (uji lokal tanpa Worker; butuh AUDIO_FILE).
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { displayWords } from './tools/display.mjs';
import { temaOf } from './tools/tema.mjs';
import { fbConfigured, fbUpload, fbCheck, fbPublish, fbDelete } from './tools/facebook.mjs';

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

// ---------- pilih adegan dari isi kalimat: lihat tools/adegan.mjs (satu adegan per kalimat) ----------
export { planSegments } from './tools/adegan.mjs';
import { planSegments } from './tools/adegan.mjs';
import { episodeUntuk } from './tools/episode.mjs';
import { pasangBaju } from './tools/baju.mjs';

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
  fs.copyFileSync(full.episode ? path.join(HERE, 'episode', full.episode, 'adegan.js') : path.join(WEB, 'episode-kosong.js'), path.join(WEB, 'episode.js'));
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
    const khusus = episodeUntuk(path.join(HERE, 'episode'), (job.company || {}).id, words, frames, log); // adegan khusus perusahaan ini, bila ada
    const tema = temaOf((job.company || {}).category), segs = pasangBaju(khusus ? khusus.segs : planSegments(job, words, frames), tema);
    if (khusus) log(`memakai adegan khusus: ${khusus.episode}`);
    log('adegan (jenis@frame/baju):', segs.map((s) => `${s.kind}@${s.a}/${s.baju}`).join(' '));
    const full = { ...job, ...khusus, frames, segs, tema };
    fs.writeFileSync(path.join(WORK, 'job.json'), JSON.stringify(full, null, 1));
    return full;
  } catch (e) { await reportFail(job, e); return null; }
}

async function finish(job) {
  const frames = job.frames, segs = job.segs, voice = path.join(WORK, 'voice.mp3');
  const have = fs.existsSync(FR) ? fs.readdirSync(FR).filter((f) => /^f\d{4}\.jpg$/.test(f)).length : 0;
  if (have < frames) throw new Error(`render tidak lengkap: ${have}/${frames} frame`);
  sh('python3', [path.join(TOOLS, 'audio.py'), path.join(WORK, 'job.json'), WORK]);
  sh('python3', [path.join(TOOLS, 'mix.py'), voice, path.join(WORK, 'music.wav'), path.join(WORK, 'sfx.wav'), '--music-db', '-12', '--sfx-db', '-10', '--out', path.join(WORK, 'mix_raw.wav')]);
  // subtitle gaya Shorts dari waktu kata (Poppins + Playfair Display di video/fonts)
  // subtitle ditulis seperti naskah (1990, INDF, PT), bukan seperti ucapan; posisi atas di adegan papan
  const shown = displayWords(job.lines || [], JSON.parse(fs.readFileSync(path.join(WORK, 'words.json'), 'utf8')));
  fs.writeFileSync(path.join(WORK, 'words_tampil.json'), JSON.stringify(shown));
  sh('python3', [path.join(TOOLS, 'subs.py'), path.join(WORK, 'words_tampil.json'), path.join(WORK, 'subs.ass'), path.join(WORK, 'job.json')]);
  // warna sinematik modern: kontras sedikit naik, bayangan sedikit teal, sorotan hangat, vinyet halus (sebelum subtitle)
  const GRADE = job.warna === 'asli' ? 'eq=contrast=1.03:saturation=1.05:gamma=1.03' : 'eq=contrast=1.07:saturation=1.1:gamma=0.98,colorbalance=rs=-0.05:gs=-0.01:bs=0.07:rh=0.06:gh=0.01:bh=-0.05,vignette=angle=PI/6';
  const vf = [...(SCALE < 1 ? ['scale=1080:1920:flags=lanczos'] : []), GRADE, `ass=${path.join(WORK, 'subs.ass')}:fontsdir=${path.join(HERE, 'fonts')}`].join(',');
  const mp4 = path.join(WORK, `onivla-${job.id}.mp4`);
  sh('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', path.join(FR, 'f%04d.jpg'), '-i', path.join(WORK, 'mix_raw.wav'), '-af', 'loudnorm=I=-14:TP=-1.5:LRA=7', '-ar', '48000', '-ac', '2',
    '-map', '0:v:0', '-map', '1:a:0', '-vf', vf, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', mp4]);
  const qa = String(spawnSync('ffmpeg', ['-i', mp4, '-vf', 'freezedetect=n=0.0005:d=0.4,blackdetect=d=0.05', '-an', '-f', 'null', '-']).stderr || '');
  if (/black_start/.test(qa)) log('peringatan QA: ada frame hitam');
  // hasil pemeriksaan otomatis ikut dikirim ke pratinjau admin (✓ / ⚠️), supaya bug yang terdeteksi mesin langsung terlihat
  const nb = (qa.match(/black_start/g) || []).length, nf = (qa.match(/freeze_start/g) || []).length;
  const checks = [{ name: 'Frame hitam', ok: !nb, note: nb ? `${nb} bagian hitam` : 'tidak ada' }, { name: 'Gambar macet', ok: !nf, note: nf ? `${nf} bagian diam ≥0,4 dtk` : 'tidak ada' }];
  // pemeriksaan gerak untuk gaya OnivLa yang tenang (tools/cek/tenang.py): tampil di pratinjau admin, tidak membatalkan unggahan.
  // Patokan Shorts cepat (still_frame.py / smooth_camera.py, ricksclips-style-shorts, MIT) tetap dicatat di log sebagai info.
  for (const [mode, name] of [['gerak', 'Gerak gambar'], ['kamera', 'Kamera halus']]) {
    const r = spawnSync('python3', [path.join(TOOLS, 'cek', 'tenang.py'), mode, mp4, '--job', path.join(WORK, 'job.json'), '--teks', path.join(WORK, 'subs.ass.teks.json')], { encoding: 'utf8' });
    const out = String(r.stdout || r.stderr || '').trim().split('\n'), last = out[out.length - 1] || '';
    log(`cek ${name}: ${out.slice(-2).join(' | ').slice(0, 400)}`);
    checks.push({ name, ok: r.status === 0, note: r.status === 0 ? (mode === 'gerak' ? 'cukup bergerak' : 'halus, tanpa goyangan') : last.replace(/^PERLU PERBAIKAN:\s*/, '').slice(0, 140) });
  }
  for (const cek of ['still_frame.py', 'smooth_camera.py']) { // info saja (patokan gaya cepat)
    const r = spawnSync('python3', [path.join(TOOLS, 'cek', cek), mp4], { encoding: 'utf8' });
    const out = String(r.stdout || r.stderr || '').trim().split('\n');
    log(`info ${cek} (patokan Shorts cepat): ${out[out.length - 1].slice(0, 220)}`);
  }
  // thumbnail: akhir adegan pembuka (papan nama + Alvino) + judul besar dari judul naskah (tools/thumb.py)
  const h = segs[0], tf = Math.round(h.a + 0.95 * (h.b - h.a)), thumb = path.join(WORK, 'thumbnail.jpg');
  sh('python3', [path.join(TOOLS, 'thumb.py'), path.join(FR, `f${String(tf).padStart(4, '0')}.jpg`), path.join(WORK, 'job.json'), thumb]);
  log('video jadi:', mp4, `${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
  if (NO_UPLOAD || process.env.JOB_FILE) { log('NO_UPLOAD: tidak diunggah'); return; }
  if (job.review) { // mode tinjau: simpan ke OnivLa, tunggu "Setujui & unggah" di admin (lalu tahap 'terbit' mengunggah file yang sama)
    await putPreview(job.id, 'mp4', mp4); await putPreview(job.id, 'jpg', thumb);
    await api('/api/admin/kantor/video/done', { id: job.id, ok: true, preview: true, size: fs.statSync(mp4).size, checks });
    log('pratinjau tersimpan; menunggu persetujuan di admin'); return;
  }
  await publish(mp4, job, thumb);
}

// pratinjau: unggah/unduh MP4 dan thumbnail ke penyimpanan privat OnivLa (R2 _system/preview/)
const previewUrl = (id, kind) => `${SITE}/api/admin/kantor/video/preview?id=${encodeURIComponent(id)}&kind=${kind}`;
async function putPreview(id, kind, file) {
  const r = await fetch(previewUrl(id, kind), { method: 'PUT', body: fs.readFileSync(file), headers: { authorization: `Bearer ${TOKEN}`, 'content-type': kind === 'jpg' ? 'image/jpeg' : 'video/mp4', 'user-agent': 'onivla-video' } });
  if (!r.ok) throw new Error(`pratinjau ${kind} gagal disimpan (HTTP ${r.status}): ${(await r.text()).slice(0, 160)}`);
}
async function getPreview(id, kind, file) {
  const r = await fetch(previewUrl(id, kind), { headers: { authorization: `Bearer ${TOKEN}`, 'user-agent': 'onivla-video' } });
  if (!r.ok) throw new Error(`pratinjau ${kind} tidak bisa diunduh (HTTP ${r.status})`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

// unggah ke YouTube (+ Facebook Reels) lalu lapor ke Worker
async function publish(mp4, job, thumb) {
  const up = await upload(mp4, job, thumb);
  log(`terunggah: https://youtu.be/${up.id} (${up.privacy})`);
  // Facebook Reels (opsional): gagal di Facebook tidak membatalkan YouTube, hanya dicatat
  let fb = {};
  if (job.facebook !== false && fbConfigured()) {
    try { const r = await fbUpload(mp4, job); fb = { facebook_id: r.id, facebook_state: r.state }; log(`Facebook Reels: ${r.id} (${r.state === 'DRAFT' ? 'draf' : 'terbit'})`); }
    catch (e) { fb = { facebook_error: String(e.message || e).slice(0, 280) }; log('Facebook gagal:', fb.facebook_error); }
  }
  await api('/api/admin/kantor/video/done', { id: job.id, ok: true, youtube_id: up.id, thumbnail: up.thumbnail, privacy: up.privacy, ...fb });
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
  if (STAGE === 'fbuji') { // uji Facebook: cek token, lalu (bila FB_UJI_MP4 ada) unggah sebagai DRAF; tidak melapor ke Worker
    const p = await fbCheck(); log(`UJI: token Facebook diterima untuk Halaman "${p.name}" (${p.id})`);
    const mp4 = process.env.FB_UJI_MP4;
    if (mp4) { const r = await fbUpload(mp4, { privacy: 'private', meta: { title: process.env.FB_UJI_TITLE || 'Uji unggah OnivLa', description: '' } }); log(`UJI: video masuk sebagai ${r.state} (id ${r.id})`); }
    return;
  }
  if (STAGE === 'fbaksi') { // FB_AKSI=terbit|hapus, FB_IDS="videoId[:naskahId],..." (naskahId: catat status terbit di admin)
    const aksi = process.env.FB_AKSI, ids = String(process.env.FB_IDS || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (!['terbit', 'hapus'].includes(aksi) || !ids.length) throw new Error('fbaksi butuh FB_AKSI (terbit/hapus) dan FB_IDS');
    let bad = 0;
    for (const it of ids) {
      const [vid, job] = it.split(':');
      if (!/^\d{5,25}$/.test(vid)) { log('id video tidak valid:', vid); bad++; continue; }
      try {
        if (aksi === 'hapus') { await fbDelete(vid); log(`Facebook: video ${vid} dihapus`); continue; }
        const how = await fbPublish(vid); log(`Facebook: video ${vid} diterbitkan (${how})`);
        if (job) await api('/api/admin/kantor/video/done', { id: job, facebook_only: true, facebook_id: vid, facebook_state: 'PUBLISHED' });
      } catch (e) { bad++; log(`Facebook gagal (${vid}):`, e.message); }
    }
    if (bad) process.exitCode = 1;
    return;
  }
  if (STAGE === 'fbkirim') { // video lama yang sudah di YouTube → Facebook Reels (JOB_ID + FB_MP4); judul/deskripsi dari naskah di Worker
    const id = process.env.JOB_ID, mp4 = process.env.FB_MP4;
    if (!id || !mp4) throw new Error('fbkirim butuh JOB_ID dan FB_MP4');
    const { job } = await api('/api/admin/kantor/video/next', { id, peek: true });
    const r = await fbUpload(mp4, job); log(`Facebook Reels "${job.title}": ${r.id} (${r.state === 'DRAFT' ? 'draf' : 'terbit'})`);
    await api('/api/admin/kantor/video/done', { id, facebook_only: true, facebook_id: r.id, facebook_state: r.state });
    return;
  }
  if (STAGE === 'terbit') { // pratinjau disetujui di admin: unggah MP4 yang tersimpan, tanpa render ulang
    const id = process.env.JOB_ID; if (!id) throw new Error('terbit butuh JOB_ID');
    let job = null;
    try {
      ({ job } = await api('/api/admin/kantor/video/next', { id, peek: true }));
      fs.mkdirSync(WORK, { recursive: true });
      const mp4 = path.join(WORK, `onivla-${id}.mp4`), thumb = path.join(WORK, 'thumbnail.jpg');
      await getPreview(id, 'mp4', mp4); await getPreview(id, 'jpg', thumb).catch((e) => log('tanpa thumbnail:', e.message)); // video jadi dari admin bisa tanpa thumbnail
      log(`pratinjau diunduh: ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
      await publish(mp4, job, thumb);
    } catch (e) {
      log('GAGAL:', e.message); process.exitCode = 1;
      await api('/api/admin/kantor/video/done', { id, ok: false, publish: true, error: String(e.message || e).slice(0, 280) }).catch(() => {});
    }
    return;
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
