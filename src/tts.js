// Audio narasi otomatis lewat ElevenLabs (text-to-speech) dari naskah Bagong.
// Kunci API disimpan sebagai secret Cloudflare ELEVENLABS_API_KEY — tidak pernah di kode, GitHub, atau chat.
// Audio disimpan pribadi di R2 (_system/audio/…), hanya bisa diputar/diunduh lewat admin.
// Kuota bulanan dibatasi agar tidak melewati paket ElevenLabs.
import { json, fail, cleanText } from "./util.js";
import { readJson, writeJson, logActivity, SCRIPTS_KEY } from "./kantor.js";
import { elevenNarration } from "./narration.js";
import { waConfigured, sendWhatsApp } from "./notify.js";

const TTS_KEY = "_system/tts-settings.json";
export const AUDIO_PREFIX = "_system/audio/";
const API = "https://api.elevenlabs.io/v1/text-to-speech/";
const DEFAULTS = { voice_id: "", model_id: "eleven_multilingual_v2", monthly_limit: 9000, auto_audio: true, used: { month: "", chars: 0 } };

export const ttsConfigured = (env) => !!env.ELEVENLABS_API_KEY;
export const readTts = async (env) => ({ ...DEFAULTS, ...(await readJson(env, TTS_KEY, {})) });
const month = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 7);
const usedThisMonth = (st, now) => (st.used && st.used.month === month(now) ? st.used.chars : 0);

/** Peringatan kuota (sekali per jenis per bulan): catatan kantor + banner admin + WhatsApp bila tersambung. */
export async function quotaAlert(env, kind, text, now = Date.now()) {
  const st = await readTts(env), m = month(now);
  const a = st.alerts && st.alerts.month === m ? st.alerts : { month: m, sent: [] };
  if (a.sent.includes(kind)) return false;
  a.sent = [...a.sent, kind]; a.last = { kind, text, at: new Date(now).toISOString() };
  await writeJson(env, TTS_KEY, { ...st, alerts: a });
  await logActivity(env, "penulis", text);
  if (waConfigured(env)) { try { await sendWhatsApp(env, `⚠️ Kantor AI OnivLa\n${text}`); } catch (e) { console.warn("peringatan kuota WA", e && e.message); } }
  return true;
}
const perScript = 1000; // ±huruf per naskah video

const b64bytes = (b) => { try { const bin = atob(String(b)); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; } catch { return new Uint8Array(0); } };
/** Waktu per huruf dari ElevenLabs → [{w, s, e}] per kata (format words.json pipa video). */
export function wordTimes(al) {
  const ch = (al && al.characters) || [], st = (al && al.character_start_times_seconds) || [], en = (al && al.character_end_times_seconds) || [];
  const out = []; let cur = null;
  for (let i = 0; i < ch.length; i++) {
    if (/\s/.test(ch[i])) { if (cur) { out.push(cur); cur = null; } continue; }
    if (!cur) cur = { w: "", s: Number(st[i]) || 0, e: 0 };
    cur.w += ch[i]; cur.e = Number(en[i]) || cur.s;
  }
  if (cur) out.push(cur);
  return out.map((x) => ({ w: x.w, s: Math.round(x.s * 1000) / 1000, e: Math.round(x.e * 1000) / 1000 }));
}

