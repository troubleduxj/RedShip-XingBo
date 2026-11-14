
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'briefing-qa');
fs.mkdirSync(outDir, { recursive: true });

// World = room-local + origin (32.3, -1.4, -0.8).
// Blender cameras were Z-up / +Y door; converted to game Y-up / +Z door.
const shots = [
  {
    name: 'briefing-hero.png',
    cam: { pos: [30.18, 0.12, 4.68], target: [32.10, -0.42, -3.35], fov: 58, near: 0.12, roomCut: 'briefing' },
  },
  {
    name: 'briefing-34.png',
    cam: { pos: [30.30, 0.46, 4.75], target: [32.05, -0.48, -3.20], fov: 58, near: 0.12, roomCut: 'briefing' },
  },
  {
    name: 'briefing-armory.png',
    cam: { pos: [30.90, 0.15, -3.70], target: [30.90, 0.20, -6.50], fov: 50, near: 0.12, roomCut: 'briefing' },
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
      'seat_1_Seat', 'seat_1_Back', 'seat_2_Seat', 'seat_2_Back',
      'InfoScreen', 'InfoHood', 'InfoFrame',
      'BowStore_Body', 'SternStoreA_Body', 'SternStoreB_Body',
      'CoatTorso', 'CoatSleeveL', 'CoatSleeveR',
      'TableTop', 'rack_a_N0_Back', 'rack_a_N1_Back', 'rack_a_N2_Back',
      'rack_a_N0_Rif_0_Body', 'rack_a_N1_Rif_0_Body', 'rack_a_N2_Rif_0_Body',
      'PortArmoryHead_0_0', 'PortArmoryHead_1_0', 'PortArmoryHead_2_0',
      'ammo_locker_Back',
    ]);
    const found = {};
    const all = [];
    const world = window.__ship3dWorld;
    let root = window.__briefingGlb || (world && world.scene) || null;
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
    let glbMeshCount = 0;
    const visit = (obj) => {
      if (obj && obj.isLight) lightCount += 1;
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
    const pair = (label, seatName, backName) => {
      const s = found[seatName];
      const b = found[backName];
      if (!s || !b) return { ok: false, reason: 'missing', label, seatName, backName };
      const dz = b.wz - s.wz;
      const ok = dz > 0.05;
      return { ok, dz: +dz.toFixed(3), seatZ: s.wz, backZ: b.wz, expect: '-z / port', label };
    };
    const facing = {
      seat_1: pair('seat_1', 'seat_1_Seat', 'seat_1_Back'),
      seat_2: pair('seat_2', 'seat_2_Seat', 'seat_2_Back'),
    };
    const briefingGlb = !!(window.__briefingGlb);
    return {
      found,
      facing,
      briefingGlb,
      glbMeshCount,
      lightCount,
      hasInfoScreen: !!found.InfoScreen,
      hasBowStore: !!found.BowStore_Body,
      hasSternStore: !!(found.SternStoreA_Body || found.SternStoreB_Body),
      hasCoat: !!found.CoatTorso,
      hasRack: !!(found.rack_a_N0_Back && found.rack_a_N1_Back && found.rack_a_N2_Back),
      worldKeys: world ? Object.keys(world) : [],
      hasScene: !!(world && world.scene),
      allCount: all.length,
    };
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors, shots }, null, 2));
  console.log('PROBE', JSON.stringify(probe, null, 2));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  const hard = ['seat_1', 'seat_2'].some((k) => probe.facing[k] && probe.facing[k].ok === false);
  if (hard) {
    console.log('HARD FAIL chair facing');
    process.exit(4);
  }
  if (!probe.briefingGlb) {
    console.log('HARD FAIL briefing glb not mounted');
    process.exit(5);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
