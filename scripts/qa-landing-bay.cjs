const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'landing-bay-swap-20261122', 'qa');
fs.mkdirSync(outDir, { recursive: true });

// landing_bay is an active RoomId (sealed, door=null). Must set roomCut: 'landing_bay'.
// World origin / RoomLocal o = (28.8, -4.6, -2.8).
// Blender Z-up, +Y starboard. Game Y-up, +Z starboard. game_local=(bx, bz, by); world=origin+game_local.
// 16:9 vfov from 36 mm sensor: 26 mm → fov 43, 22 mm → fov 49. near 0.12.
// Do not click minimap. Do not change official cameras. Do not CSS-flip screenshots.
const shots = [
  {
    name: 'landing-bay-hero.png',
    cam: { pos: [23.95, -3.08, 0.05], target: [30.60, -3.75, -3.60], fov: 43, near: 0.12, roomCut: 'landing_bay' },
  },
  {
    name: 'landing-bay-hero-34.png',
    cam: { pos: [23.45, -2.55, 0.35], target: [30.40, -3.90, -3.90], fov: 49, near: 0.12, roomCut: 'landing_bay' },
  },
  // Starboard aisle, tight on the craft (skids / grille / belts / side glass).
  {
    name: 'landing-bay-boat-close.png',
    cam: { pos: [25.80, -3.55, -0.90], target: [28.50, -4.15, -3.10], fov: 50, near: 0.12, roomCut: 'landing_bay' },
  },
  {
    name: 'landing-bay-wide.png',
    cam: { pos: [25.5, -2.6, 1.85], target: [31.8, -3.4, -3.5], fov: 54, near: 0.12, roomCut: 'landing_bay' },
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
      'Boat_Hull', 'Boat_Cabin', 'Boat_SkidS', 'Boat_SkidP', 'Boat_Ramp', 'Boat_LouverPlate',
      'Boat_BeltS', 'Boat_Windscreen', 'Boat_SideWinSGlass_0', 'Boat_SternPlate',
      'SealedHatch_Passage_Leaf', 'SealedHatch_Passage_Wheel', 'SealedHatch_Passage_Frame',
      'SealedHatch_Lobby_Leaf', 'SealedHatch_Lobby_Wheel', 'SealedHatch_Lobby_Frame',
      'StbdLockA_Body', 'StbdLockB_Body', 'StbdConsole',
      'PortWinFrame_0', 'PortWinGlass_0', 'BowBulkPanel_0_0',
      'SkyA_Panel', 'SkyA_LEDX0', 'SkyB_Panel', 'SkyB_LEDX0',
      'MarkBoatX0', 'AisleLong',
    ]);
    const found = {};
    const all = [];
    const world = window.__ship3dWorld;
    let root = window.__landingBayGlb || null;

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
    const leak = [];
    const namePrefixes = {};
    let aabb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };

    const visit = (obj) => {
      if (obj && obj.isLight) {
        lightCount += 1;
        if (obj.visible && (obj.intensity || 0) > 0) visibleLightCount += 1;
      }
      if (obj && obj.isMesh) {
        glbMeshCount += 1;
        const box = worldBox(obj);
        for (let i = 0; i < 3; i++) {
          if (box.min[i] < aabb.min[i]) aabb.min[i] = box.min[i];
          if (box.max[i] > aabb.max[i]) aabb.max[i] = box.max[i];
        }
        const n = (obj && obj.name) || '';
        const pref = n.split('_')[0] || '(empty)';
        namePrefixes[pref] = (namePrefixes[pref] || 0) + 1;
        if (/Chair|Door|Corr|WallDoor/i.test(n)) {
          const c = worldBoxCenter(obj);
          leak.push({ name: n, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) });
        }
        if (names.has(n)) {
          const c = worldBoxCenter(obj);
          const rec = {
            name: n,
            wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4),
            min: box.min.map((v) => +v.toFixed(4)),
            max: box.max.map((v) => +v.toFixed(4)),
          };
          all.push(rec);
          found[n] = rec;
        }
      }
      if (obj && obj.children) obj.children.forEach(visit);
    };
    if (root) visit(root);

    const rnd = (arr) => arr.map((v) => (Number.isFinite(v) ? +v.toFixed(4) : v));
    return {
      landingBayGlb: !!(window.__landingBayGlb),
      glbMeshCount,
      lightCount,
      visibleLightCount,
      leak,
      aabb: { min: rnd(aabb.min), max: rnd(aabb.max) },
      found,
      hasBoat: !!(found.Boat_Hull && found.Boat_SkidS && found.Boat_Ramp),
      hasHatches: !!(found.SealedHatch_Passage_Leaf && found.SealedHatch_Passage_Wheel && found.SealedHatch_Lobby_Leaf && found.SealedHatch_Lobby_Wheel),
      hasLockers: !!(found.StbdLockA_Body && found.StbdLockB_Body && found.StbdConsole),
      hasPortWin: !!(found.PortWinFrame_0 && found.PortWinGlass_0),
      hasBowPanel: !!found.BowBulkPanel_0_0,
      hasSky: !!(found.SkyA_Panel && found.SkyB_Panel),
      namePrefixes,
      allCount: all.length,
    };
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors, shots }, null, 2));
  console.log('PROBE', JSON.stringify(probe, null, 2));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  if (!probe.landingBayGlb) {
    console.log('HARD FAIL landing bay glb not mounted');
    process.exit(5);
  }
  if (probe.visibleLightCount > 0) {
    console.log('HARD FAIL visible lights', probe.visibleLightCount);
    process.exit(6);
  }
  if (Math.abs(probe.glbMeshCount - 308) > 2) {
    console.log('HARD FAIL unexpected mesh count', probe.glbMeshCount);
    process.exit(7);
  }
  if (probe.leak && probe.leak.length) {
    console.log('HARD FAIL Chair/Door/Corr/WallDoor leak', probe.leak);
    process.exit(4);
  }
  if (!probe.hasBoat || !probe.hasHatches) {
    console.log('HARD FAIL missing boat or hatches', { boat: probe.hasBoat, hatches: probe.hasHatches });
    process.exit(8);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