/** Buat audio mp3 untuk satu naskah. */
export async function makeAudio(env, id, { trigger = "admin", now = Date.now() } = {}) {
  if (!ttsConfigured(env)) throw Object.assign(new Error("Kunci API ElevenLabs belum dipasang (secret ELEVENLABS_API_KEY di Cloudflare)."), { status: 400 });
  const st = await readTts(env);
  if (!/^[A-Za-z0-9]{10,40}$/.test(st.voice_id || "")) throw Object.assign(new Error("Pilih suara dulu: tempel Voice ID dari ElevenLabs di pengaturan audio."), { status: 400 });
  const scripts = await readJson(env, SCRIPTS_KEY, []);
  const x = scripts.find((s) => s.id === id);
  if (!x) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
  const text = x.eleven || elevenNarration(x);
  const used = usedThisMonth(st, now);
  if (used + text.length > st.monthly_limit) {
    await quotaAlert(env, "habis", `Jatah audio ElevenLabs bulan ini habis (${used} dari ${st.monthly_limit} huruf). Naskah tetap ditulis, tapi tanpa audio sehingga belum jadi video. Naikkan batas di Admin bila paket ElevenLabs masih cukup, atau tunggu bulan depan.`, now);
    throw Object.assign(new Error(`Batas bulanan tercapai: ${used} + ${text.length} huruf melebihi ${st.monthly_limit}. Naikkan batas jika paket ElevenLabs Anda cukup.`), { status: 429 });
  }

  let r;
  try {
    // /with-timestamps: audio + waktu tiap huruf (biaya sama) → subtitle video sinkron per kata, tanpa tebakan.
    r = await fetch(`${API}${st.voice_id}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST", signal: AbortSignal.timeout(60000),
      headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ text, model_id: st.model_id, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
    });
  } catch (e) { throw Object.assign(new Error(`ElevenLabs tidak terjangkau: ${String(e && e.message || e).slice(0, 120)}`), { status: 502 }); }
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { const j = await r.json(); const d = j && j.detail; msg = cleanText(typeof d === "string" ? d : (d && (d.message || d.status)) || msg, 240); } catch { /* bukan JSON */ }
    msg = msg.split(env.ELEVENLABS_API_KEY).join("***");
    if (/quota|credit|character.?limit|exceed|insufficient/i.test(msg)) await quotaAlert(env, "habis-akun", `ElevenLabs menolak karena kuota akun habis (${msg.slice(0, 120)}). Audio otomatis berhenti sampai kuota terisi lagi atau paket dinaikkan.`, now);
    throw Object.assign(new Error(`ElevenLabs menolak: ${msg}`), { status: r.status === 401 ? 401 : 502 });
  }
  let audio, words = [];
  if (/json/i.test(r.headers.get("content-type") || "")) {
    const j = await r.json().catch(() => ({}));
    audio = b64bytes(j.audio_base64 || "");
    words = wordTimes(j.alignment || j.normalized_alignment);
  } else audio = new Uint8Array(await r.arrayBuffer()); // jawaban audio biasa (tanpa waktu)
  if (audio.length < 1000) throw Object.assign(new Error("Audio dari ElevenLabs kosong; coba lagi."), { status: 502 });
  await env.MEDIA.put(`${AUDIO_PREFIX}${id}.mp3`, audio, { httpMetadata: { contentType: "audio/mpeg" } });
  if (words.length) await env.MEDIA.put(`${AUDIO_PREFIX}${id}.words.json`, JSON.stringify(words), { httpMetadata: { contentType: "application/json" } });

  const fresh = await readJson(env, SCRIPTS_KEY, []);
  const it = fresh.find((s) => s.id === id);
  const info = { at: new Date(now).toISOString(), chars: text.length, size: audio.length, voice_id: st.voice_id, ...(words.length ? { words: words.length } : {}) };
  if (it) { it.audio = info; await writeJson(env, SCRIPTS_KEY, fresh); }
  const st2 = await readTts(env);
  const nowUsed = usedThisMonth(st2, now) + text.length;
  await writeJson(env, TTS_KEY, { ...st2, used: { month: month(now), chars: nowUsed } });
  if (nowUsed >= st2.monthly_limit * 0.8) {
    const left = Math.max(0, st2.monthly_limit - nowUsed);
    await quotaAlert(env, "hampir", `Jatah audio ElevenLabs hampir habis: sisa ${left} huruf bulan ini (±${Math.floor(left / perScript)} naskah lagi).`, now);
  }
  await logActivity(env, "penulis", `Audio narasi ElevenLabs untuk "${x.title}" (${text.length} huruf)${trigger === "cron" ? ", otomatis" : ""}.`);
  return { id, ...info };
}

const MAX_UPLOAD = 15 * 1048576;
const isMp3 = (h) => (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0);

/** Admin mengunggah suara sendiri (mp3, mis. dibuat di situs ElevenLabs) untuk satu naskah: form {id, file}.
 *  Tidak memakai kuota API. Waktu kata lama dihapus; pipa video memperkirakan waktu kata dari audio ini. */
export async function uploadAudio(env, request, { now = Date.now() } = {}) {
  let form; try { form = await request.formData(); } catch { throw Object.assign(new Error("Form unggahan tidak valid"), { status: 400 }); }
  const id = cleanText(String(form.get("id") || ""), 40), file = form.get("file");
  if (!/^n-[a-z0-9]+$/.test(id)) throw Object.assign(new Error("ID naskah tidak valid"), { status: 400 });
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") throw Object.assign(new Error("Pilih berkas mp3"), { status: 400 });
  if (file.size > MAX_UPLOAD) throw Object.assign(new Error("Berkas terlalu besar (maksimum 15 MB)"), { status: 413 });
  const audio = new Uint8Array(await file.arrayBuffer());
  if (audio.length < 1000 || !isMp3(audio)) throw Object.assign(new Error("Berkas harus mp3"), { status: 415 });
  const all = await readJson(env, SCRIPTS_KEY, []), s = all.find((x) => x.id === id);
  if (!s) throw Object.assign(new Error("Naskah tidak ditemukan"), { status: 404 });
  const v = s.video || {};
  if (v.state === "render") throw Object.assign(new Error("Naskah sedang dirender; tunggu selesai dulu"), { status: 409 });
  if (v.state === "terunggah") throw Object.assign(new Error("Naskah ini sudah menjadi video; buat naskah baru."), { status: 409 });
  await env.MEDIA.put(`${AUDIO_PREFIX}${id}.mp3`, audio, { httpMetadata: { contentType: "audio/mpeg" } });
  await env.MEDIA.delete(`${AUDIO_PREFIX}${id}.words.json`).catch(() => {});
  s.audio = { at: new Date(now).toISOString(), chars: 0, size: audio.length, voice_id: "unggahan" };
  await writeJson(env, SCRIPTS_KEY, all);
  await logActivity(env, "penulis", `Suara narasi diunggah admin untuk "${s.title}".`);
  return { id, ...s.audio };
}

/** Setelah Bagong menulis naskah otomatis: buat audionya bila ElevenLabs aktif. */
export async function autoAudio(env, ids, { now = Date.now() } = {}) {
  if (!ttsConfigured(env) || !ids.length) return [];
  const st = await readTts(env);
  if (st.auto_audio === false || !st.voice_id) return [];
  const out = [];
  for (const id of ids) {
    try { out.push(await makeAudio(env, id, { trigger: "cron", now })); }
    catch (e) { out.push({ id, error: String(e && e.message || e).slice(0, 200) }); await logActivity(env, "penulis", `Audio narasi gagal: ${String(e && e.message || e).slice(0, 200)}`); if (e && (e.status === 429 || e.status === 401)) break; }
  }
  return out;
}

/** /api/admin/kantor/tts (GET status, POST pengaturan), /api/admin/kantor/audio (POST buat {id}, GET ?id= putar/unduh). */
export async function ttsAdmin(request, env, path, url) {
  const method = request.method;
  try {
    if (path.endsWith("/tts")) {
      const st = await readTts(env);
      if (method === "POST") {
        let b; try { b = await request.json(); } catch { b = {}; }
        if (typeof b.voice_id === "string") {
          const v = b.voice_id.trim();
          if (v && !/^[A-Za-z0-9]{10,40}$/.test(v)) return fail("Voice ID tidak valid. Salin dari ElevenLabs: Voices → pilih suara → Copy Voice ID.", 400);
          st.voice_id = v;
        }
        if (Number.isFinite(Number(b.monthly_limit)) && b.monthly_limit !== null && b.monthly_limit !== "") st.monthly_limit = Math.max(500, Math.min(1000000, Math.round(Number(b.monthly_limit))));
        if (typeof b.auto_audio === "boolean") st.auto_audio = b.auto_audio;
        await writeJson(env, TTS_KEY, st);
      } else if (method !== "GET") return fail("Method not allowed", 405);
      return json({ ok: true, data: { configured: ttsConfigured(env), voice_id: st.voice_id, model_id: st.model_id, monthly_limit: st.monthly_limit, auto_audio: st.auto_audio !== false, used: usedThisMonth(st), month: month() } });
    }
    if (path.endsWith("/audio")) {
      if (method === "POST") {
        if (/multipart\/form-data/i.test(request.headers.get("content-type") || "")) return json({ ok: true, data: await uploadAudio(env, request) });
        let b; try { b = await request.json(); } catch { b = {}; }
        return json({ ok: true, data: await makeAudio(env, String(b && b.id || "")) });
      }
      if (method === "GET") {
        const id = url.searchParams.get("id") || "";
        if (!/^n-[a-z0-9]+$/.test(id)) return fail("ID naskah tidak valid", 400);
        if (url.searchParams.get("words") === "1") { // waktu tiap kata (untuk subtitle video)
          const w = await env.MEDIA.get(`${AUDIO_PREFIX}${id}.words.json`);
          return w ? new Response(w.body, { headers: { "content-type": "application/json", "cache-control": "private, no-store" } }) : fail("Waktu kata belum ada", 404);
        }
        const obj = await env.MEDIA.get(`${AUDIO_PREFIX}${id}.mp3`);
        if (!obj) return fail("Audio belum dibuat", 404);
        const dl = url.searchParams.get("download") === "1";
        return new Response(obj.body, { headers: { "content-type": "audio/mpeg", "cache-control": "private, no-store", ...(dl ? { "content-disposition": `attachment; filename="onivla-narasi-${id}.mp3"` } : {}) } });
      }
      return fail("Method not allowed", 405);
    }
  } catch (e) { return json({ ok: false, error: String(e && e.message || e).slice(0, 300) }, (e && e.status) || 502); }
  return fail("Not found", 404);
}
