#!/usr/bin/env python3
"""Thumbnail Shorts 1080x1920: frame adegan pembuka + judul besar (Poppins + Playfair Display, OFL).
Teks hanya dari judul naskah (tidak mengarang klaim). Tanpa logo/tulisan OnivLa.
usage: thumb.py <frame.jpg> <job.json> <out.jpg>"""
import json, sys, re
from PIL import Image, ImageDraw, ImageFont, ImageFilter

src, jobf, out = sys.argv[1:4]
job = json.load(open(jobf, encoding='utf-8'))
FD = __file__.rsplit('/', 2)[0] + '/fonts/'
FONT, SERIF, KFONT = FD + 'Poppins-ExtraBold.ttf', FD + 'PlayfairDisplay-BlackItalic.ttf', FD + 'Poppins-SemiBold.ttf'
AMBER, IVORY, NAVY = (245, 186, 76), (247, 245, 243), (11, 22, 38)
W, H = 1080, 1920
frame = Image.open(src).convert('RGB').resize((W, H), Image.LANCZOS)
# frame diperkecil dan diletakkan di bawah; ruang atas (latar buram) untuk judul, agar papan nama tetap terlihat
K = 0.86; fw, fh = int(W * K), int(H * K)
im = frame.resize((int(W * 1.3), int(H * 1.3)), Image.LANCZOS).crop((int(W * .15), 0, int(W * .15) + W, H)).filter(ImageFilter.GaussianBlur(28))
im.paste(frame.resize((fw, fh), Image.LANCZOS), ((W - fw) // 2, H - fh))

def plain_name(n):
    n = re.sub(r'^(PT|CV)\.?\s+', '', n or '', flags=re.I)
    n = re.sub(r'\s*\(Persero\)', '', n, flags=re.I)
    return re.sub(r'\s+(Tbk|Persero|Limited|Ltd|Inc)\.?$', '', n, flags=re.I).strip()

def short_name(n, title=''):
    """Nama untuk pita "KISAH ...": utuh, tidak dipotong di tengah. Bila judul diawali sebagian nama perusahaan
    ("Aneka Tambang, ..." / "Kisah Alamtri, ..."), pakai bagian itu; bila tidak, nama tanpa PT/Tbk (maks. 3 kata)."""
    full = plain_name(n)
    if not full: return ''
    words = [w.lower() for w in full.split()]
    lead = re.sub(r'^(kisah|sejarah|cerita|fakta)\s+', '', re.split(r'\s*[,:—–-]\s+|\?', title or '', maxsplit=1)[0].strip(), flags=re.I)
    lw = [w.lower() for w in lead.split()]
    if lw and len(lw) <= 4 and words[:len(lw)] == lw: return lead
    return ' '.join(full.split()[:3])

title = (job.get('title') or '').strip()
co = short_name((job.get('company') or {}).get('name') or job.get('company') or '', title)
# "Indofood Sukses Makmur, Raja Makanan Indonesia" -> kicker "KISAH INDOFOOD SUKSES MAKMUR", judul "RAJA MAKANAN INDONESIA"
parts = re.split(r'\s*[,:—–-]\s+|\?\s*', title, maxsplit=1)
head = parts[1] if len(parts) > 1 and len(parts[1].split()) >= 2 else title
head = re.sub(r'[.!]+$', '', head).upper()
kicker = f'KISAH {co.upper()}' if co and co.upper() not in head else 'KISAH PERUSAHAAN'

# gelapkan bagian atas agar teks terbaca
shade = Image.new('L', (W, H), 0); sd = ImageDraw.Draw(shade)
for y in range(0, 760): sd.line([(0, y), (W, y)], fill=int(200 * max(0, 1 - y / 760) ** 1.2))
im = Image.composite(Image.new('RGB', (W, H), (8, 10, 20)), im, shade)
d = ImageDraw.Draw(im)

def fit_lines(text, maxw, start, minsize, maxlines=3):
    words = text.split()
    for size in range(start, minsize - 1, -6):
        f = ImageFont.truetype(FONT, size)
        lines, cur = [], ''
        for w in words:
            t = (cur + ' ' + w).strip()
            if d.textlength(t, font=f) <= maxw or not cur: cur = t
            else: lines.append(cur); cur = w
        lines.append(cur)
        if len(lines) <= maxlines and all(d.textlength(l, font=f) <= maxw for l in lines): return f, lines
    return f, lines

# pita amber kicker (Poppins, renggang)
for ks in range(46, 31, -2):  # kecilkan huruf bila nama panjang, jangan dipotong
    kf = ImageFont.truetype(KFONT, ks); kw = d.textlength(kicker, font=kf) + 4 * len(kicker)
    if kw <= W - 140: break
x0 = (W - kw) / 2 - 34; d.rounded_rectangle([x0, 64, x0 + kw + 68, 146], 41, fill=AMBER)
x = (W - kw) / 2
for ch in kicker: d.text((x, 105), ch, font=kf, fill=NAVY, anchor='lm'); x += d.textlength(ch, font=kf) + 4

# judul: baris terakhir Playfair Display miring amber (kata kunci), baris lain Poppins gading
f, lines = fit_lines(head, 1000, 150, 80)
lh = f.size * 1.08; y = 205 + lh / 2
for i, l in enumerate(lines):
    last = i == len(lines) - 1 and len(lines) > 1
    if last:
        t = l.title(); sz = int(f.size * 1.12)
        while sz > 60 and d.textlength(t, font=ImageFont.truetype(SERIF, sz)) > 1000: sz -= 4
        ff, col, txt = ImageFont.truetype(SERIF, sz), AMBER, t
    else: ff, col, txt = f, IVORY, l
    d.text((W / 2 + 5, y + 8), txt, font=ff, fill=(0, 0, 0), anchor='mm', stroke_width=8, stroke_fill=(0, 0, 0))
    d.text((W / 2, y), txt, font=ff, fill=col, anchor='mm', stroke_width=6, stroke_fill=NAVY)
    y += lh * (1.1 if last else 1)
im.save(out, quality=92)
print(head, '|', kicker)
