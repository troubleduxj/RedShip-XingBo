# Deterministic capture: virtual clock + manual rAF stepping, one screenshot per frame.
# usage: vtcap.py URL OUTROOT SHOTS_JSON [WxH]   shots: [[name, js, settle_s, dur_s, hold_js?], ...]
import sys, os, json, time
from playwright.sync_api import sync_playwright
FPS = 30
INIT = """
(() => {
  const realNow = performance.now.bind(performance);
  let virt = null, q = [], id = 0;
  window.__vt = {
    on() { virt = realNow(); const d0 = Date.now(), v0 = virt; Date.now = () => d0 + (virt - v0); },
    step(ms) { virt += ms; const cbs = q; q = []; for (const [, cb] of cbs) { try { cb(virt); } catch (e) { console.error(e); } } return cbs.length; },
  };
  performance.now = () => (virt === null ? realNow() : virt);
  const realRaf = window.requestAnimationFrame.bind(window), realCaf = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { if (virt === null) return realRaf(cb); q.push([++id, cb]); return id; };
  window.cancelAnimationFrame = (h) => { q = q.filter(([i]) => i !== h); realCaf(h); };
})();
"""
if __name__ == '__main__':
    url, outroot, shots = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
    VW, VH = (int(x) for x in (sys.argv[4] if len(sys.argv) > 4 else "1920x1080").split("x"))
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-angle=d3d11","--enable-gpu","--ignore-gpu-blocklist"])
        pg = b.new_page(viewport={"width":VW,"height":VH})
        pg.add_init_script(INIT)
        pg.goto(url); time.sleep(10)
        pg.keyboard.press("h"); time.sleep(0.5)
        pg.evaluate("window.__vt.on()")
        def step(n, d=None, hold=None):
            for i in range(n):
                if hold and i % 10 == 0: pg.evaluate(hold)
                pg.evaluate(f"window.__vt.step({1000/FPS})")
                if d is not None:
                    pg.wait_for_timeout(15)
                    pg.screenshot(path=os.path.join(d, f"f{i:04d}.jpg"), quality=93, type="jpeg")
        step(3)
        for name, js, settle, dur, *hold in shots:
            hold = hold[0] if hold else None
            d = os.path.join(outroot, name); os.makedirs(d, exist_ok=True)
            t = time.time(); print(name, pg.evaluate(js), flush=True)
            step(int(settle*FPS), None, hold); step(int(dur*FPS), d, hold)
            print("  ", int(dur*FPS), "frames in", round(time.time()-t), "s", flush=True)
        b.close()
