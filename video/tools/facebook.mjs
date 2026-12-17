// Unggah video OnivLa ke Facebook Reels di Halaman OnivLa (Graph API, Pages API "video_reels").
// Kunci hanya dari environment (GitHub Secrets): FB_PAGE_ID, FB_PAGE_TOKEN (token Halaman, izin pages_manage_posts).
// Tiga tahap: start (minta video_id + alamat unggah) → unggah file ke rupload.facebook.com → finish (terbit atau draf).
// Status privat/tidak publik di admin = DRAF di Facebook (tidak terlihat publik); publik = langsung terbit.
import fs from 'node:fs';

export const FB_VERSION = 'v23.0';
const G = `https://graph.facebook.com/${FB_VERSION}`;

export const fbConfigured = (env = process.env) => !!(env.FB_PAGE_ID && env.FB_PAGE_TOKEN);
export const fbState = (privacy) => (privacy === 'public' ? 'PUBLISHED' : 'DRAFT');

/** Keterangan Reels: judul tanpa #Shorts + deskripsi YouTube (tagar #Shorts diganti #Reels). */
export function fbCaption(meta = {}) {
  const title = String(meta.title || '').replace(/\s*#Shorts\b/gi, '').trim();
  const desc = String(meta.description || '').replace(/#Shorts\b/g, '#Reels');
  return [title, desc].filter(Boolean).join('\n\n').slice(0, 2200);
}

const err = (j, r) => (j && j.error && (j.error.error_user_msg || j.error.message)) || `HTTP ${r.status}`;
async function graph(path, body, token, f = fetch) {
  const r = await f(`${G}/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify({ ...body, access_token: token }) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Facebook: ${err(j, r)}`);
  return j;
}

/** Cek token Halaman: nama Halaman yang terbaca (tanpa mengunggah apa pun). */
export async function fbCheck(env = process.env, f = fetch) {
  const r = await f(`${G}/${encodeURIComponent(env.FB_PAGE_ID)}?fields=id,name&access_token=${encodeURIComponent(env.FB_PAGE_TOKEN)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`token Facebook ditolak: ${err(j, r)}`);
  return { id: j.id, name: j.name };
}

/** Terbitkan Reels yang masih draf (finish dengan PUBLISHED; cadangan: published=true pada video). */
export async function fbPublish(videoId, env = process.env, f = fetch) {
  try { await graph(`${env.FB_PAGE_ID}/video_reels`, { upload_phase: 'finish', video_id: String(videoId), video_state: 'PUBLISHED' }, env.FB_PAGE_TOKEN, f); return 'video_reels'; }
  catch (e) { await graph(String(videoId), { published: true }, env.FB_PAGE_TOKEN, f).catch((e2) => { throw new Error(`${e.message} / ${e2.message}`); }); return 'published'; }
}

/** Hapus video di Halaman (mis. draf uji). */
export async function fbDelete(videoId, env = process.env, f = fetch) {
  const r = await f(`${G}/${encodeURIComponent(String(videoId))}?access_token=${encodeURIComponent(env.FB_PAGE_TOKEN)}`, { method: 'DELETE' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error || j.success === false) throw new Error(`Facebook: ${err(j, r)}`);
}

/** Unggah MP4 sebagai Reels. Hasil: {id, state}. */
export async function fbUpload(mp4, job, env = process.env, f = fetch) {
  const page = env.FB_PAGE_ID, tok = env.FB_PAGE_TOKEN;
  if (!page || !tok) throw new Error('secret FB_PAGE_ID / FB_PAGE_TOKEN belum dipasang');
  const start = await graph(`${page}/video_reels`, { upload_phase: 'start' }, tok, f);
  if (!start.video_id) throw new Error('Facebook tidak memberi video_id');
  const data = fs.readFileSync(mp4);
  const up = await f(start.upload_url || `https://rupload.facebook.com/video-upload/${FB_VERSION}/${start.video_id}`, {
    method: 'POST', headers: { authorization: `OAuth ${tok}`, offset: '0', file_size: String(data.length), 'content-type': 'application/octet-stream' }, body: data });
  const uj = await up.json().catch(() => ({}));
  if (!up.ok || uj.error || uj.success === false) throw new Error(`Facebook menolak file video: ${err(uj, up)}`);
  const state = fbState(job.privacy);
  await graph(`${page}/video_reels`, { upload_phase: 'finish', video_id: start.video_id, video_state: state, description: fbCaption(job.meta) }, tok, f);
  return { id: String(start.video_id), state };
}

/** Posting foto (JPEG) + keterangan ke Halaman (kartu berita). Hasil: post_id. */
export async function fbPhoto(jpeg, caption, env = process.env, f = fetch) {
  if (!env.FB_PAGE_ID || !env.FB_PAGE_TOKEN) throw new Error('secret FB_PAGE_ID / FB_PAGE_TOKEN belum dipasang');
  const fd = new FormData();
  fd.append('source', new Blob([jpeg], { type: 'image/jpeg' }), 'kartu-onivla.jpg');
  fd.append('caption', String(caption || '').slice(0, 2000)); fd.append('published', 'true'); fd.append('access_token', env.FB_PAGE_TOKEN);
  const r = await f(`${G}/${encodeURIComponent(env.FB_PAGE_ID)}/photos`, { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error || !(j.post_id || j.id)) throw new Error(`Facebook menolak foto: ${err(j, r)}`);
  return String(j.post_id || j.id);
}
