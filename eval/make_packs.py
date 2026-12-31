"""Synthetic medicine-pack photos: strips, cartons and bottles with listed and non-listed batches.
Every image is generated here (no third-party photos) and carries the words TEST SAMPLE."""
import json, random, re, sys, pathlib, math
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = pathlib.Path(__file__).parent.parent; OUT = ROOT/"eval"/"packs"; F = "C:/Windows/Fonts/"
SANS = ["arialbd.ttf", "verdanab.ttf", "tahomabd.ttf", "georgiab.ttf"]; MONO = ["consolab.ttf", "courbd.ttf", "arial.ttf", "arialbd.ttf"]
MON = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split()
font = lambda n, s: ImageFont.truetype(F+n, s)
norm = lambda s: re.sub(r"[^A-Z0-9]", "", s.upper())

def rows():
    L = ROOT/"app"/"ledger"; m = json.loads((L/"manifest.json").read_text()); r = []
    for f in [m["base"]] + m["deltas"]: r += json.loads((L/f["file"]).read_text(encoding="utf8"))
    return r
def fmt(d, r):
    y, m = d.split("-"); return r.choice([f"{m}/{y}", f"{MON[int(m)-1]}.{y}", f"{MON[int(m)-1]}-{y[2:]}", f"{MON[int(m)-1]} {y}", f"{m}/{y[2:]}"])
def shift(d, n): y, m = map(int, d.split("-")); k = y*12+m-1+n; return f"{k//12}-{k%12+1:02d}"

def dots(txt, h, col):
    """dot-matrix / inkjet print: low-resolution glyphs drawn as separate dots"""
    f = font("consolab.ttf", 13); w = int(f.getlength(txt))+2; im = Image.new("L", (w, 15), 0); d = ImageDraw.Draw(im); d.fontmode = "1"; d.text((1, 0), txt, 255, font=f)
    a = np.array(im); s = h/11; out = Image.new("RGBA", (int(w*s)+2, int(15*s)+2), (0,)*4); d = ImageDraw.Draw(out)
    for y, x in zip(*np.nonzero(a > 127)): d.ellipse([x*s, y*s, x*s+s*1.02, y*s+s*1.02], fill=col)
    return out

def wrap(d, t, f, w):
    out, cur = [], ""
    for x in t.split():
        if d.textlength((cur+" "+x).strip(), font=f) > w and cur: out.append(cur); cur = x
        else: cur = (cur+" "+x).strip()
    return out+[cur]

def render(p, seed, clean=False, qr=None):
    r = random.Random(seed); kind = p["pack"]; W, H = {"carton": (1000, 640), "strip": (1100, 560), "bottle": (760, 900)}[kind]
    hue = r.choice([(24, 84, 150), (170, 40, 50), (20, 120, 90), (110, 60, 140), (200, 110, 20), (40, 50, 70)])
    base = {"carton": (250, 250, 248), "strip": (205, 209, 214), "bottle": (252, 250, 240)}[kind]; im = Image.new("RGB", (W, H), base); d = ImageDraw.Draw(im)
    if kind == "strip":
        for y in range(0, H, 7): d.line([(0, y), (W, y)], fill=(196, 200, 206))
        for x in range(70, W, 200):
            for y in (H-150, ): d.ellipse([x, y, x+120, y+110], fill=(214, 218, 223), outline=(176, 180, 188), width=3)
    else: d.rectangle([0, 0, W, 26], fill=hue); d.rectangle([0, H-40, W, H], fill=hue)
    x, y = 46, 50; name = re.sub(r"\s+", " ", p["product"])[:80]; f = font(r.choice(SANS), 46 if len(name) < 28 else 36)
    for l in wrap(d, name, f, W-92)[:3]: d.text((x, y), l, hue, font=f); y += int(f.size*1.18)
    y += 10; f2 = font("arial.ttf", 22)
    for l in wrap(d, "Mfd. by: "+re.sub(r"(?i)^m/s\.?\s*", "", p["maker"])[:110], f2, W-92)[:3]: d.text((x, y), l, (50, 50, 55), font=f2); y += 28
    d.text((x, y+4), r.choice(["Store below 30°C. Keep out of reach of children.", "Store in a cool, dry place. Protect from light."]), (80, 80, 84), font=font("arial.ttf", 18))
    y = max(y+50, {"carton": 330, "strip": 270, "bottle": 420}[kind]); bl = r.choice(["B.No.", "Batch No.", "B. No.:", "Batch No:", "LOT NO."]); ml, el = r.choice([("MFG.", "EXP."), ("Mfg. Date:", "Exp. Date:"), ("MFD:", "EXP:")])
    lines = [f"{bl} {p['batch']}"] + ([f"{ml} {fmt(p['mfg'], r)}"] if p["mfg"] else []) + ([f"{el} {fmt(p['exp'], r)}"] if p["exp"] else []) + [f"M.R.P. Rs. {r.randint(12, 480)}.{r.randint(10, 99)}"]
    if kind == "strip" and r.random() < .6 and len(lines) > 3: lines = [lines[0], lines[1]+"  "+lines[2], lines[3]]
    dm = p["dot"]; size = r.randint(30, 38); ink = (20, 20, 30)
    if not dm: d.rectangle([x-10, y-8, x+560, y+len(lines)*int(size*1.45)+8], fill=(255, 255, 255) if kind != "strip" else base)
    mf = font(r.choice(MONO), size)
    for l in lines:
        if dm: g = dots(l, size, ink+(255,)); im.paste(g, (x, y), g)
        else: d.text((x, y), l, ink, font=mf)
        y += int(size*1.45)
    if qr: im.paste(qr.resize((190, 190)), (W-240, H-260))
    d.text((W-210, H-32), "TEST SAMPLE", (255, 255, 255) if kind != "strip" else (90, 90, 96), font=font("arialbd.ttf", 20))
    # ---- photograph it ----
    pad = 60; bg = Image.new("RGB", (W+2*pad, H+2*pad), tuple(r.randint(90, 190) for _ in range(3))); bg.paste(im, (pad, pad)); im = bg
    if clean: return im
    w, h = im.size; j = lambda: r.uniform(0, .035); q = [(j()*w, j()*h), (w-j()*w, j()*h), (w-j()*w, h-j()*h), (j()*w, h-j()*h)]
    A = []; dst = [(0, 0), (w, 0), (w, h), (0, h)]
    for (X, Y), (u, v) in zip(dst, q): A += [[X, Y, 1, 0, 0, 0, -u*X, -u*Y], [0, 0, 0, X, Y, 1, -v*X, -v*Y]]
    im = im.transform((w, h), Image.PERSPECTIVE, np.linalg.solve(np.array(A), np.array(q).reshape(8)), Image.BICUBIC).rotate(r.uniform(-6, 6), Image.BICUBIC, fillcolor=(120, 120, 120))
    a = np.asarray(im).astype(np.float32); yy, xx = np.mgrid[0:h, 0:w]
    a *= (r.uniform(.6, 1.1) + r.uniform(-.25, .25)*(xx/w-.5) + r.uniform(-.25, .25)*(yy/h-.5))[..., None]
    if p["glare"]:
        gx, gy = r.uniform(.1, .9)*w, r.uniform(.3, .9)*h; g = np.exp(-(((xx-gx)/(w*r.uniform(.06, .16)))**2+((yy-gy)/(h*r.uniform(.06, .2)))**2)); a += (g*r.uniform(110, 210))[..., None]
    a += np.random.default_rng(seed).normal(0, r.uniform(2, 9), a.shape); im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    return im.filter(ImageFilter.GaussianBlur(p["blur"]))

