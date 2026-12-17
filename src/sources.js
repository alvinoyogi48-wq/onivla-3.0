// Membaca halaman sumber (https) menjadi teks bersih — dipakai Periset dan Pemeriksa fakta.
import { cleanText } from "./util.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
export const PER_SOURCE = 6000;

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

/** Teks bacaan dari HTML: tanpa skrip/gaya/navigasi, spasi dirapikan. */
export function htmlToText(html) {
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || "").replace(/\s+/g, " ").trim();
  const text = decode(String(html)
    .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|header|footer)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t\f\v ]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return { title, text };
}

/** Ambil satu sumber (https saja). Mengembalikan {url, title, text} atau melempar galat yang mudah dipahami. */
const WIKI_UA = "OnivLa-Periset/1.0 (https://onivla-3-0.alvinoyogi99.workers.dev)";

/** Kode saham BEI dari infobox artikel Wikipedia (traded_as = {{IDX|ANTM}} / {{BEI|BBHI}}); teks ekstrak tidak memuat infobox. "" bila tidak ada. */
export async function wikiTicker(host, title) {
  try {
    const r = await fetch(`https://${host}/w/index.php?title=${encodeURIComponent(String(title).replace(/ /g, "_"))}&action=raw`, { headers: { "user-agent": WIKI_UA }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return "";
    const m = /\|\s*traded_as\s*=[^\n]*?\{\{\s*(?:IDX|BEI)\s*\|\s*([A-Z]{4})\s*\}\}/.exec((await r.text()).slice(0, 60000));
    return m ? m[1] : "";
  } catch { return ""; }
}
/** Baris yang ditambahkan di depan teks sumber Wikipedia bila infobox memuat kode saham BEI. */
export const tickerLine = (tk) => (tk ? `Kode saham di Bursa Efek Indonesia (infobox Wikipedia): ${tk}.\n` : "");

/** Artikel Wikipedia → teks bersih lewat API resmi (lebih ringan dan rapi daripada HTML halaman). */
async function wikiExtract(u, max) {
  const title = decodeURIComponent(u.pathname.slice("/wiki/".length)).replace(/_/g, " ");
  const api = `https://${u.hostname}/w/api.php?format=json&formatversion=2&origin=*&action=query&prop=extracts&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}`;
  const r = await fetch(api, { headers: { "user-agent": WIKI_UA, accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Wikipedia menjawab HTTP ${r.status}`);
  const page = (await r.json())?.query?.pages?.[0] || {};
  const text = String(page.extract || "").trim();
  if (text.length < 200) throw new Error("artikel Wikipedia tidak ditemukan atau terlalu pendek");
  const tk = await wikiTicker(u.hostname, page.title || title);
  return { url: u.href, title: `${page.title || title} — Wikipedia`, text: (tickerLine(tk) + text).slice(0, max) };
}

export async function readSource(url, max = PER_SOURCE) {
  let u;
  try { u = new URL(url); } catch { throw new Error("bukan URL"); }
  if (u.protocol !== "https:") throw new Error("wajib https");
  if (/^[a-z-]+\.(m\.)?wikipedia\.org$/.test(u.hostname) && u.pathname.startsWith("/wiki/")) return wikiExtract(u, max);
  const r = await fetch(u.href, { headers: { "user-agent": UA, "accept-language": "id,en;q=0.8", accept: "text/html,*/*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`situs menjawab HTTP ${r.status}`);
  const type = r.headers.get("content-type") || "";
  if (!/html|text\/plain/i.test(type)) throw new Error(`bukan halaman teks (${type.split(";")[0] || "?"})`);
  const { title, text } = htmlToText((await r.text()).slice(0, 600000));
  if (text.length < 200) throw new Error("isi halaman terlalu sedikit (mungkin diblokir atau butuh JavaScript)");
  return { url: u.href, title: cleanText(title, 140) || u.hostname, text: text.slice(0, max) };
}

