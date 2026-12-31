"""Run the app's own OCR (same files the phone runs) over the packs in Chrome. Saves the raw lines so matching can be re-scored quickly."""
import json, sys, random, asyncio, pathlib, threading, functools, http.server, collections
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).parent.parent; split = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 4
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin"); self.send_header("Cross-Origin-Embedder-Policy", "require-corp"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(ROOT))); threading.Thread(target=srv.serve_forever, daemon=True).start()
async def main():
    S = json.loads((ROOT/"eval"/"packs.json").read_text(encoding="utf8"))[split]; out = [None]*len(S); order = list(range(len(S))); random.Random(1).shuffle(order); q = collections.deque(order)
    if len(sys.argv) > 3: q = collections.deque(order[:int(sys.argv[3])])
    async with async_playwright() as p:
        async def work():
            b = await p.chromium.launch(channel="chrome"); g = await b.new_page(); g.on("pageerror", lambda e: print("ERR", e))
            await g.goto(f"http://127.0.0.1:{srv.server_port}/app/eval.html"); await g.wait_for_function("window.ready", timeout=60000)
            while q: i = q.popleft(); out[i] = await g.evaluate("u=>ocr(u)", f"/eval/packs/{S[i]['file']}")
            await b.close()
        async def save():
            while True: await asyncio.sleep(20); (ROOT/"eval"/f"ocr_{split}.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf8"); print(sum(o is not None for o in out), flush=True)
        asyncio.create_task(save())
        await asyncio.gather(*[work() for _ in range(N)])
    (ROOT/"eval"/f"ocr_{split}.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf8"); ms = sorted(o["ms"] for o in out if o); print(split, len(out), "median ms", round(ms[len(ms)//2]))
asyncio.run(main())