def fake_batch(r, like=None):
    if like: # same style and length as a real one, but at least 3 characters different
        while True:
            b = "".join(r.choice("0123456789") if c.isdigit() else (r.choice("ABCDEFGHKLMNPRSTUVXYZ") if c.isalpha() and r.random() < .5 else c) for c in like)
            if sum(x != y for x, y in zip(b, like)) >= min(3, sum(c.isalnum() for c in like)-1): return b
    return r.choice(["", "A", "BT", "GT", "TCX", "SN"])+str(r.randint(23, 26))+r.choice(["", "A", "C", "-"])+str(r.randint(100, 9999))

def plan(split, n_list, n_not, n_sis, seed):
    r = random.Random(seed); L = [x for x in rows() if x["exp"] and x["mfg"] and x["product"] and "nvestig" not in x["maker"] and len(norm(x["batch"])) >= 4 and len(x["batch"]) <= 16 and x["product"].isascii()]
    known = {norm(x["batch"]) for x in rows()}; r.shuffle(L); S = []
    look = lambda: {"pack": r.choice(["carton", "strip", "bottle"]), "dot": r.random() < .45, "glare": r.random() < .35, "blur": round(r.choice([0, .6, 1, 1.4, 1.9, 2.4]), 1)}
    for i in range(n_list): x = L.pop(); S.append(dict(look(), truth="listed", id=x["id"], **{k: x[k] for k in ("product", "maker", "batch", "mfg", "exp")}))
    for i in range(n_not):   # a third share product and maker with a failed batch; a third share the product only; a third share neither batch style
        x, z, w = L.pop(), L.pop(), L.pop(); hard = i % 3; k = shift(x["mfg"], r.randint(-8, 8)); b = fake_batch(r, x["batch"] if hard < 2 else None)
        while norm(b) in known: b = fake_batch(r)
        S.append(dict(look(), truth="not", id="", hard=hard, product=x["product"] if hard < 2 else z["product"], maker=x["maker"] if hard == 0 else w["maker"], batch=b, mfg=k, exp=shift(k, r.choice([23, 35]))))
    for i in range(n_sis):   # sister batch: the next number on the same production line
        x = L.pop(); b = list(x["batch"]); j = max((k for k, c in enumerate(b) if c.isdigit()), default=None)
        if j is None: continue
        b[j] = str((int(b[j])+r.choice([1, 2, 3])) % 10); b = "".join(b)
        if norm(b) in known: continue
        S.append(dict(look(), truth="sister", id=x["id"], product=x["product"], maker=x["maker"], batch=b, mfg=x["mfg"], exp=x["exp"]))
    for i, s in enumerate(S): s["file"] = f"{split}_{i:03d}.jpg"; s["seed"] = seed*1000+i
    return S
def job(s): im = render(s, s["seed"]); im.save(OUT/s["file"], quality=random.Random(s["seed"]).randint(55, 90))
if __name__ == "__main__":
    OUT.mkdir(exist_ok=True); A = {"dev": plan("dev", 80, 100, 0, 7), "test": plan("test", 200, 200, 60, 2027)}
    (ROOT/"eval"/"packs.json").write_text(json.dumps(A, indent=0, ensure_ascii=False), encoding="utf8")
    with ProcessPoolExecutor(4) as ex: list(ex.map(job, A["dev"]+A["test"], chunksize=20))
    print({k: len(v) for k, v in A.items()})
