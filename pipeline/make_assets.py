"""Voice clips (text taken from the app's own strings), icons and the five demo packs."""
import asyncio, json, re, subprocess, sys, pathlib
ROOT = pathlib.Path(__file__).parent.parent; sys.path.insert(0, str(ROOT/"eval"))
def voices():
    import edge_tts
    t = json.loads(subprocess.run(["node", "--input-type=module", "-e", "import {T} from './app/js/text.js';console.log(JSON.stringify(T,(k,v)=>typeof v=='function'?0:v))"], cwd=ROOT, capture_output=True, encoding="utf8").stdout)
    V = {"en": "en-IN-NeerjaNeural", "hi": "hi-IN-SwaraNeural", "mr": "mr-IN-AarohiNeural"}; sem = asyncio.Semaphore(4)
    async def one(l, v):
        async with sem:
            s = (t[l][v].lower() if l == "en" else t[l][v]) + ". " + t[l][v+"s"].replace("CDSCO", "सीडीएससीओ" if l != "en" else "C D S C O")
            for _ in range(3):
                try: await edge_tts.Communicate(s, V[l]).save(str(ROOT/"app"/"audio"/f"{l}_{v}.mp3")); return
                except Exception as e: err = e; await asyncio.sleep(1)
            print("voice failed", l, v, err)
    async def go(): await asyncio.gather(*[one(l, v) for l in V for v in ("MATCH", "NEAR", "NOT_LISTED", "UNREAD")])
    asyncio.run(go())
def icons():
    from PIL import Image, ImageDraw
    for s in (192, 512):
        im = Image.new("RGB", (s*2, s*2), (15, 47, 61)); d = ImageDraw.Draw(im); u = s*2/100
        d.rounded_rectangle([24*u, 30*u, 76*u, 70*u], 7*u, fill="white")
        for x, w in ((31, 3), (37, 1.5), (41, 4), (48, 2), (53, 1.5), (57, 4), (64, 2)): d.rectangle([x*u, 37*u, (x+w)*u, 53*u], fill=(15, 47, 61))
        d.rectangle([31*u, 58*u, 66*u, 62*u], fill=(27, 143, 120)); im.resize((s, s), Image.LANCZOS).save(ROOT/"app"/"icons"/f"icon-{s}.png")
def demo():
    import random, make_packs as m
    r = random.Random(5); L = [x for x in m.rows() if x["month"] >= "2026-06" and x["exp"] >= "2027-01" and x["mfg"] and x["kind"] == "nsq" and __import__("re").search(r"(?i)assay|dissol|impur|glycol", x["reason"]) and len(x["reason"]) < 60 and x["product"].isascii() and x["maker"].isascii() and 12 < len(x["product"]) < 45 and 6 <= len(m.norm(x["batch"])) <= 9 and x["batch"].isascii()]
    known = {m.norm(x["batch"]) for x in m.rows()}; r.shuffle(L); find = lambda w: next(x for x in L if w in x["product"].lower())
    a, b, c = find("syrup"), find("paracetamol"), find("tablet"); S = []
    S.append(dict(a, pack="bottle", dot=False, glare=False, blur=.6)); S.append(dict(b, pack="strip", dot=True, glare=False, blur=.8))
    for pack, p, mk, dot in (("carton", "Cetirizine Tablets IP 10 mg", "Example Remedies (test maker), Pune", False), ("strip", "Metformin Tablets IP 500 mg", "Sample Labs (test maker), Nashik", True), ("carton", c["product"], "Demo Pharma (test maker), Pune", True)):
        bt = m.fake_batch(r, c["batch"] if p == c["product"] else None)
        while m.norm(bt) in known: bt = m.fake_batch(r)
        S.append({"product": p, "maker": mk, "batch": bt, "mfg": "2026-03", "exp": "2028-02", "pack": pack, "dot": dot, "glare": False, "blur": .8})
    for i, s in enumerate(S, 1): m.render(s, 900+i).save(ROOT/"app"/"samples"/f"pack{i}.jpg", quality=85); print(i, s["pack"], s["product"], s["batch"], s["exp"], s.get("reason", ""))
if __name__ == "__main__":
    for f in sys.argv[1:] or ["voices", "icons", "demo"]: globals()[f]()
