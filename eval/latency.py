"""Time to verdict in the real app: five demo packs, three rounds, first round dropped as warm-up."""
import asyncio, json, sys, pathlib, statistics as st, threading, functools, http.server, platform
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}
    def log_message(self, *a): pass
async def main():
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(ROOT/"app"))); threading.Thread(target=s.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome"); g = await b.new_page(viewport={"width": 390, "height": 844}); await g.goto(f"http://127.0.0.1:{s.server_port}/"); await g.wait_for_function("window.BS?.ready && crossOriginIsolated", timeout=60000)
        t = [await g.evaluate("async i=>(await BS.check(document.querySelectorAll('#samples img')[i])).ms", i) for _ in range(3) for i in range(5)][5:]; await b.close()
    o = {"median_s": round(st.median(t)/1000, 2), "min_s": round(min(t)/1000, 2), "max_s": round(max(t)/1000, 2), "scans": len(t), "device": "laptop, Intel Core i5-8265U (2018), Chrome, 4 threads"}; (ROOT/"eval"/"latency.json").write_text(json.dumps(o, indent=1)); print(o)
asyncio.run(main())
