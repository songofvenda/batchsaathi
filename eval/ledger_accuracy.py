"""Field accuracy of the PDF parser, scored against the CDSCO portal's own records for the same month.
Usage: ledger_accuracy.py 2025-06   (the held-out month)"""
import sys, json, glob, pathlib, re
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent/"pipeline"))
from build_ledger import *
from rapidfuzz import fuzz
def score(month, show=False):
    truth = [r for f in glob.glob(str(RAW/"portal"/"nsq_*.json")) for r in portal_rows(f) if r["month"] == month]
    got = [r for f in glob.glob(str(RAW/"pdf"/"*.pdf")) if pdf_meta(pathlib.Path(f).name) == (month, "nsq") for r in parse_pdf(f)]
    left, pairs = list(got), []
    sim = lambda t, g: 2*fuzz.ratio(norm_batch(t["batch"]), norm_batch(g["batch"])) + fuzz.token_set_ratio(t["product"].lower(), g["product"].lower()) + fuzz.token_set_ratio(t["maker"].lower(), g["maker"].lower()) + 50*(t["exp"] == g["exp"])
    cand = sorted(((sim(t, g), i, j) for i, t in enumerate(truth) for j, g in enumerate(got)), reverse=True); ui, uj = set(), set()
    for s, i, j in cand:
        if s < 300: break
        if i in ui or j in uj: continue
        ui.add(i); uj.add(j); pairs.append((truth[i], got[j]))
    sq = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
    ok = {"batch": lambda t, g: norm_batch(t["batch"]) == norm_batch(g["batch"]), "mfg": lambda t, g: t["mfg"] == g["mfg"], "exp": lambda t, g: t["exp"] == g["exp"],
          "product": lambda t, g: fuzz.partial_ratio(sq(t["product"]), sq(g["product"])) >= 90, "maker": lambda t, g: fuzz.partial_ratio(sq(t["maker"]), sq(g["maker"])) >= 90}
    res = {"month": month, "portal_rows": len(truth), "pdf_rows": len(got), "paired": len(pairs)}
    for k, f in ok.items():
        bad = [(t[k], g[k]) for t, g in pairs if not f(t, g)]; res[k] = round(1-len(bad)/max(1, len(pairs)), 4)
        if show: print(k, len(bad), bad[:6])
    return res
if __name__ == "__main__":
    for m in sys.argv[1:]: print(json.dumps(score(m, show="06" not in m)))
