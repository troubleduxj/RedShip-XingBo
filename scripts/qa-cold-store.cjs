const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'cold-store-qa');
fs.mkdirSync(outDir, { recursive: true });

// World = (19.5 + bx, 1.8 + bz, -0.8 + by). Blender Z-up / +Y door.
// 24 mm -> fov 46; 22 mm -> fov 49. near 0.12. Do not click minimap. Do not change official cameras.
const shots = [
  {
    name: 'cold-store-hero.png',
    cam: { pos: [19.72, 3.36, 4.28], target: [19.15, 2.80, -3.20], fov: 46, near: 0.12, roomCut: 'cold_store' },
  },
  {
    name: 'cold-store-hero-34.png',
    cam: { pos: [21.22, 3.66, 4.05], target: [18.95, 2.70, -3.00], fov: 49, near: 0.12, roomCut: 'cold_store' },
  },
  {
    name: 'cold-store-racks.png',
    cam: { pos: [19.55, 3.30, -1.20], target: [19.55, 2.80, -3.40], fov: 48, near: 0.12, roomCut: 'cold_store' },
  },
  {
    name: 'cold-store-crate.png',
    cam: { pos: [18.50, 3.00, 0.60], target: [17.90, 2.35, -0.65], fov: 50, near: 0.12, roomCut: 'cold_store' },
  },
];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('PAGEERROR', e.message);
  });
  page.on('console', (msg) => {
    const t = msg.type();
    if (t === 'error' || t === 'warning') console.log('CONS', t, msg.text().slice(0, 400));
  });
  await page.goto('http://127.0.0.1:5181/?page=ship&layout=landscape&interior=v2&live=0&debug=1', {
    waitUntil: 'domcontentloaded',
    timeout: 180000,
  });
  const ready = await page
    .waitForFunction(() => window.__ship3d && typeof window.__ship3d.setMode === 'function' && window.__ship3dWorld, null, { timeout: 45000 })
    .then(() => true)
    .catch(() => false);
  if (!ready) {
    await page.screenshot({ path: path.join(outDir, 'boot-fail.png'), type: 'png' });
    console.log('no api');
    await browser.close();
    process.exit(2);
  }
  const t0 = Date.now();
  const glbOk = await page
    .waitForSelector('[data-testid="glb-loading"]', { state: 'detached', timeout: 180000 })
    .then(() => true)
    .catch(() => false);
  console.log('glbReady', glbOk, 'waitMs', Date.now() - t0);
  if (!glbOk) {
    await page.screenshot({ path: path.join(outDir, 'glb-timeout.png'), type: 'png' });
    console.log('glb still loading');
    await browser.close();
    process.exit(2);
  }
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__ship3d.setLayout('landscape');
    window.__ship3d.setMode('cutaway');
    if (typeof window.__ship3d.resetView === 'function') window.__ship3d.resetView();
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const hide = (el) => { if (el && el.style) el.style.visibility = 'hidden'; };
    document.querySelectorAll('canvas').forEach((el) => {
      const w = el.clientWidth || el.width || 0;
      const h = el.clientHeight || el.height || 0;
      if (w < 800 && h < 800) hide(el);
    });
    document.querySelectorAll('body *').forEach((el) => {
      if (el.tagName === 'CANVAS') return;
      if (el.querySelector && el.querySelector('canvas')) return;
      const st = window.getComputedStyle(el);
      if (!st) return;
      const pos = st.position;
      const text = (el.textContent || '').trim();
      if (pos === 'fixed' || pos === 'absolute' || pos === 'sticky') hide(el);
      else if (/FPS/i.test(text) && text.length < 40) hide(el);
    });
  });
  await page.waitForTimeout(200);

  for (const shot of shots) {
    await page.evaluate((cam) => {
      window.__ship3dCamOverride = cam;
    }, shot.cam);
    await page.waitForTimeout(1800);
    const info = await page.evaluate(() => {
      const c = window.__ship3dCamera;
      return {
        pos: c ? [+c.position.x.toFixed(3), +c.position.y.toFixed(3), +c.position.z.toFixed(3)] : null,
        near: c && c.near,
        fov: c && c.fov,
        roomCut: c && c.userData && c.userData.roomCut,
      };
    });
    const file = path.join(outDir, shot.name);
    await page.screenshot({ path: file, type: 'png' });
    console.log('SHOT', shot.name, fs.statSync(file).size, JSON.stringify(info));
  }

  const probe = await page.evaluate(() => {
    const names = new Set([
      'rack_port_Face_0', 'rack_port_Face_1', 'rack_port_Tray_0_0', 'rack_port_InLED', 'rack_port_front_LED',
      'rack_fwd_Face_0', 'rack_fwd_Face_1', 'rack_fwd_Tray_0_0', 'rack_fwd_InLED', 'rack_fwd_front_LED',
      'crate_Body', 'crate_Lid', 'crate_Latch', 'crate_Frost',
      'SkyA_LEDX0', 'SkyA_Panel', 'SkyB_LEDX0', 'SkyB_Panel',
      'PortPanel_Tile_0', 'SternPanelWall_Tile_0', 'BowPanelWall_Tile_0',
      'SternPlate', 'SternScreen', 'AisleDoor', 'AisleLong', 'CrateBayX', 'CrateBayY',
    ]);
    const found = {};
    const all = [];
    const world = window.__ship3dWorld;
    let root = window.__coldStoreGlb || (world && world.scene) || null;
    if (!root) {
      root = window.__ship3dCamera;
      while (root && root.parent) root = root.parent;
    }
    const worldBoxCenter = (obj) => {
      obj.updateWorldMatrix(true, false);
      const g = obj.geometry;
      if (!g) return { wx: obj.matrixWorld.elements[12], wy: obj.matrixWorld.elements[13], wz: obj.matrixWorld.elements[14] };
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      const corners = [
        [b.min.x, b.min.y, b.min.z], [b.min.x, b.min.y, b.max.z],
        [b.min.x, b.max.y, b.min.z], [b.min.x, b.max.y, b.max.z],
        [b.max.x, b.min.y, b.min.z], [b.max.x, b.min.y, b.max.z],
        [b.max.x, b.max.y, b.min.z], [b.max.x, b.max.y, b.max.z],
      ];
      const e = obj.matrixWorld.elements;
      let sx = 0, sy = 0, sz = 0;
      for (const [x, y, z] of corners) {
        sx += e[0] * x + e[4] * y + e[8] * z + e[12];
        sy += e[1] * x + e[5] * y + e[9] * z + e[13];
        sz += e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      return { wx: sx / 8, wy: sy / 8, wz: sz / 8 };
    };
    const worldBox = (obj) => {
      obj.updateWorldMatrix(true, false);
      const g = obj.geometry;
      if (!g) {
        const x = obj.matrixWorld.elements[12], y = obj.matrixWorld.elements[13], z = obj.matrixWorld.elements[14];
        return { min: [x, y, z], max: [x, y, z] };
      }
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      const corners = [
        [b.min.x, b.min.y, b.min.z], [b.min.x, b.min.y, b.max.z],
        [b.min.x, b.max.y, b.min.z], [b.min.x, b.max.y, b.max.z],
        [b.max.x, b.min.y, b.min.z], [b.max.x, b.min.y, b.max.z],
        [b.max.x, b.max.y, b.min.z], [b.max.x, b.max.y, b.max.z],
      ];
      const e = obj.matrixWorld.elements;
      let min = [Infinity, Infinity, Infinity];
      let max = [-Infinity, -Infinity, -Infinity];
      for (const [x, y, z] of corners) {
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (wx < min[0]) min[0] = wx; if (wy < min[1]) min[1] = wy; if (wz < min[2]) min[2] = wz;
        if (wx > max[0]) max[0] = wx; if (wy > max[1]) max[1] = wy; if (wz > max[2]) max[2] = wz;
      }
      return { min, max };
    };
    let lightCount = 0;
    let visibleLightCount = 0;
    let glbMeshCount = 0;
    let seatLike = [];
    const visit = (obj) => {
      if (obj && obj.isLight) {
        lightCount += 1;
        if (obj.visible && (obj.intensity || 0) > 0) visibleLightCount += 1;
      }
      if (obj && obj.isMesh) glbMeshCount += 1;
      const n = (obj && obj.name) || '';
      if (/seat|stool|chair/i.test(n) && obj && obj.isMesh) {
        const c = worldBoxCenter(obj);
        seatLike.push({ name: n, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) });
      }
      if (obj && obj.name && names.has(obj.name)) {
        const c = worldBoxCenter(obj);
        const box = worldBox(obj);
        const rec = {
          name: obj.name,
          wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4),
          min: box.min.map((v) => +v.toFixed(4)),
          max: box.max.map((v) => +v.toFixed(4)),
        };
        all.push(rec);
        found[obj.name] = rec;
      }
      if (obj && obj.children) obj.children.forEach(visit);
    };
    if (root) visit(root);

    let sceneRoot = world && world.scene ? world.scene : null;
    if (!sceneRoot) {
      sceneRoot = window.__ship3dCamera;
      while (sceneRoot && sceneRoot.parent) sceneRoot = sceneRoot.parent;
    }
    let doorLike = [];
    let coldStoreGlbInScene = false;
    const visitScene = (obj) => {
      if (obj === window.__coldStoreGlb) coldStoreGlbInScene = true;
      const n = (obj && obj.name) || '';
      if (/door/i.test(n) && obj && obj.isMesh) {
        const c = worldBoxCenter(obj);
        // official door world ~ (19.5, ?, 4.9)
        if (c.wx > 18.0 && c.wx < 21.0 && c.wz > 3.5 && c.wz < 6.2) {
          doorLike.push({ name: n, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) });
        }
      }
      if (obj && obj.children) obj.children.forEach(visitScene);
    };
    if (sceneRoot) visitScene(sceneRoot);

    const rackPort = found.rack_port_Face_0 || found.rack_port_InLED;
    const rackFwd = found.rack_fwd_Face_0 || found.rack_fwd_InLED;
    const crate = found.crate_Body;

    return {
      found,
      seats: { ok: seatLike.length === 0, count: seatLike.length, items: seatLike },
      coldStoreGlb: !!(window.__coldStoreGlb),
      coldStoreGlbInScene,
      glbMeshCount,
      lightCount,
      visibleLightCount,
      hasRackPort: !!rackPort,
      hasRackFwd: !!rackFwd,
      hasCrate: !!crate,
      hasSky: !!(found.SkyA_LEDX0 || found.SkyB_LEDX0),
      hasAisle: !!(found.AisleLong || found.AisleDoor),
      doorLike,
      worldKeys: world ? Object.keys(world) : [],
      hasScene: !!(world && world.scene),
      allCount: all.length,
    };
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors, shots }, null, 2));
  console.log('PROBE', JSON.stringify(probe, null, 2));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  if (!probe.coldStoreGlb) {
    console.log('HARD FAIL cold store glb not mounted');
    process.exit(5);
  }
  if (probe.visibleLightCount > 0) {
    console.log('HARD FAIL visible lights', probe.visibleLightCount);
    process.exit(6);
  }
  if (!probe.hasRackPort || !probe.hasRackFwd || !probe.hasCrate) {
    console.log('HARD FAIL missing furniture', { port: probe.hasRackPort, fwd: probe.hasRackFwd, crate: probe.hasCrate });
    process.exit(7);
  }
  if (probe.seats && probe.seats.ok === false) {
    console.log('HARD FAIL unexpected seats');
    process.exit(4);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
