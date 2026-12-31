"""Download CDSCO alerts: the monthly PDFs (to Jun 2025) and the public portal JSON (after that)."""
import re, html, json, time, pathlib, urllib.parse, urllib.request, http.cookiejar
from concurrent.futures import ThreadPoolExecutor
RAW = pathlib.Path(__file__).parent.parent / "data" / "raw"
SITE, PORTAL = "https://cdsco.gov.in", "https://cdscoonline.gov.in/CDSCO"
MON = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split()
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def get(u):
    for i in range(3):
        try: return op.open(u, timeout=40).read()
        except Exception as e: err = e; time.sleep(1)
    print("FAILED", u, err); return b""

def portal(months):
    get(PORTAL + "/viewPublicNSQDrug")
    def one(job):
        kind, m = job
        ep = "filteredNsqDrugTable" if kind == "nsq" else "filteredSpuriousDrugTable"
        b = get(f"{PORTAL}/{ep}?month={m}&source=All&tab={kind}")
        try: rows = json.loads(b.decode("utf8","replace"), strict=False)["aaData"]
        except Exception as e: rows = None; print("  bad", kind, m, len(b), e)
        if rows: (RAW/"portal"/f"{kind}_{m}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf8")
        print(kind, m, None if rows is None else len(rows))
    with ThreadPoolExecutor(3) as ex: list(ex.map(one, [(k, m) for m in months for k in ("nsq", "spurious")]))

def pdfs(year):
    t = get(SITE + "/opencms/opencms/en/Notifications/Alerts/").decode("utf8", "ignore")
    jobs = []
    for r in re.findall(r"(?s)<tr.*?</tr>", t):
        txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", r))); h = re.search(r"num_id=([\w=]+)", r)
        if h and re.search(r"(?i)nsq|spurious|drug alert", txt) and str(year) in txt: jobs.append((txt.strip(), h[1]))
    def one(j):
        f = get(SITE + "/opencms/opencms/system/modules/CDSCO.WEB/elements/download_file_division.jsp?num_id=" + j[1]).decode("utf8", "ignore")
        m = re.search(r"src='([^']+)'", f)
        if not m: return
        b = get(SITE + urllib.parse.quote(m[1])); name = re.sub(r"[^\w.-]+", "_", m[1].split("/")[-1])
        if b[:4] == b"%PDF": (RAW/"pdf"/name).write_bytes(b)
        print(len(b), name, "|", j[0][:110])
    with ThreadPoolExecutor(3) as ex: list(ex.map(one, jobs))

if __name__ == "__main__":
    (RAW/"portal").mkdir(parents=True, exist_ok=True); (RAW/"pdf").mkdir(parents=True, exist_ok=True)
    portal([f"{m}-2025" for m in MON] + [f"{m}-2026" for m in MON])
    import sys
    if "--portal-only" not in sys.argv: pdfs(2025)
