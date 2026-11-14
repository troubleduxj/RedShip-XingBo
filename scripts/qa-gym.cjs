const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'gym-qa');
fs.mkdirSync(outDir, { recursive: true });

// World = (origin.x + bx, origin.y + bz, origin.z + by), origin (27.35, -1.4, -0.8).
// Style-v5 15 mm -> fov 67 (15/18 scale of briefing's 58). near 0.12. Do not click minimap.
const shots = [
  {
    name: 'gym-hero.png',
    cam: { pos: [27.5, 0.16, 4.75], target: [29.05, -0.35, -2.7], fov: 67, near: 0.12, roomCut: 'gym' },
  },
  {
    name: 'gym-hero-34.png',
    cam: { pos: [27.7, 0.46, 4.78], target: [28.95, -0.45, -2.6], fov: 67, near: 0.12, roomCut: 'gym' },
  },
  {
    name: 'gym-rack.png',
    cam: { pos: [27.55, 0.25, 2.55], target: [29.65, 0.05, 1.85], fov: 50, near: 0.12, roomCut: 'gym' },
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
    timeout: 60000,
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
      'bench_Seat', 'bench_Back', 'bench_BackBar', 'bench_Base',
      'mat_Slab',
      'rack_front_Back', 'rack_front_Frame', 'rack_back_panel',
      'BowBay_GearA_Back', 'BowBay_GearB_Back',
      'BowBay_GearA_LED', 'BowBay_GearB_LED',
      'InfoScreen', 'InfoHood', 'InfoFrame', 'InfoUI_Head',
    ]);
    const found = {};
    const all = [];
    const world = window.__ship3dWorld;
    let root = window.__gymGlb || (world && world.scene) || null;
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
    let lightCount = 0;
    let visibleLightCount = 0;
    let glbMeshCount = 0;
    let proceduralMatHint = 0;
    const visit = (obj) => {
      if (obj && obj.isLight) {
        lightCount += 1;
        if (obj.visible && (obj.intensity || 0) > 0) visibleLightCount += 1;
      }
      if (obj && obj.isMesh) glbMeshCount += 1;
      if (obj && obj.name && names.has(obj.name)) {
        const c = worldBoxCenter(obj);
        const rec = { name: obj.name, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) };
        all.push(rec);
        found[obj.name] = rec;
      }
      if (obj && obj.children) obj.children.forEach(visit);
    };
    if (root) visit(root);
    // Also walk the full scene for leftover procedural gym furniture / door count.
    let sceneRoot = world && world.scene ? world.scene : null;
    if (!sceneRoot) {
      sceneRoot = window.__ship3dCamera;
      while (sceneRoot && sceneRoot.parent) sceneRoot = sceneRoot.parent;
    }
    let doorLike = [];
    let gymGlbInScene = false;
    const visitScene = (obj) => {
      if (obj === window.__gymGlb) gymGlbInScene = true;
      const n = (obj && obj.name) || '';
      if (/door/i.test(n) && obj && obj.isMesh) {
        const c = worldBoxCenter(obj);
        // gym door world ~ (27.1, ?, 4.9)
        if (c.wx > 24 && c.wx < 31 && c.wz > 3.5 && c.wz < 6.2) {
          doorLike.push({ name: n, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) });
        }
      }
      if (obj && obj.children) obj.children.forEach(visitScene);
    };
    if (sceneRoot) visitScene(sceneRoot);

    const s = found.bench_Seat;
    const b = found.bench_Back;
    let facing = { ok: false, reason: 'missing' };
    if (s && b) {
      const dz = b.wz - s.wz;
      facing = { ok: dz > 0.05, dz: +dz.toFixed(3), seatZ: s.wz, backZ: b.wz, expect: '-Z toward mat / port; backrest toward +Z door' };
    }
    return {
      found,
      facing,
      gymGlb: !!(window.__gymGlb),
      gymGlbInScene,
      glbMeshCount,
      lightCount,
      visibleLightCount,
      hasInfoScreen: !!found.InfoScreen,
      hasGearA: !!found.BowBay_GearA_Back,
      hasGearB: !!found.BowBay_GearB_Back,
      hasRack: !!found.rack_front_Back,
      hasMat: !!found.mat_Slab,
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
  if (probe.facing && probe.facing.ok === false) {
    console.log('HARD FAIL bench facing');
    process.exit(4);
  }
  if (!probe.gymGlb) {
    console.log('HARD FAIL gym glb not mounted');
    process.exit(5);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
