# Framing probe: portrait stage, virtual clock (same as vtcap.py), one still per shot.
# Real-time rendering of interiors at 1080x1920 is too slow headless for page.screenshot to
# get a frame, so rAF is driven manually: settle by stepping frames, then step one and capture.
# usage: ep_probe.py URL OUTDIR SHOTS_JSON [WxH]   shots: [[name, js, settle_s], ...]
import sys, os, json, time
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from vtcap import INIT  # noqa: E402  (vtcap only runs its capture under __main__)

url, outdir, shots = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
VW, VH = (int(x) for x in (sys.argv[4] if len(sys.argv) > 4 else "1080x1920").split("x"))
FPS = 30
HIDE = ("(()=>{const st=document.createElement('style');st.id='__hide';"
        "st.textContent='body *:not(:has(canvas)):not(canvas){visibility:hidden!important}';"
        "document.head.appendChild(st);return 1})()")
os.makedirs(outdir, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": VW, "height": VH})
    pg.on("crash", lambda: print("!! page crashed", flush=True))
    pg.on("console", lambda m: m.type in ("error", "warning") and "WebSocket" not in m.text and print("  console", m.type, m.text[:200], flush=True))
    pg.on("framenavigated", lambda f: f == pg.main_frame and print("  navigated", f.url, flush=True))
    pg.add_init_script(INIT)
    pg.goto(url); time.sleep(12)
    pg.evaluate(HIDE)
    pg.evaluate("window.__vt.on()")
    for name, js, settle in shots:
        t = time.time()
        print(name, pg.evaluate(js), flush=True)
        for _ in range(max(1, int(settle * FPS))):
            pg.evaluate(f"window.__vt.step({1000 / FPS})")
        pg.wait_for_timeout(30)
        pg.screenshot(path=os.path.join(outdir, f"{name}.jpg"), quality=85, type="jpeg", timeout=120000)
        print("  ", round(time.time() - t, 1), "s", flush=True)
    b.close()
