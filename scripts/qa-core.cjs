const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'core-qa');
fs.mkdirSync(outDir, { recursive: true });

// World = (origin.x + lx, origin.y + ly, origin.z + lz), origin (5.0, -4.6, -0.8).
// Blender cameras were Z-up / +Y door; converted to game Y-up / +Z door.
// 16:9 vertical fov matches horizontal coverage of Cycles: 14 mm -> 72; 22 mm -> 49.
// near 0.12. Do not click minimap. Do not change official cameras.
const shots = [
  {
    name: 'core-hero.png',
    cam: { pos: [5.48, 0.32, 4.70], target: [5.48, -2.25, -0.90], fov: 72, near: 0.12, roomCut: 'core' },
  },
  {
    name: 'core-hero-34.png',
    cam: { pos: [8.35, 0.45, 4.25], target: [4.60, -2.60, -0.40], fov: 49, near: 0.12, roomCut: 'core' },
  },
  {
    name: 'core-reactor.png',
    cam: { pos: [5.50, -0.05, 2.75], target: [5.50, -1.70, -1.00], fov: 50, near: 0.12, roomCut: 'core' },
  },
  {
    name: 'core-console.png',
    cam: { pos: [2.60, -0.45, 3.75], target: [2.60, -0.75, 2.80], fov: 50, near: 0.12, roomCut: 'core' },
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
      'OpSeat_core_l_Seat', 'OpSeat_core_l_Back', 'OpSeat_core_l_Base',
      'OpSeat_core_r_Seat', 'OpSeat_core_r_Back', 'OpSeat_core_r_Base',
      'console_l_Body', 'console_l_Top', 'console_l_HoodTop', 'console_l_Keys', 'console_l_ScrFrame', 'console_l_UI_Head',
      'console_r_Body', 'console_r_Top', 'console_r_HoodTop', 'console_r_Keys', 'console_r_ScrFrame', 'console_r_UI_Head', 'console_r_UI_Row_0',
      'reactor_Plasma', 'reactor_Solenoid', 'reactor_CoreOrb', 'reactor_Ring_0', 'reactor_UpperVessel', 'reactor_LowerVessel',
      'FloorPit', 'PitWall', 'PitWallLip', 'CatwalkSlab', 'CatwalkGrate_0',
      'Rail_Mid_0', 'WalkLipCove', 'PortPanel_Tile_0', 'BowPanel_Tile_0', 'SternPanel_Tile_0',
      'PortLockL_Body', 'PortLockL_Leaf_0', 'SternWalkLock_Body', 'BowWalkLock_Body',
    ]);
    const found = {};
    const all = [];
    const world = window.__ship3dWorld;
    let root = window.__coreGlb || (world && world.scene) || null;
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
    const visit = (obj) => {
      if (obj && obj.isLight) {
        lightCount += 1;
        if (obj.visible && (obj.intensity || 0) > 0) visibleLightCount += 1;
      }
      if (obj && obj.isMesh) glbMeshCount += 1;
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
    let coreGlbInScene = false;
    let aabb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const visitScene = (obj) => {
      if (obj === window.__coreGlb) coreGlbInScene = true;
      const n = (obj && obj.name) || '';
      // Corridor pressure-door leak only — BaseDoor / CrownDoor / RibDoor are kept architecture.
      if (/^(Door|Corr|WallDoor)/.test(n) && obj && obj.isMesh) {
        const c = worldBoxCenter(obj);
        if (c.wx > 4 && c.wx < 9 && c.wz > 3.5 && c.wz < 6.2) {
          doorLike.push({ name: n, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) });
        }
      }
      if (obj && obj.children) obj.children.forEach(visitScene);
    };
    if (sceneRoot) visitScene(sceneRoot);
    if (window.__coreGlb) {
      window.__coreGlb.updateWorldMatrix(true, true);
      const box3 = new (window.THREE || { Box3: function(){ this.min={x:0,y:0,z:0}; this.max={x:0,y:0,z:0}; this.setFromObject=function(){}; } }).Box3();
      try {
        const THREE = window.THREE || (window.__ship3d && window.__ship3d.THREE);
      } catch (e) {}
    }

    const sl = found.OpSeat_core_l_Seat;
    const bl = found.OpSeat_core_l_Back;
    const sr = found.OpSeat_core_r_Seat;
    const br = found.OpSeat_core_r_Back;
    const faceOne = (s, b, id) => {
      if (!s || !b) return { ok: false, reason: 'missing', id };
      const dz = b.wz - s.wz;
      return { ok: dz > 0.05, dz: +dz.toFixed(3), seatZ: s.wz, backZ: b.wz, id, expect: '-Z toward reactor/pit; backrest toward +Z door' };
    };
    const facingL = faceOne(sl, bl, 'OpSeat_core_l');
    const facingR = faceOne(sr, br, 'OpSeat_core_r');
    const facing = { ok: !!(facingL.ok && facingR.ok), left: facingL, right: facingR };
    return {
      found,
      facing,
      coreGlb: !!(window.__coreGlb),
      coreGlbInScene,
      glbMeshCount,
      lightCount,
      visibleLightCount,
      hasReactor: !!(found.reactor_Plasma && found.reactor_Solenoid && found.reactor_CoreOrb),
      hasConsoles: !!(found.console_l_Body && found.console_r_Body && found.console_l_HoodTop && found.console_r_UI_Row_0),
      hasPit: !!(found.FloorPit && found.PitWall && found.CatwalkSlab),
      hasRails: !!found.Rail_Mid_0,
      hasPanels: !!(found.PortPanel_Tile_0 && found.BowPanel_Tile_0),
      hasSeats: !!(found.OpSeat_core_l_Seat && found.OpSeat_core_r_Seat),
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
    console.log('HARD FAIL seat facing');
    process.exit(4);
  }
  if (!probe.coreGlb) {
    console.log('HARD FAIL core glb not mounted');
    process.exit(5);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
