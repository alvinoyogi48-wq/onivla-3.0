#!/usr/bin/env python3
"""Subtitle gaya Shorts (ASS): 1-3 kata per tampilan; Poppins untuk teks, Playfair Display miring untuk kata penting, kata yang diucapkan amber.
Plus motion graphic: penanda bab tiap adegan, angka/nama besar dengan garis tergambar, bilah kemajuan tipis.
Diletakkan di atas area tombol/caption YouTube. Di adegan papan (sejarah: papan nama "SEJAK ...", bursa: papan kode saham, info: papan tulisan besar, adegan khas kedua: papan teks di lokasi)
subtitle pindah ke atas layar agar tidak menutupi papannya. usage: subs.py <words.json> <out.ass> [job.json]"""
import json, sys, re
words, out = json.load(open(sys.argv[1], encoding='utf-8')), sys.argv[2]
TOP_KINDS = {'sejarah', 'bursa', 'info', 'nama', 'peta', 'peringkat', 'usaha'}
segs = json.load(open(sys.argv[3], encoding='utf-8')).get('segs', []) if len(sys.argv) > 3 else []
# judul pembuka tampil 0-2,9 detik (lihat bawah): tidak ada tipografi kinetik di rentang itu
HOOK_T = min(2.9, segs[0]['b'] / 30) + 0.2 if segs and len(sys.argv) > 3 and not json.load(open(sys.argv[3], encoding='utf-8')).get('tanpaJudul') and (str(json.load(open(sys.argv[3], encoding='utf-8')).get('teaser') or '').strip() or str(json.load(open(sys.argv[3], encoding='utf-8')).get('title') or '').strip()) else 0
def top_at(t):
    f = t * 30
    return any(s['a'] <= f <= s['b'] and (s['kind'] in TOP_KINDS or s.get('board')) for s in segs)

