#!/usr/bin/env python3
"""Subtitle gaya Shorts (ASS): 1-3 kata per tampilan, huruf besar, kata yang sedang diucapkan kuning.
Diletakkan di atas area tombol/caption YouTube. Di adegan papan (sejarah: papan nama "SEJAK ...", bursa: papan kode saham, info: papan tulisan besar, adegan khas kedua: papan teks di lokasi)
subtitle pindah ke atas layar agar tidak menutupi papannya. usage: subs.py <words.json> <out.ass> [job.json]"""
import json, sys, re
words, out = json.load(open(sys.argv[1], encoding='utf-8')), sys.argv[2]
TOP_KINDS = {'sejarah', 'bursa', 'info'}
segs = json.load(open(sys.argv[3], encoding='utf-8')).get('segs', []) if len(sys.argv) > 3 else []
def top_at(t):
    f = t * 30
    return any(s['a'] <= f <= s['b'] and (s['kind'] in TOP_KINDS or s.get('board')) for s in segs)

def ts(t):
    t = max(0, t); h = int(t // 3600); m = int(t % 3600 // 60); s = t % 60
    return f'{h}:{m:02d}:{s:05.2f}'

groups, cur = [], []
for w in words:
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

head = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: S,Anton,124,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,1,0,1,9,4,2,90,150,780,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
open(out, 'w', encoding='utf-8').write(head + '\n'.join(ev) + '\n')
print(len(groups), 'kelompok kata')
