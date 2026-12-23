"""Mevsim, çatı/duvar boyası, bahçe süsü ve uygulama simgesi görsellerini mevcut çizimlerden üretir.

Kullanım: python3 scripts/gorsel-uret.py   (Pillow gerekir; çıktılar public/game/ ve public/icons/ altına yazılır)
"""
import random
from pathlib import Path
from PIL import Image, ImageDraw

KOK = Path(__file__).resolve().parent.parent / "public"
OYUN = KOK / "game"
CATI = {"kiremit": "#b1512f", "yosun": "#4f8a4b", "mor": "#7a56b8", "altin": "#f2c46d"}
DUVAR = {"kirec": "#e9dfc6", "gok": "#6f9cc4", "gul": "#c98294"}
# Çatı: dış üçgenden iç alın üçgeni çıkarılır. Kapı boyanmaz.
EVLER = {
    "evAhsap": dict(dis=[(24, 0), (0, 28), (0, 59), (6, 59), (27, 26), (47, 59), (54, 59), (54, 28), (32, 0)], kirmizi=True, kapi=(20, 60, 33, 83)),
    "evTas": dict(dis=[(26, 0), (0, 34), (0, 50), (6, 48), (27, 17), (50, 50), (57, 50), (57, 32), (30, 0)], kapi=(17, 56, 31, 83), baca=(34, 0, 50, 14)),
    "evSiva": dict(dis=[(23, 0), (0, 26), (0, 48), (7, 48), (26, 20), (46, 48), (54, 48), (54, 26), (31, 0)], kirmizi=True, kapi=(28, 62, 42, 83)),
    "evSaman": dict(dis=[(6, 5), (0, 36), (0, 45), (10, 45), (35, 24), (60, 45), (68, 47), (68, 36), (62, 5), (36, 2)], kapi=(28, 62, 45, 83), baca=None),
}


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def isik(p):
    return 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2]


def ac(ad):
    return Image.open(OYUN / f"{ad}.png").convert("RGBA")


def yaz(im, ad):
    im.save(OYUN / f"{ad}.png", optimize=True)


def boya(im, maske, renk, taban):
    """Maskedeki pikselleri kendi gölgelerini koruyarak renge boyar; sonuç yalnızca boyalı katmandır."""
    out = Image.new("RGBA", im.size)
    px, op = im.load(), out.load()
    degerler = sorted(isik(px[x, y]) for x, y in maske)
    ust = max(1, degerler[int(len(degerler) * 0.85)])
    for x, y in maske:
        k = taban + (1.05 - taban) * min(1, isik(px[x, y]) / ust)
        op[x, y] = tuple(min(255, int(c * k)) for c in renk) + (255,)
    return out


def evler():
    for ad, e in EVLER.items():
        im = ac(ad)
        px = im.load()
        w, h = im.size
        m = Image.new("L", im.size)
        ImageDraw.Draw(m).polygon(e["dis"], fill=255)
        mp = m.load()
        baca = e.get("baca")
        cati, duvar = set(), set()
        x0, y0, x1, y1 = e["kapi"]
        cati_alt = max(y for _, y in e["dis"])
        for y in range(h):
            for x in range(w):
                p = px[x, y]
                if p[3] < 128:
                    continue
                bacada = baca and baca[0] <= x <= baca[2] and baca[1] <= y <= baca[3] and x - 27 > y * 0.8
                if mp[x, y] and not bacada and (not e.get("kirmizi") or (p[0] > p[1] * 1.7 or isik(p) < 30)):
                    cati.add((x, y))
                elif not mp[x, y] and y > 24 and (y > cati_alt or 4 < x < w - 5) and not (x0 <= x <= x1 and y0 <= y <= y1) and isik(p) > 38:
                    duvar.add((x, y))
        for k, c in CATI.items():
            yaz(boya(im, cati, rgb(c), 0.42), f"{ad}Cati_{k}")
        for k, c in DUVAR.items():
            yaz(boya(im, duvar, rgb(c), 0.5), f"{ad}Duvar_{k}")
        # Kar: gökyüzüne bakan ilk pikseller, düzensiz kalınlıkta.
        rnd = random.Random(ad)
        kar = Image.new("RGBA", im.size)
        kp = kar.load()
        for x in range(w):
            ust = next((y for y in range(h) if px[x, y][3] >= 128), None)
            if ust is None or ust > cati_alt:
                continue
            kalin = rnd.choice([5, 6, 7, 8, 9])
            for y in range(ust, min(h, ust + kalin)):
                if px[x, y][3] >= 128:
                    kp[x, y] = (243, 246, 255, 255) if y - ust < kalin - 2 else (184, 198, 232, 255)
            for y in range(ust + kalin, cati_alt):
                if (x, y) in cati and rnd.random() < 0.07:
                    kp[x, y] = (214, 224, 248, 255)
        yaz(kar, f"{ad}Kar")