def ts(t):
    t = max(0, t); h = int(t // 3600); m = int(t % 3600 // 60); s = t % 60
    return f'{h}:{m:02d}:{s:05.2f}'

# ---------- tipografi kinetik: angka dan nama penting muncul besar dan meletup saat diucapkan ----------
# Hanya di adegan tanpa papan/layar teks (subtitle di bawah), maks. 2 per adegan, jarak minimal 2,5 detik.
UNIT = re.compile(r'^(ribu|juta|miliar|triliun|ton|persen|%|km|hektare|negara|cabang|gerai|outlet|toko|karyawan|pengguna|nasabah)[.,!?;:]?$', re.I)
BULAN = re.compile(r'^(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)[.,!?;:]?$', re.I)
SKIP = {'BANK', 'GRUP', 'GROUP', 'PERUSAHAAN', 'PT', 'TBK', 'PADA', 'DI', 'DAN', 'YANG', 'INI', 'ITU', 'KINI', 'DULU', 'SEJAK', 'NAMANYA', 'ITULAH'}
# adegan yang punya papan/tanda di dalam dunia setinggi kata kinetik (aula bank, rak toko, papan tambang): tanpa kata kinetik
SIGNED = {'badai', 'layanan', 'produk', 'tambang', 'penutup'}  # penutup: papan nama sudah menampilkan nama & tahun (tidak dobel)
def seg_at(t):
    f = t * 30
    return next((s for s in segs if s['a'] <= f <= s['b']), None)
kin, last, per, used = [], -9.0, {}, set()
for i, w in enumerate(words):
    s = seg_at(w['s'])
    if not s or s['kind'] in TOP_KINDS or s['kind'] in SIGNED or s.get('board') or w['s'] - last < 2.5 or per.get(id(s), 0) >= 2 or w['s'] < HOOK_T: continue
    if s['kind'] == 'ekspor' and w['s'] * 30 > s['a'] + 0.5 * (s['b'] - s['a']): continue  # paruh akhir: bola dunia + cap negara di tengah layar
    raw = re.sub(r'[{}\\]', '', w['w']); core = raw.strip('.,!?;:"()')
    prev = words[i - 1]['w'] if i else '.'
    if re.search(r'\d', core):
        nxw = words[i + 1]['w'] if i + 1 < len(words) else ''
        if BULAN.match(nxw): continue  # tanggal ("18 Agustus") tidak dibuat besar; tahunnya sesudah ini boleh
        ph = [core]; e = w['e']; idx = [i]
        if re.match(r'^(peringkat|nomor|urutan|tahun|sejak)$', prev.strip('.,!?;:'), re.I): ph.insert(0, prev.strip('.,!?;:')); idx.insert(0, i - 1)
        for x in words[i + 1:i + 3]:
            if UNIT.match(x['w']): ph.append(x['w'].strip('.,!?;:')); e = x['e']; idx.append(words.index(x))
            else: break
        # "lebih dari 300" → "300+"; adegan gerai: satuan "GERAI" dari kalimatnya bila tidak diucapkan sesudah angka
        if i >= 2 and re.match(r'^lebih$', words[i - 2]['w'], re.I) and re.match(r'^dari$', prev, re.I): ph[ph.index(core)] = core + '+'
        if s['kind'] == 'gerai' and len(ph) == 1 and not re.match(r'^(18|19|20)\d\d$', core):
            m = re.search(r'\b(gerai|outlet|toko|kedai)', s.get('line', ''), re.I)
            if m: ph.append(m.group(1))
        txt, score = ' '.join(ph), 2
    elif s['kind'] != 'penutup' and re.match(r'^[A-Z][A-Za-z]{3,}$', core) and core.upper() not in SKIP and not re.search(r'[.!?]$', prev):
        nx = words[i + 1] if i + 1 < len(words) else None  # nama + angka sesudahnya ("Forbes 2023")
        if nx and re.search(r'\d', nx['w']) and not re.search(r'[,.;:]$', raw): txt, e, score, idx = core + ' ' + nx['w'].strip('.,!?;:'), nx['e'], 1, [i, i + 1]
        else: txt, e, score, idx = core, w['e'], 1, [i]
    else: continue
    kin.append((w['s'], max(w['s'] + 1.3, e + 0.35), txt.upper(), score)); last = w['s']; per[id(s)] = per.get(id(s), 0) + 1; used.update(idx)
# kata yang sedang tampil besar tidak diulang di subtitle bawah (kelompok kata diputus di situ)
groups, cur = [], []
for wi, w in enumerate(words):
    if wi in used:
        if cur: groups.append(cur); cur = []
        continue
    cur.append(w)
    txt = ' '.join(x['w'] for x in cur)
    if len(cur) >= 3 or len(txt) >= 15 or re.search(r'[.,!?;:]$', w['w']): groups.append(cur); cur = []
if cur: groups.append(cur)

# ---------- gaya sinematik: Poppins (teks) + Playfair Display (kata penting), palet gading-amber-teal ----------
IVORY, AMBER, TEAL, NAVY = '&H00F3F5F7&', '&H004CBAF5&', '&H00C8CF3F&', '&H0026160B&'
KEY = re.compile(r'^(\d[\d.,%]*|[A-Z][A-Za-z]{3,}|[A-Z]{2,})$')
def esc(t): return re.sub(r'[{}\\]', '', t)
def keyword(raw):
    core = raw.strip('.,!?;:"()')
    return bool(KEY.match(core)) and core.upper() not in SKIP
ev = []
for gi, g in enumerate(groups):
    end_g = g[-1]['e']
    nxt = groups[gi + 1][0]['s'] if gi + 1 < len(groups) else end_g + 0.6
    if nxt - end_g < 0.35: end_g = nxt
    top = top_at(g[0]['s'])
    for k, w in enumerate(g):
        a = w['s'] if k else g[0]['s']
        b = g[k + 1]['s'] if k + 1 < len(g) else end_g
        if b <= a: continue
        parts = []
        for j, x in enumerate(g):
            raw = esc(x['w'])
            if keyword(raw):  # kata penting: Playfair Display miring, amber saat diucapkan
                col = AMBER if j == k else IVORY
                parts.append('{\\fnPlayfair Display Black\\i1\\fs112\\c' + col + '}' + raw + '{\\fnPoppins ExtraBold\\i0\\fs90}')
            else:
                parts.append('{\\c' + (AMBER if j == k else IVORY) + '}' + raw.upper())
        # kelompok baru muncul: naik 18 px + lepas blur; kata berikutnya hanya berganti warna
        anim = '{\\fad(70,0)\\blur6\\t(0,140,\\blur0)}' if k == 0 else ''
        sg = seg_at(g[0]['s'])
        top = top and g[0]['s'] >= HOOK_T  # selama judul pembuka tampil, subtitle tidak naik ke atas (bertabrakan dengan judul)
        # detik-detik pertama kamera dekat wajah Alvino: subtitle turun ke bawah badan agar wajah tidak tertutup
        y = 470 if top else 1700 if g[0]['s'] < HOOK_T else 1700 if sg and sg['kind'] == 'penutup' else 1330  # penutup berakhir dekat wajah Alvino: subtitle di bawah badan agar wajah tidak tertutup
        if sg and sg.get('suby'): y = sg['suby']  # episode khusus: posisi subtitle supaya tidak menimpa tulisan di adegan
        ev.append(f'Dialogue: 0,{ts(a)},{ts(b)},S,,0,0,0,,{{\\an5\\move(540,{y + (18 if k == 0 else 0)},540,{y},0,140)}}{anim}' + ' '.join(parts))

# ---------- motion graphic: penanda bab di awal tiap adegan (garis teal tergambar + nomor + label) ----------
LABEL = {'sejarah': 'AWAL MULA', 'info': 'FAKTA', 'layanan': 'LAYANAN', 'usaha': 'BIDANG USAHA', 'nama': 'ANAK USAHA', 'produk': 'PRODUK',
         'ekspor': 'GLOBAL', 'gerai': 'JUMLAH GERAI', 'bursa': 'BURSA SAHAM', 'peta': 'JANGKAUAN', 'peringkat': 'PERINGKAT', 'produksi': 'PRODUKSI'}  # penutup tanpa penanda (papan nama ada di kiri atas)
n = 0
for s in segs:
    lab = (s.get('head') if s['kind'] == 'usaha' and s.get('head') else LABEL.get(s['kind']))
    lab = s.get('label', lab)  # episode khusus menentukan labelnya sendiri
    if not lab or (s['b'] - s['a']) < 75: continue
    a = max(s['a'] / 30 + 0.15, HOOK_T); b = min(s['b'] / 30, a + 2.6)
    if b - a < 1.2: continue  # adegan tertutup judul pembuka: tanpa penanda
    n += 1
    ev.append(f'Dialogue: 2,{ts(a)},{ts(b)},T,,0,0,0,,{{\\an7\\pos(84,262)\\c{TEAL}\\bord0\\shad0\\p1\\fscx0\\t(0,260,\\fscx100)\\fad(0,220)}}m 0 0 l 170 0 170 7 0 7{{\\p0}}')
    ev.append(f'Dialogue: 2,{ts(a)},{ts(b)},T,,0,0,0,,{{\\an1\\move(84,252,84,246,0,260)\\fnPlayfair Display Black\\i1\\fs96\\c{AMBER}\\fad(160,220)}}{n:02d}')
    ev.append(f'Dialogue: 2,{ts(a + 0.08)},{ts(b)},T,,0,0,0,,{{\\an7\\move(60,292,84,292,0,300)\\fnPoppins SemiBold\\fs44\\fsp6\\c{IVORY}\\fad(200,220)}}{esc(lab)}')

# ---------- pembuka 3 detik pertama: judul pemancing rasa ingin tahu, besar, langsung tampil di frame 0 ----------
job = json.load(open(sys.argv[3], encoding='utf-8')) if len(sys.argv) > 3 else {}
title = re.sub(r'[{}\\]', '', str(job.get('title') or '')).strip()
# teaser 2-5 kata (terbaca < 1 detik) lebih kuat dari judul panjang; tanpa teaser judul tetap dipakai
teaser = re.sub(r'[{}\\]', '', str(job.get('teaser') or '')).strip()
short = bool(teaser)
if short: title = teaser
if job.get('tanpaJudul'): title = ''  # gambar pembuka sudah menjelaskan sendiri
HOOK_END = 2.9
if title and segs:
    hook_end = min(HOOK_END, segs[0]['b'] / 30)
    words_t, lines, cur = title.split(), [], ''
    for w in words_t:
        t = (cur + ' ' + w).strip()
        if len(t) <= (12 if short else 17) or not cur: cur = t
        else: lines.append(cur); cur = w
    lines.append(cur); lines = lines[:4]
    fs = (136 if len(lines) <= 2 else 116) if short else 112 if len(lines) <= 3 else 96
    txt = '\\N'.join(('{\\c' + AMBER + '}' if i == len(lines) - 1 else '') + l for i, l in enumerate(lines))
    # detik pertama langsung "nendang": judul sudah penuh di frame 0 (tanpa fade masuk), meletup besar lalu mantul ke ukuran normal
    ev.append(f'Dialogue: 4,{ts(0)},{ts(hook_end)},K,,0,0,0,,{{\\an5\\pos(540,420)\\fs{fs}\\c{IVORY}\\fscx122\\fscy122\\t(0,150,\\fscx95\\fscy95)\\t(150,280,\\fscx100\\fscy100)\\fad(0,220)}}{txt}')
    # format seri: nama seri + nomor episode kecil di atas judul (bukan logo; teks biasa)
    ser = job.get('series') or {}
    if ser.get('name'):
        lab = esc(str(ser['name'])).upper() + (f"  #{int(ser['ep'])}" if str(ser.get('ep', '')).isdigit() else '')
        # label seri baru muncul 1,2 detik: detik pertama hanya satu pesan besar (tidak ramai)
        ev.append(f'Dialogue: 4,{ts(min(1.2, hook_end - 0.5))},{ts(hook_end)},T,,0,0,0,,{{\\an5\\pos(540,{420 - len(lines) * fs // 2 - 70})\\fnPoppins SemiBold\\fs40\\fsp5\\c{TEAL}\\fad(180,220)}}{lab}')

# ---------- akhir video: pertanyaan pilihan (ajakan berkomentar) 3 detik terakhir ----------
ask = re.sub(r'[{}\\]', '', str(job.get('ask') or '')).strip()
CARD = []  # kartu pertanyaan diam di layar: titik ukur di kartu membuat kamera tampak berhenti, jadi tidak dinilai sebagai gerak kamera
if ask and segs:
    dur = segs[-1]['b'] / 30; a0 = max(dur - 3.2, segs[-1]['a'] / 30 + 0.5); CARD = [[a0, dur]]
    q_lines, cur = [], ''
    for w in ask.split():
        t = (cur + ' ' + w).strip()
        if len(t) <= 20 or not cur: cur = t
        else: q_lines.append(cur); cur = w
    q_lines.append(cur); q_lines = q_lines[:4]
    h = 70 + len(q_lines) * 96 + 90
    y0 = max(150, 440 - h // 2)
    ev.append(f'Dialogue: 5,{ts(a0)},{ts(dur)},T,,0,0,0,,{{\\an7\\pos(80,{y0})\\c{NAVY}\\alpha&H30&\\bord0\\shad0\\fad(150,0)\\p1}}m 24 0 l 896 0 b 909 0 920 11 920 24 l 920 {h - 24} b 920 {h - 11} 909 {h} 896 {h} l 24 {h} b 11 {h} 0 {h - 11} 0 {h - 24} l 0 24 b 0 11 11 0 24 0{{\\p0}}')
    ev.append(f'Dialogue: 6,{ts(a0)},{ts(dur)},T,,0,0,0,,{{\\an8\\pos(540,{y0 + 40})\\fnPoppins ExtraBold\\fs80\\c{IVORY}\\fscx90\\fscy90\\t(0,200,\\fscx100\\fscy100)\\fad(150,0)}}' + '\\N'.join(esc(l) for l in q_lines))
    ev.append(f'Dialogue: 6,{ts(a0 + 0.4)},{ts(dur)},T,,0,0,0,,{{\\an2\\pos(540,{y0 + h - 30})\\fnPoppins SemiBold\\fs44\\fsp3\\c{AMBER}\\fad(200,0)}}TULIS JAWABANMU DI KOMENTAR')

# ---------- tipografi kinetik: angka/nama besar Playfair Display + garis amber yang tergambar ----------
print(len(kin), 'kata tipografi kinetik')
# waktu animasi teks besar (judul pembuka + kata kinetik) untuk cek kamera: gerak teks bukan gerak kamera (tools/cek/tenang.py --teks)
# jumlah (bukan tahun/urutan) dihitung naik dari 0 dalam ±0,5 detik: "300+ GERAI" → 0 … 300+ GERAI
FADE_IN = '\\fad(60,0)'
def count_of(txt):
    m = re.match(r'^(\d{2,4})(\+?)( .*)?$', txt)
    if not m or re.match(r'^(18|19|20)\d\d$', m.group(1)) and not m.group(2) and not m.group(3): return None
    return int(m.group(1)), m.group(2) + (m.group(3) or '')
json.dump(CARD + [[0.0, 0.45]] * bool(title and segs) + [[a, a + (0.6 if count_of(txt) else 0.45)] for a, b, txt, score in kin], open(out + '.teks.json', 'w'))
for a, b, txt, score in kin:
    fs = int(min(176, 1500 / max(4, len(txt) * 0.6)))
    cnt = count_of(txt)
    if cnt:
        N, rest = cnt; steps = 12
        for k in range(steps):
            v = round(N * (1 - (1 - k / steps) ** 2)); fi = '' if k else FADE_IN
            ev.append(f'Dialogue: 1,{ts(a + k * 0.045)},{ts(a + (k + 1) * 0.045)},K,,0,0,0,,{{\\an5\\pos(540,664)\\fs{fs}{fi}}}{v}{esc(rest.lstrip('+'))}')
        a = a + steps * 0.045; b = max(b, a + 1.6)  # angka akhir tetap terbaca
        ev.append(f'Dialogue: 1,{ts(a)},{ts(b)},K,,0,0,0,,{{\\an5\\pos(540,664)\\fs{fs}\\fscx112\\fscy112\\t(0,160,\\fscx100\\fscy100)\\fad(0,200)}}{esc(txt)}')
    else:
        ev.append(f'Dialogue: 1,{ts(a)},{ts(b)},K,,0,0,0,,{{\\an5\\move(540,700,540,664,0,260)\\fs{fs}\\blur10\\t(0,220,\\blur0)\\fscx92\\fscy92\\t(0,260,\\fscx100\\fscy100)\\fad(60,200)}}{esc(txt)}')
    ev.append(f'Dialogue: 2,{ts(a + 0.12)},{ts(b)},T,,0,0,0,,{{\\an5\\pos(540,{664 + fs // 2 + 26})\\c{AMBER}\\bord0\\shad0\\p1\\fscx0\\t(0,300,\\fscx100)\\fad(0,200)}}m -160 0 l 160 0 160 6 -160 6{{\\p0}}')

# ---------- bilah kemajuan tipis di atas (motion graphic) ----------
if segs:
    dur = segs[-1]['b'] / 30
    ev.append(f'Dialogue: 3,{ts(0)},{ts(dur)},T,,0,0,0,,{{\\an7\\pos(0,0)\\c{AMBER}\\alpha&H30&\\bord0\\shad0\\p1\\fscx0\\t(0,{int(dur * 1000)},\\fscx100)}}m 0 0 l 1080 0 1080 8 0 8{{\\p0}}')

# catatan kecil sepanjang video (episode khusus), mis. "Bukan ajakan beli atau jual saham"
if segs and job.get('catatan'):
    ev.append(f"Dialogue: 2,{ts(0)},{ts(segs[-1]['b'] / 30 + 1)},T,,0,0,0,,{{\\an5\\pos(540,1840)\\fs34\\alpha&H18&}}{esc(job['catatan'])}")

# catatan kecil pojok kiri bawah (episode khusus): [[teks, detik mulai atau nama peristiwa, y]]
for t, a, y in job.get('pojok') or []:
    a = (job.get('peristiwa') or {}).get(a, 0) / 30 if isinstance(a, str) else a
    ev.append(f"Dialogue: 2,{ts(a)},{ts(segs[-1]['b'] / 30 + 1)},T,,0,0,0,,{{\\an1\\pos(56,{y})\\fs36}}{esc(t)}")

head = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: S,Poppins ExtraBold,90,&H00F7F5F3,&H00F7F5F3,&H5026160B,&H7026160B,0,0,0,0,100,100,1,0,1,5,5,5,90,90,0,1
Style: K,Playfair Display Black,176,&H004CBAF5,&H004CBAF5,&H4026160B,&H6026160B,0,1,0,0,100,100,0,0,1,6,7,5,60,60,0,1
Style: T,Poppins SemiBold,34,&H00F7F5F3,&H00F7F5F3,&H5026160B,&H8026160B,0,0,0,0,100,100,0,0,1,3,3,7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
open(out, 'w', encoding='utf-8').write(head + '\n'.join(ev) + '\n')
print(len(groups), 'kelompok kata')
