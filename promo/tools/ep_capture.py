# Episode capture: drive the stage from timeline.json with the virtual clock (vtcap.INIT) and
# save every frame of every shot to OUT/frames/<shot>/f0000.jpg. Shots already captured with the
# right frame count are skipped, so a crashed run resumes where it stopped.
# usage: python promo/tools/ep_capture.py EPISODE_JSON OUTDIR [shot_id,...]
import json, os, sys, time
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from vtcap import INIT  # noqa: E402

HIDE = ("(()=>{const st=document.createElement('style');st.id='__hide';"
        "st.textContent='body *:not(:has(canvas)):not(canvas){visibility:hidden!important}';"
        "document.head.appendChild(st);return 1})()")


def main(ep_path, out, only=None):
    ep = json.load(open(ep_path, encoding='utf-8'))
    tl = json.load(open(os.path.join(out, 'timeline.json'), encoding='utf-8'))
    fps = tl['fps']; w, h = tl['size']
    by_id = {s['id']: s for s in ep['shots']}
    todo = []
    for shot in tl['shots']:
        shot = {**shot, 'camera': by_id[shot['id']]['camera'], 'settle': by_id[shot['id']]['settle']}
        n = round(shot['dur'] * fps)
        d = os.path.join(out, 'frames', shot['id'])
        done = os.path.isdir(d) and len([f for f in os.listdir(d) if f.endswith('.jpg')]) == n
        if (only and shot['id'] not in only) or (not only and done):
            continue
        todo.append((shot, n, d))
    if not todo:
        print('all shots captured'); return
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': w, 'height': h})
        pg.on('crash', lambda: print('!! page crashed', flush=True))
        pg.add_init_script(INIT)
        pg.goto(ep['url']); time.sleep(12)
        pg.evaluate(HIDE)
        print('setup', pg.evaluate(''.join(ep['setup'])), flush=True)
        pg.evaluate('window.__vt.on()')

        def step(k, d=None):
            for i in range(k):
                pg.evaluate(f'window.__vt.step({1000 / fps})')
                if d is not None:
                    pg.wait_for_timeout(10)
                    pg.screenshot(path=os.path.join(d, f'f{i:04d}.jpg'), quality=92, type='jpeg', timeout=120000)

        for shot, n, d in todo:
            os.makedirs(d, exist_ok=True)
            for f in os.listdir(d):
                os.remove(os.path.join(d, f))
            t = time.time()
            pg.evaluate(f"({shot['camera']},1)")
            # talking flags follow the timeline: on for the shot's speakers, off for everyone else
            speakers = sorted({l['speaker'] for l in shot['lines']})
            pg.evaluate("(ids)=>{for(const c of ['zhou_shenxing','lin_zhiwan','su_yan','a_li','chen_mo','lu_ye'])"
                        "window.__ship3d.setTalking(c, ids.includes(c))}", speakers)
            step(max(1, round(shot['settle'] * fps)))
            step(n, d)
            print(f"{shot['id']:16} {n} frames in {round(time.time() - t)} s", flush=True)
        b.close()


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3].split(',') if len(sys.argv) > 3 else None)