def yesil(p):
    return p[1] > p[0] * 1.08 and p[1] >= p[2] * 0.98


def cam_sirasi(op, w, gece):
    """Kışın köyün arkasındaki orman: karlı çamlar, sık ve düzenli."""
    gok = rgb("#232b4d") if gece else rgb("#8e9cc4")
    govde = [rgb(c) for c in (("#141b33", "#1a2340") if gece else ("#2b4552", "#35545c"))]
    kar = [rgb(c) for c in (("#7f8cbb", "#616d9e") if gece else ("#f4f7ff", "#c9d5ee"))]
    rnd = random.Random(12)
    for y in range(24):
        for x in range(w):
            op[x, y] = gok + (255,)
    for sira, (taban, adim) in enumerate(((17, 11), (23, 13))):
        x = -4 - sira * 5
        while x < w + 8:
            boy = rnd.randrange(14, 19)
            for i in range(boy):
                kat = i % 6
                yari = 1 + (i // 6) * 2 + kat * 0.75
                for dx in range(-int(yari), int(yari) + 1):
                    px_, py_ = x + dx, taban - boy + i
                    if 0 <= px_ < w and 0 <= py_ < 24:
                        uc = kat >= 4 and abs(dx) >= int(yari) - 1
                        ust = kat <= 1 and i // 6 < 3 and dx <= 0
                        op[px_, py_] = (kar[0] if ust else kar[1] if uc else govde[(sira + (dx > 0)) % 2]) + (255,)
            x += adim + rnd.randrange(-2, 3)


def zemin():
    for ad, gece in (("koyZeminGunduz", False), ("koyZeminGece", True)):
        im = ac(ad)
        w, h = im.size
        for mevsim in ("Kis", "Guz"):
            rnd = random.Random(mevsim + ad)
            out = im.copy()
            px, op = im.load(), out.load()
            for y in range(h):
                for x in range(w):
                    p = px[x, y]
                    l = isik(p)
                    cim = yesil(p) or (gece and y > 22 and p[2] > p[0] * 1.3 and l < 40)
                    if mevsim == "Kis":
                        acik, koyu = ((108, 122, 170), (90, 103, 152)) if gece else ((236, 241, 252), (212, 222, 243))
                        if cim or y < 24:
                            esik = 45 if gece else 90
                            op[x, y] = (acik if l > esik else koyu) + (255,)
                        else:
                            # Yollar ve meydan: ince, düzgün bir kar örtüsü; taşların çizgisi seçilir.
                            k = 0.42 if l > (50 if gece else 120) else 0.3
                            op[x, y] = tuple(int(a * (1 - k) + b * k) for a, b in zip(p, acik)) + (255,)
                    elif cim:
                        # Sonbahar: çimen solar, yer yer yaprak düşer.
                        r = rnd.random()
                        if r < 0.035:
                            c = rnd.choice([(196, 98, 45), (224, 154, 62), (150, 62, 48)])
                            op[x, y] = tuple(int(v * (0.5 if gece else 1)) for v in c) + (255,)
                        else:
                            op[x, y] = (min(255, int(p[0] * 1.45 + 14)), int(p[1] * 0.9), int(p[2] * 0.72), 255)
            if mevsim == "Kis":
                cam_sirasi(op, w, gece)
            yaz(out.convert("RGB"), f"{ad}{mevsim}")


def karik_yatagi(w, h, satir, kis, sinir="#2a1a18"):
    """Üstten görünen toprak yatak: yuvarlak köşe, düzenli karıklar, kışın sırtlarda kar."""
    im = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w - 1, h - 1), 4, fill=rgb(sinir) + (255,))
    d.rounded_rectangle((1, 1, w - 2, h - 3), 3, fill=rgb("#5b3a2a") + (255,))
    rnd = random.Random(w * h + kis)
    adim = (h - 4) / satir
    for i in range(satir):
        y0 = int(2 + i * adim)
        sirt = max(2, int(adim * 0.5))
        for x in range(2, w - 2):
            dalga = 1 if (x // 7 + i) % 3 == 0 else 0
            for y in range(y0 + dalga, min(h - 3, y0 + dalga + sirt)):
                ust = y == y0 + dalga
                renk = "#8a5c3c" if ust else "#744a32"
                if kis and y - y0 - dalga < max(1, sirt - 1):
                    renk = "#eef2fc" if ust else "#cbd6ee"
                if rnd.random() < 0.05:
                    renk = "#5b3a2a" if not kis else "#b9c6e6"
                im.putpixel((x, y), rgb(renk) + (255,))
    return im


FILIZ = ["y..y", ".yY.", ".Y.."]
LAHANA = ["..yy..", ".yhhy.", "yhyyhy", "YyyyyY", ".YYYY."]


def damga(im, desen, x, y, koyu=False):
    for j, s in enumerate(desen):
        for i, c in enumerate(s):
            if c != "." and 0 <= x + i < im.width and 0 <= y + j < im.height:
                renk = {"y": "#5fa052", "Y": "#2d5a3a", "h": "#a5cf6b"}[c]
                im.putpixel((x + i, y + j), rgb(renk) + (255,))


def bahceler():
    """Evlerin arkasındaki bahçe: çıplak, filizli ve büyümüş; hepsi aynı düzende."""
    for kis in (False, True):
        for ad in ("bahceToprak", "bahceFiliz", "bahce"):
            im = karik_yatagi(84, 59, 6, kis)
            for i in range(6):
                y = int(2 + i * 55 / 6)
                if ad == "bahceFiliz":
                    for x in range(6 + (i % 2) * 4, 78, 9):
                        damga(im, FILIZ, x, y - 1)
                elif ad == "bahce":
                    for x in range(4 + (i % 2) * 5, 76, 10):
                        damga(im, LAHANA, x, y - 1)
            yaz(im, ad + ("Kar" if kis else ""))


def tarla():
    """Gece tarla oyununun parçaları: çim zemin, ekin yatağı, çit ve su damlası."""
    for ek, acik, koyu, tuft in (("", "#24493f", "#1f4038", "#3a6a4c"), ("Guz", "#4a4426", "#413b22", "#8a5a30"), ("Kis", "#7482b4", "#6976a8", "#93a1cf")):
        rnd = random.Random("tarla" + ek)
        im = Image.new("RGBA", (96, 96), rgb(acik) + (255,))
        for _ in range(5):
            cx, cy = rnd.randrange(96), rnd.randrange(96)
            for x in range(-9, 10):
                for y in range(-5, 6):
                    if (x / 9) ** 2 + (y / 5) ** 2 < 0.9 + rnd.random() * 0.25:
                        im.putpixel(((cx + x) % 96, (cy + y) % 96), rgb(koyu) + (255,))
        for _ in range(46):
            x, y = rnd.randrange(95), rnd.randrange(94)
            for dx, dy in ((0, 0), (0, 1), (1, 1)):
                im.putpixel((x + dx, y + dy), rgb(tuft) + (255,))
        yaz(im, f"tarlaZemin{ek}")
        if ek != "Guz":
            yaz(karik_yatagi(64, 44, 4, False, "#dbe4f6" if ek else "#2a1a18"), f"tarlaYatak{ek}")
        cit = Image.new("RGBA", (32, 22))
        d = ImageDraw.Draw(cit)
        for y in (7, 14):
            d.rectangle((0, y, 31, y + 3), fill=rgb("#2a1a18"))
            d.rectangle((0, y, 31, y + 2), fill=rgb("#7a5136"))
            d.line((0, y, 31, y), fill=rgb("#f4f7ff" if ek == "Kis" else "#9a6b45"))
        for x in (4, 20):
            d.rectangle((x, 2, x + 7, 21), fill=rgb("#2a1a18"))
            d.rectangle((x + 1, 3, x + 6, 20), fill=rgb("#8a5c3c"))
            d.line((x + 2, 4, x + 2, 20), fill=rgb("#a9764c"))
            d.rectangle((x + 1, 2, x + 6, 4), fill=rgb("#f4f7ff" if ek == "Kis" else "#a9764c"))
        if ek != "Guz":
            yaz(cit, f"tarlaCit{ek}")
    damla = Image.new("RGBA", (16, 18))
    for y, s in enumerate(["......kk........", ".....kbbk.......", "....kbbbbk......", "....kbwbbk......", "...kbwbbbbk.....", "..kbwwbbbbbk....", "..kbwbbbbbBk....", ".kbbwbbbbbBBk...", ".kbbbbbbbbBBk...", ".kbbbbbbbBBBk...", "..kbbbbbBBBk....", "...kBBBBBBk.....", "....kkkkkk......"]):
        for x, c in enumerate(s):
            if c != ".":
                damla.putpixel((x, y), rgb({"k": "#14203c", "b": "#6fb7f2", "B": "#3f7fc4", "w": "#eaf6ff"}[c]) + (255,))
    yaz(damla.crop((0, 0, 14, 13)), "damla")


RENK = {
    "k": "#231b2e", "y": "#4f8a4b", "Y": "#2d5a3a", "r": "#c2304a", "p": "#d98ab0", "s": "#f2c46d", "m": "#8a62cf",
    "o": "#d97a32", "O": "#a8521f", "b": "#6b432c", "B": "#8f6240", "h": "#e0b45c", "H": "#b8863a", "w": "#f3e9d2", "g": "#5b6f9c",
}
SUSLER = {
    "susCicek": """
..r.....p.....s...
.rsr...pwp...sOs..
..r..m..p..r..s...
..y.msm.y.rsr.y...
.Yy..m..y..r..yY..
..yY.y.Yy..y.Yy...
.YyyYyYyyYYyYyyY..""",
    "susKorkuluk": """
.....kkkk.....
....kHHHHk....
...khhhhhhk...
.kkkkkkkkkkkk.
....kwwwwk....
....kwkwkk....
....kwwwwk....
.....krrk.....
hhkkkkrrkkkkhh
hhgggggggggghh
..kkgggsggkk..
....gggggg....
....ggrrgg....
....gggggg....
....kggggk....
....hkbbkh....
.....hbbh.....
......bb......
......bB......
......bB......
......bB......""",
    "susBalkabagi": """
.......yY.........
....oooYooo.......
...oOooOooOo...y..
..ooOooOooOoo.oYo.
..ooOsoOosOoooOoOo
..ooOooOooOoooOoOo
...oOssssoOo.oOoOo
....OoooooO...OOO.""",
    "tahta": """
BBb......bBB
kBBBb..bBBBk
.kbBBBBBBbk.
...kBBBBk...
.kbBBBBBBbk.
kBBBb..bBBBk
BBb......bBB
............
BBBBBBBBBBBB
bbbbbbbbbbbb
kkkkkkkkkkkk""",
}


def susler():
    for ad, cizim in SUSLER.items():
        satir = cizim.strip("\n").split("\n")
        im = Image.new("RGBA", (max(map(len, satir)), len(satir)))
        for y, s in enumerate(satir):
            for x, c in enumerate(s):
                if c != ".":
                    im.putpixel((x, y), rgb(RENK[c]) + (255,))
        yaz(im, ad)


def hava():
    """Yinelenen kar ve yağmur dokuları (CSS ile kaydırılır)."""
    rnd = random.Random(7)
    for ad, n in (("havaKar", 26), ("havaYagmur", 40)):
        im = Image.new("RGBA", (128, 128))
        for _ in range(n):
            x, y = rnd.randrange(128), rnd.randrange(128)
            if ad == "havaKar":
                b = rnd.choice([1, 1, 2])
                for dx in range(b):
                    for dy in range(b):
                        im.putpixel(((x + dx) % 128, (y + dy) % 128), (255, 255, 255, 230 if b == 2 else 170))
            else:
                for i in range(rnd.choice([5, 7, 9])):
                    im.putpixel(((x - i // 3) % 128, (y + i) % 128), (170, 196, 236, 150))
        yaz(im, ad)


def simge():
    """Uygulama simgesi: gece göğü, ay ve tek ışıklı ev."""
    s = 64
    im = Image.new("RGBA", (s, s), rgb("#1d1638") + (255,))
    d = ImageDraw.Draw(im)
    rnd = random.Random(3)
    for _ in range(26):
        im.putpixel((rnd.randrange(s), rnd.randrange(40)), (201, 191, 217, 255))
    d.ellipse((34, 8, 54, 28), fill=rgb("#f2c46d"))
    d.ellipse((41, 5, 59, 23), fill=rgb("#1d1638"))
    d.rectangle((0, 52, s, s), fill=rgb("#2d5a3a"))
    ev = ac("evAhsap").resize((32, 50), Image.NEAREST)
    im.alpha_composite(ev, (10, 8))
    d.rectangle((23, 34, 28, 38), fill=rgb("#f2c46d"))
    (KOK / "icons").mkdir(exist_ok=True)
    for b in (192, 512):
        im.resize((b, b), Image.NEAREST).convert("RGB").save(KOK / "icons" / f"icon-{b}.png", optimize=True)
    im.resize((180, 180), Image.NEAREST).convert("RGB").save(KOK / "icons" / "apple-touch-icon.png", optimize=True)
    # iPhone açılış ekranları; ölçüler src/lib/app-shell.ts içindeki listeyle aynı olmalı.
    for w, h, o in ((375, 667, 2), (414, 736, 3), (375, 812, 3), (414, 896, 2), (414, 896, 3), (390, 844, 3), (428, 926, 3),
                    (393, 852, 3), (430, 932, 3), (402, 874, 3), (420, 912, 3), (440, 956, 3)):
        acilis = Image.new("RGB", (w * o, h * o), rgb("#141026"))
        kare = im.resize((s * 2 * o, s * 2 * o), Image.NEAREST).convert("RGB")
        acilis.paste(kare, ((w * o - kare.width) // 2, (h * o - kare.height) // 2))
        acilis.quantize(32).save(KOK / "icons" / f"splash-{w * o}x{h * o}.png", optimize=True)
    genis = Image.new("RGB", (80, 80), rgb("#1d1638"))
    genis.paste(im.convert("RGB"), (8, 8))
    ImageDraw.Draw(genis).rectangle((0, 60, 80, 80), fill=rgb("#2d5a3a"))
    genis.paste(im.convert("RGB"), (8, 8))
    genis.resize((512, 512), Image.NEAREST).save(KOK / "icons" / "icon-maskable-512.png", optimize=True)


for adim in (evler, zemin, bahceler, tarla, susler, hava, simge):
    adim()
