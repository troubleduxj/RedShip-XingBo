# Deterministic geometry-flicker A/B: hide all crew, drive the main camera along a fixed
# scripted path (window.__ship3dCamOverride) and capture every frame. Same frames in any build,
# so differences come only from scene geometry / materials.
# usage: qa_path_ab.py BASE_URL OUTDIR
import sys, os, json, time
sys.path.insert(0, os.path.dirname(__file__))
from vtcap import INIT
from playwright.sync_api import sync_playwright

url, out = sys.argv[1], sys.argv[2]
FPS = 30
# corridor dolly on B and C decks (follow-camera height/offset), plus a slow push toward the A deck
PATHS = {
    'corridorB': dict(p0=[14, 0.9, 11.4], p1=[32, 0.9, 11.4], look=[0, -0.4, -6], near=5.2, sec=5),
    'corridorC': dict(p0=[12, -2.3, 11.0], p1=[30, -2.3, 11.0], look=[0, -0.4, -6], near=5.0, sec=5),
    'pushA':     dict(p0=[20, 4.6, 16.0], p1=[20, 4.2, 11.6], look=[2, -0.6, -6], near=5.6, sec=4),
}
HIDE = ("(()=>{const st=document.createElement('style');st.textContent='body *:not(:has(canvas)):not(canvas){visibility:hidden!important}';"
        "document.head.appendChild(st);let n=0;window.__ship3dScene.traverse(o=>{if(o.isSkinnedMesh||o.isSprite){o.visible=false;n++}});"
        "window.__ship3dWorld.setMode('local');for(const a of window.__ship3dWorld.crew){a.dwell=1e9}return n})()")
os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1920, 'height': 1080})
    pg.add_init_script(INIT)
    pg.goto(url + '/?page=watch&debug=1&seed=7'); time.sleep(12)
    pg.wait_for_function('!!window.__ship3dScene && !!window.__ship3dWorld', timeout=60000)
    pg.evaluate("window.__ship3d.focusDeck('B')")
    pg.evaluate('window.__vt.on()')
    print('hidden', pg.evaluate(HIDE), flush=True)
    for name, c in PATHS.items():
        d = os.path.join(out, name); os.makedirs(d, exist_ok=True)
        n = int(c['sec'] * FPS)
        for i in range(n + 10):
            t = max(0, i - 10) / n
            pos = [c['p0'][k] + (c['p1'][k] - c['p0'][k]) * t for k in range(3)]
            tgt = [pos[k] + c['look'][k] for k in range(3)]
            pg.evaluate('(o)=>{window.__ship3dCamOverride=o}', {'pos': pos, 'target': tgt, 'fov': 46, 'near': c['near'], 'roomCut': None})
            pg.evaluate(f'window.__vt.step({1000 / FPS})')
            if i >= 10:
                pg.wait_for_timeout(10)
                pg.screenshot(path=os.path.join(d, f'f{i - 10:04d}.jpg'), quality=92, type='jpeg')
        print(name, n, 'frames', flush=True)
    b.close()
