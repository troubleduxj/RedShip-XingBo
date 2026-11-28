# Z-fighting locator: shoot a grid of rays from the current main camera and report every pair of
# *different* visible meshes hit within EPS of each other along the ray (coplanar overlap).
# Uses the same render-visibility rules as scene/debug/Probe.tsx (layers, batch-hidden originals,
# hidden ancestors, near plane). Prints the worst offenders grouped by mesh pair.
# usage: zfight.py URL SETUP_JS SHOT_JS [WxH] [EPS_m]
import json, sys, time
from playwright.sync_api import sync_playwright

url, setup, shot = sys.argv[1], sys.argv[2], sys.argv[3]
VW, VH = (int(x) for x in (sys.argv[4] if len(sys.argv) > 4 else '1920x1080').split('x'))
EPS = float(sys.argv[5]) if len(sys.argv) > 5 else 0.004

JS = r"""
(eps) => {
  const T = window.__ship3dTHREE, cam = window.__ship3dCamera, scene = window.__ship3dScene, BH = window.__ship3dBatchHidden;
  if (!T || !cam || !scene) return {error: 'hooks missing'};
  cam.updateMatrixWorld();
  const ray = new T.Raycaster(); ray.layers.enableAll();
  const dir = new T.Vector3(); cam.getWorldDirection(dir);
  const tmp = new T.Vector3();
  // same rules as Probe.tsx: skip merged meshes, use the batch-hidden originals (they carry names)
  const hiddenLayer = (o) => BH && BH.has(o) ? BH.get(o) : undefined;
  const shown = (o) => {
    if (!o.visible && hiddenLayer(o) === undefined) return false;
    for (let p = o.parent; p; p = p.parent) if (!p.visible) return false; return true;
  };
  const layerOk = (o) => { const l = hiddenLayer(o); return l !== undefined ? (cam.layers.mask & (1 << l)) !== 0 : (cam.layers.mask & o.layers.mask) !== 0; };
  const label = (o) => {
    const n = [o.name || o.type];
    for (let p = o.parent; p && n.length < 4; p = p.parent) if (p.name) n.push(p.name);
    const bb = new T.Box3().setFromObject(o); const sz = bb.getSize(new T.Vector3());
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    return n.join(' < ') + ` [${m?.name || m?.color?.getHexString?.() || ''} L${hiddenLayer(o) ?? Math.log2(o.layers.mask & -o.layers.mask)} ${sz.toArray().map(v => v.toFixed(2)).join('x')} @${bb.getCenter(new T.Vector3()).toArray().map(v => v.toFixed(2)).join(',')}]`;
  };
  const pairs = new Map(); let rays = 0, hitRays = 0;
  const N = 48, M = 27;
  for (let iy = 0; iy < M; iy++) for (let ix = 0; ix < N; ix++) {
    const x = (ix + 0.5) / N * 2 - 1, y = (iy + 0.5) / M * 2 - 1;
    ray.setFromCamera(new T.Vector2(x, y), cam); rays++;
    const hits = ray.intersectObject(scene, true).filter(h => {
      const o = h.object; if (!o.isMesh || o.userData.batchSize !== undefined || !shown(o) || !layerOk(o)) return false;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.name === 'room-cut-mask' || m.visible === false) return false;
      if (m.transparent && m.opacity < 0.05) return false;
      if (m.clippingPlanes?.length) {
        const neg = m.clippingPlanes.map(pl => pl.distanceToPoint(h.point) < 0);
        if (m.clipIntersection ? neg.every(Boolean) : neg.some(Boolean)) return false;
      }
      return tmp.copy(h.point).sub(cam.position).dot(dir) >= cam.near;
    });
    if (hits.length < 2) continue;
    const a = hits[0], b = hits.find(h => h.object !== a.object);
    if (!b || b.distance - a.distance > eps) continue;
    hitRays++;
    const ka = label(a.object), kb = label(b.object);
    const key = ka < kb ? ka + '  ||  ' + kb : kb + '  ||  ' + ka;
    const e = pairs.get(key) || {n: 0, gap: 0, at: null, mats: null};
    e.n++; e.gap = Math.max(e.gap, b.distance - a.distance);
    if (!e.at) { e.at = a.point.toArray().map(v => +v.toFixed(3)); e.mats = [a.object.material?.name, b.object.material?.name]; }
    pairs.set(key, e);
  }
  return {rays, hitRays, near: cam.near, pairs: [...pairs.entries()].sort((p, q) => q[1].n - p[1].n).slice(0, 25)};
}
"""

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': VW, 'height': VH})
    pg.goto(url); time.sleep(12)
    pg.evaluate(setup); pg.evaluate(shot); time.sleep(4)
    r = pg.evaluate(JS, EPS)
    if 'error' in r:
        print(r); sys.exit(1)
    print(f"rays {r['rays']}  coplanar-overlap rays {r['hitRays']} ({100 * r['hitRays'] / r['rays']:.1f}%)  near {r['near']:.3f}")
    for key, e in r['pairs']:
        print(f"{e['n']:4}  gap<={e['gap'] * 1000:.1f}mm  at {e['at']}  mats {e['mats']}\n      {key}")
    b.close()
