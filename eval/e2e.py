"""End-to-end check in Chrome: install, go offline, reload, scan the five demo packs, type a batch, use the log."""
import asyncio, json, pathlib, threading, functools, http.server, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).parent.parent; SHOT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}
    def log_message(self, *a): pass
async def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(ROOT/"app"))); threading.Thread(target=srv.serve_forever, daemon=True).start()
    U = sys.argv[2] if len(sys.argv) > 2 else f"http://127.0.0.1:{srv.server_port}/"
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome"); c = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="en-IN"); g = await c.new_page()
        g.on("pageerror", lambda e: print("PAGEERROR", e)); g.on("console", lambda m: m.type == "error" and print("CONSOLE", m.text[:200]))
        await g.goto(U); await g.wait_for_function("window.BS?.ready && crossOriginIsolated && navigator.serviceWorker.controller", timeout=90000)
        await g.wait_for_timeout(500); await c.set_offline(True); srv.shutdown(); await g.reload(); await g.wait_for_function("window.BS?.ready", timeout=60000)
        print("offline reload ok; isolated:", await g.evaluate("crossOriginIsolated"), "|", await g.inner_text("#net")); out = []
        for i in range(5):
            r = await g.evaluate("async i=>{document.querySelector('nav button').click();const r=await BS.check(document.querySelectorAll('#samples img')[i]);return [r.verdict,r.batch,r.exp,r.best?.row.batch,Math.round(r.ms)]}", i); out.append(r[0]); print(i+1, r)
            if SHOT and i in (0, 2): await g.screenshot(path=str(SHOT/f"res{i+1}.png"), full_page=True)
        assert out == ["MATCH", "MATCH", "NOT_LISTED", "NOT_LISTED", "NOT_LISTED"], out
        await g.evaluate("BS.check(document.querySelectorAll('#samples img')[1])"); await g.click("#keep"); await g.click("nav button:nth-child(2)"); assert "PCTJ26008" in await g.inner_text("#logList")
        await g.click("nav button:nth-child(1)"); await g.select_option("#lang", "en"); await g.click("#type"); await g.fill("#mB", "PCTJ2600B"); await g.fill("#mP", "Paracetamol"); await g.click("#dlg .dark"); await g.wait_for_timeout(400); print("typed PCTJ2600B ->", (await g.inner_text("#result h1")))
        if SHOT: await g.screenshot(path=str(SHOT/"near.png"), full_page=True); await g.click("nav button:nth-child(3)"); await g.wait_for_timeout(200); await g.screenshot(path=str(SHOT/"ledger.png")); await g.click("nav button:nth-child(1)"); await g.wait_for_timeout(300); await g.screenshot(path=str(SHOT/"home.png"))
        await b.close(); print("E2E OK")
asyncio.run(main())
