#!/usr/bin/env python3
"""Subtitle gaya Shorts (ASS): 1-3 kata per tampilan, huruf besar, kata yang sedang diucapkan kuning.
Diletakkan di atas area tombol/caption YouTube. Di adegan papan (sejarah: papan nama "SEJAK ...", bursa: papan kode saham, info: papan tulisan besar, adegan khas kedua: papan teks di lokasi)
subtitle pindah ke atas layar agar tidak menutupi papannya. usage: subs.py <words.json> <out.ass> [job.json]"""
import json, sys, re
words, out = json.load(open(sys.argv[1], encoding='utf-8')), sys.argv[2]
TOP_KINDS = {'sejarah', 'bursa', 'info', 'nama', 'peta', 'peringkat', 'usaha'}
segs = json.load(open(sys.argv[3], encoding='utf-8')).get('segs', []) if len(sys.argv) > 3 else []
def top_at(t):
    f = t * 30
    return any(s['a'] <= f <= s['b'] and (s['kind'] in TOP_KINDS or s.get('board')) for s in segs)

def ts(t):
    t = max(0, t); h = int(t // 3600); m = int(t % 3600 // 60); s = t % 60
    return f'{h}:{m:02d}:{s:05.2f}'

# ---------- tipografi kinetik: angka dan nama penting muncul besar dan meletup saat diucapkan ----------
# Hanya di adegan tanpa papan/layar teks (subtitle di bawah), maks. 2 per adegan, jarak minimal 2,5 detik.
UNIT = re.compile(r'^(ribu|juta|miliar|triliun|ton|persen|%|km|hektare|negara|cabang|karyawan|pengguna|nasabah)[.,!?;:]?$', re.I)
SKIP = {'PT', 'TBK', 'PADA', 'DI', 'DAN', 'YANG', 'INI', 'ITU', 'KINI', 'DULU', 'SEJAK', 'NAMANYA', 'ITULAH'}
def seg_at(t):
    f = t * 30
    return next((s for s in segs if s['a'] <= f <= s['b']), None)
kin, last, per, used = [], -9.0, {}, set()
for i, w in enumerate(words):
    s = seg_at(w['s'])
    if not s or s['kind'] in TOP_KINDS or s.get('board') or w['s'] - last < 2.5 or per.get(id(s), 0) >= 2: continue
    raw = re.sub(r'[{}\\]', '', w['w']); core = raw.strip('.,!?;:"()')
    prev = words[i - 1]['w'] if i else '.'
    if re.search(r'\d', core):
        ph = [core]; e = w['e']; idx = [i]
        if re.match(r'^(peringkat|nomor|urutan|tahun|sejak)$', prev.strip('.,!?;:'), re.I): ph.insert(0, prev.strip('.,!?;:')); idx.insert(0, i - 1)
        for x in words[i + 1:i + 3]:
            if UNIT.match(x['w']): ph.append(x['w'].strip('.,!?;:')); e = x['e']; idx.append(words.index(x))
            else: break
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

YEL, WHT = '&H0000D4FF&', '&H00FFFFFF&'
ev = []
for gi, g in enumerate(groups):
    end_g = g[-1]['e']
    nxt = groups[gi + 1][0]['s'] if gi + 1 < len(groups) else end_g + 0.6
    if nxt - end_g < 0.35: end_g = nxt
    for k, w in enumerate(g):
        a = w['s'] if k else g[0]['s']
        b = g[k + 1]['s'] if k + 1 < len(g) else end_g
        if b <= a: continue
        parts = []
        for j, x in enumerate(g):
            t = re.sub(r'[{}\\]', '', x['w']).upper()
            parts.append(('{\\c' + (YEL if j == k else WHT) + '}') + t)
        pop = '{\\fscx112\\fscy112\\t(0,90,\\fscx100\\fscy100)}' if k == 0 else ''
        pos = '{\\an8}' if top_at(g[0]['s']) else ''
        ev.append(f'Dialogue: 0,{ts(a)},{ts(b)},S,,0,0,{300 if pos else 0},,{pos}{pop}' + ' '.join(parts))

print(len(kin), 'kata tipografi kinetik')
for a, b, txt, score in kin:
    fs = int(min(190, 1650 / max(4, len(txt) * 0.62)))
    rot = -4 if len(ev) % 2 else 4
    ev.append(f'Dialogue: 1,{ts(a)},{ts(b)},K,,0,0,0,,{{\\an5\\pos(540,640)\\fs{fs}\\frz{rot}\\fscx30\\fscy30\\t(0,130,\\fscx118\\fscy118)\\t(130,240,\\fscx100\\fscy100)\\fad(0,180)}}{txt}')

head = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: S,Anton,124,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,1,0,1,9,4,2,90,150,780,1
Style: K,Anton,180,&H0040D6FF,&H0040D6FF,&H00000000,&H90000000,0,0,0,0,100,100,2,0,1,12,6,5,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
open(out, 'w', encoding='utf-8').write(head + '\n'.join(ev) + '\n')
print(len(groups), 'kelompok kata')
