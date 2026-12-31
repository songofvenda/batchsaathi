"""CDSCO PDFs + portal JSON -> one structured ledger, split into a base file and monthly deltas."""
import re, json, glob, datetime, pathlib, hashlib, collections
import pdfplumber
ROOT = pathlib.Path(__file__).parent.parent; RAW = ROOT/"data"/"raw"
MON = {m: i+1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
HEAD = [("sno", r"^s\.?\s*no"), ("batch", r"batch"), ("mfg", r"manufa.*(date|ture$|ure$)|date ?of ?manu"), ("exp", r"expiry"),
        ("maker", r"manufactured ?by"), ("reason", r"nsq result|reason"), ("lab", r"reported ?by|drawn"), ("reply", r"reply"),
        ("remarks", r"remarks"), ("product", r"product|name ?of|drug")]

def clean(s): return re.sub(r"\s+", " ", s or "").strip()
def join(s):
    """Un-wrap a table cell: 'Gastro-\\nResistant' stays hyphenated, other line breaks become spaces."""
    return clean(re.sub(r"-\s*\n\s*", "-", s or ""))
def norm_batch(s): return re.sub(r"[^A-Z0-9]", "", (s or "").upper())
def date(s):
    """08/2024, Apr-24, Jul-2024, 09/23, 01-08-2024, 'Feb- 2024' -> '2024-08'. Unknown -> ''."""
    s = re.sub(r"\s+", "", (s or "").lower())
    if re.fullmatch(r"4[3-9]\d{3}", s):      # CDSCO PDFs sometimes print the raw Excel serial, e.g. 46327
        d = datetime.date(1899, 12, 30) + datetime.timedelta(days=int(s)); return f"{d.year}-{d.month:02d}"
    y = lambda v: int(v) + 2000 if len(v) == 2 else int(v)
    m = re.search(r"([a-z]{3})[a-z]*[-/.,'’]*(\d{4}|\d{2})(?!\d)", s)
    if m and m[1] in MON: return f"{y(m[2])}-{MON[m[1]]:02d}"
    m = re.search(r"(?:\d{1,2}[-/.])?(\d{1,2})[-/.](\d{4}|\d{2})(?!\d)", s)
    if m and 1 <= int(m[1]) <= 12: return f"{y(m[2])}-{int(m[1]):02d}"
    m = re.search(r"(\d{4})[-/.](\d{1,2})", s)
    return f"{m[1]}-{int(m[2]):02d}" if m and 1 <= int(m[2]) <= 12 else ""

def expiry(s, mfg):
    """Expiry, including 'Best before 36 months from the date of Mfg.'"""
    e = date(s)
    if e or not mfg: return e
    t = clean(s).lower(); m = re.search(r"(\d+)\s*(months?|yrs?|years?)", t)
    if not m: return ""
    n = int(m[1]) * (1 if m[2].startswith("m") else 12); k = int(mfg[:4])*12 + int(mfg[5:]) - 1 + n
    return f"{k//12}-{k%12+1:02d}"

def header(row):
    cols = {}
    for i, c in enumerate(row):
        t = clean(c).lower(); flat = t.replace(" ", "").replace("-", "")
        if not t: continue
        for k, rx in HEAD:
            if k in cols: continue
            if re.search(rx, t) or re.search(rx.replace(" ?", "").replace(" ", ""), flat): cols[k] = i; break
    return cols if {"batch", "product", "maker"} <= cols.keys() else None

def parse_pdf(path):
    rows, cols, cur = [], None, None
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for t in page.extract_tables():
                for r in t:
                    h = header(r)
                    if h: cols, width = h, len(r); continue
                    if not cols or sum(bool(clean(c)) for c in r) < 1: continue
                    if len(r) != width:                      # layout shift between pages: realign from both ends
                        r = (r + [""]*width)[:width] if len(r) < width else [c for c in r if c is not None][:width]
                        r += [""]*(width-len(r))
                    get = lambda k: (r[cols[k]] or "") if k in cols else ""
                    if re.match(r"^\s*\d+\s*\.?\s*$", get("sno")):
                        cur = {k: get(k) for k in cols}
                        rows.append(cur)
                    elif cur is not None and not clean(get("sno")):   # a row cut by a page break or a split cell
                        for k in cols:
                            if clean(get(k)): cur[k] = (cur[k] + "\n" + get(k)).strip()
    return [{"product": join(r.get("product")), "batch": clean(re.sub(r"\s*\n\s*", "", r.get("batch") or "")), "mfg": date(r.get("mfg")),
             "exp": expiry(r.get("exp"), date(r.get("mfg"))), "maker": join(r.get("maker")), "reason": join(r.get("reason")), "lab": join(r.get("lab"))} for r in rows]

def pdf_meta(name):
    n = name.lower().replace("_", " ")
    m = re.search(r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ .-]*?(20)?(2[4-9])", n)
    if m: month = f"20{m[3]}-{MON[m[1]]:02d}"
    else: month = {"stat2025.pdf": "2025-03"}.get(name.lower(), "")
    return month, "spurious" if re.search(r"spurious|^md|list of|revise", n) else "nsq"

def portal_rows(path):
    kind, m = pathlib.Path(path).stem.split("_"); out = []
    for r in json.load(open(path, encoding="utf8")):
        brand = clean(r.get("str_brand_name")); p = clean(r.get("str_product_name") or r.get("product_name_from_dtl"))
        out.append({"product": p, "brand": "" if brand.upper() in ("NA", "N/A", "NIL", "-", "") else brand, "batch": clean(r.get("str_batch_no")),
            "mfg": date(r.get("dt_manufacturing_date")), "exp": date(r.get("dt_expiry_date")),
            "maker": clean(r.get("str_manufactured_by") or r.get("str_spurious_manufactured_by")),
            "reason": clean(r.get("str_nsq_result") or r.get("str_nsq_remarks") or r.get("str_nsq_category")),
            "lab": clean(r.get("str_reported_by_lab_or_state")), "month": date(m), "kind": kind, "src": "CDSCO portal"})
    return out

def split_batches(b):
    parts = [p.strip() for p in re.split(r"[,;&]|\band\b", b) if norm_batch(p)]
    return parts if len(parts) > 1 and all(len(norm_batch(p)) >= 4 for p in parts) else [b]

def main():
    rows = []
    for f in sorted(glob.glob(str(RAW/"portal"/"*.json"))): rows += portal_rows(f)
    for f in sorted(glob.glob(str(RAW/"pdf"/"*.pdf"))):
        name = pathlib.Path(f).name; month, kind = pdf_meta(name); got = parse_pdf(f)
        print(f"{len(got):4d} rows  {month} {kind:8s} {name}")
        rows += [dict(r, brand="", month=month, kind=kind, src=name) for r in got]
    seen, out, skipped = {}, [], 0
    for r in sorted(rows, key=lambda r: not r["exp"]):          # rows with an expiry first, so blanks can merge into them
        for b in split_batches(r["batch"]):
            nb = norm_batch(b)
            if len(nb) < 2 or re.fullmatch(r"NA|NIL|NOTAVAILABLE|NOTMENTIONED|NOTGIVEN|NONE", nb): skipped += 1; continue
            z = nb.lstrip("0") or nb                             # the portal stores 0431 as 431
            word = re.sub(r"[^a-z]", "", r["product"].lower())[:5]
            old = seen.get((z, r["exp"], r["kind"])) or (None if r["exp"] else seen.get((z, r["month"], word)))
            if old:
                for k in ("mfg", "brand", "lab", "reason"): old[k] = old[k] or r[k]
                if len(norm_batch(b)) > len(norm_batch(old["batch"])): old["batch"] = b
                if r["src"] not in old["src"]: old["src"].append(r["src"])
                continue
            new = dict(r, batch=b, src=[r["src"]], id=hashlib.sha1(f"{z}|{r['exp']}|{r['kind']}|{word if not r['exp'] else ''}".encode()).hexdigest()[:8])
            seen[(z, r["exp"], r["kind"])] = seen[(z, r["month"], word)] = new; out.append(new)
    out.sort(key=lambda r: (r["month"], r["id"]))
    months = sorted({r["month"] for r in out}); base_to = months[-3]
    L = ROOT/"app"/"ledger"; L.mkdir(parents=True, exist_ok=True)
    def dump(name, rs):
        s = json.dumps(rs, ensure_ascii=False, separators=(",", ":")); (L/name).write_text(s, encoding="utf8")
        return {"file": name, "rows": len(rs), "sha1": hashlib.sha1(s.encode()).hexdigest()}
    man = {"schema": 1, "months": months, "total": len(out), "base": dict(dump("base.json", [r for r in out if r["month"] <= base_to]), upto=base_to),
           "deltas": [dict(dump(f"delta-{m}.json", [r for r in out if r["month"] == m]), month=m) for m in months if m > base_to]}
    (L/"manifest.json").write_text(json.dumps(man, indent=1), encoding="utf8")
    print("ledger rows", len(out), "| no usable batch number:", skipped, "| duplicates merged:", len(rows)-len(out)-skipped)
    print(collections.Counter(r["kind"] for r in out), "missing expiry", sum(not r["exp"] for r in out))
if __name__ == "__main__": main()
