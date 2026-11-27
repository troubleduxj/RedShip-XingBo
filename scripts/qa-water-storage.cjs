const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'water-storage-swap-20261122', 'qa');
fs.mkdirSync(outDir, { recursive: true });

// water_storage is a C-deck FILLER, not a RoomId. Do not set roomCut (API is RoomId-only; no cut-box).
// Live FILLERS: x[18.5,22.0] z[-6.5,-0.7] y=DECKS.C.y[-4.6,-1.4]
// origin = midpoint x, floor y, midpoint z = (20.25, -4.6, -3.6)
// game_local = (bx, bz, by); world = origin + game_local.
// CamHero blender loc=(0.15, 2.42, 1.50) target=(0.05, -1.60, 1.05) lens=24 → fov 46
// CamHero34 blender loc=(1.35, 2.35, 1.85) target=(-0.25, -1.35, 0.95) lens=22 → fov 49
// Hero looks from the passage (+z local) toward port (−z local); frame left=bow=+x, right=stern=−x.
// Do not click minimap. Do not change official cameras.
const ORIGIN = [20.25, -4.6, -3.6];

const shots = [
  {
    name: 'water-storage-hero.png',
    cam: { pos: [20.40, -3.10, -1.18], target: [20.30, -3.55, -5.20], fov: 46, near: 0.12 },
  },
  {
    name: 'water-storage-hero-34.png',
    cam: { pos: [21.60, -2.75, -1.25], target: [20.00, -3.65, -4.95], fov: 49, near: 0.12 },
  },
  // Pump skid world ~ (19.25, -4.24, -3.70); stay inside the filler, look down at the skid.
  {
    name: 'water-storage-pump.png',
    cam: { pos: [20.15, -3.40, -2.85], target: [19.20, -4.20, -3.65], fov: 50, near: 0.12 },
  },
  // Port cabinet world ~ (20.25, -3.38, -6.31); from the aisle gap, in front of the tanks.
  {
    name: 'water-storage-cabinet.png',
    cam: { pos: [20.40, -3.20, -4.45], target: [20.25, -3.15, -6.25], fov: 50, near: 0.12 },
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

  const probe = await page.evaluate((ORIGIN) => {
    const names = new Set([
      'PumpMotor', 'PumpBody', 'PumpSkid', 'PumpHousing',
      'FilterCabFaceL', 'FilterCabFaceR', 'FilterCabPlate', 'FilterCabBody',
      'RecycleBowA', 'RecycleBowB', 'RecycleBowS', 'RecycleCab', 'RecycleStern',
      'TankStern', 'TankBowA', 'TankBowB', 'TankBowShort',
      'SealedHatch_Passage_Leaf', 'SealedHatch_Passage_Frame',
      'SkyA_Panel', 'SkyA_LEDX0', 'SkyA_LEDX1', 'SkyA_LEDY0', 'SkyA_LEDY1',
      'SternBulkPlate', 'BowBulkPlate',
    ]);
    const found = {};
    const all = [];
    const world = window.__ship3dWorld;
    let root = window.__waterStorageGlb || null;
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
    let leakLike = [];
    let aabb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const expand = (box) => {
      for (let i = 0; i < 3; i++) {
        if (box.min[i] < aabb.min[i]) aabb.min[i] = box.min[i];
        if (box.max[i] > aabb.max[i]) aabb.max[i] = box.max[i];
      }
    };
    const visit = (obj) => {
      if (obj && obj.isLight) {
        lightCount += 1;
        if (obj.visible && (obj.intensity || 0) > 0) visibleLightCount += 1;
      }
      if (obj && obj.isMesh) {
        glbMeshCount += 1;
        expand(worldBox(obj));
      }
      const n = (obj && obj.name) || '';
      if (/seat|stool|chair/i.test(n) && obj && obj.isMesh) {
        const c = worldBoxCenter(obj);
        seatLike.push({ name: n, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) });
      }
      if (obj && obj.isMesh && /(?:^|_)(Door|Corr|WallDoor|Chair)(?:_|$)/i.test(n)) {
        const c = worldBoxCenter(obj);
        leakLike.push({ name: n, wx: +c.wx.toFixed(4), wy: +c.wy.toFixed(4), wz: +c.wz.toFixed(4) });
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

    const round3 = (v) => v.map((n) => +n.toFixed(4));
    return {
      found,
      seats: { ok: seatLike.length === 0, count: seatLike.length, items: seatLike },
      leak: { ok: leakLike.length === 0, count: leakLike.length, items: leakLike },
      waterStorageGlb: !!(window.__waterStorageGlb),
      glbMeshCount,
      lightCount,
      visibleLightCount,
      hasPump: !!(found.PumpMotor || found.PumpBody),
      hasCabinet: !!(found.FilterCabFaceL && found.FilterCabFaceR && found.FilterCabPlate),
      hasRecycle: !!(found.RecycleStern || found.RecycleCab || found.RecycleBowA),
      hasTanks: !!(found.TankStern && (found.TankBowA || found.TankBowB || found.TankBowShort)),
      hasHatch: !!(found.SealedHatch_Passage_Leaf && found.SealedHatch_Passage_Frame),
      hasSky: !!(found.SkyA_Panel && (found.SkyA_LEDX0 || found.SkyA_LEDY0)),
      hasBulks: !!(found.SternBulkPlate && found.BowBulkPlate),
      aabbLocal: { min: round3(aabb.min), max: round3(aabb.max) },
      aabbWorld: {
        min: round3([aabb.min[0] + ORIGIN[0], aabb.min[1] + ORIGIN[1], aabb.min[2] + ORIGIN[2]]),
        max: round3([aabb.max[0] + ORIGIN[0], aabb.max[1] + ORIGIN[1], aabb.max[2] + ORIGIN[2]]),
      },
      origin: ORIGIN,
      matrixWorldSample: (function () {
        const r = window.__waterStorageGlb;
        if (!r) return null;
        r.updateWorldMatrix(true, false);
        const e = r.matrixWorld.elements;
        return { pos: [+e[12].toFixed(4), +e[13].toFixed(4), +e[14].toFixed(4)] };
      })(),
      allCount: all.length,
    };
  }, ORIGIN);
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors, shots, origin: ORIGIN }, null, 2));
  console.log('PROBE', JSON.stringify(probe, null, 2));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  if (!probe.waterStorageGlb) {
    console.log('HARD FAIL water storage glb not mounted');
    process.exit(5);
  }
  if (probe.visibleLightCount > 0) {
    console.log('HARD FAIL visible lights', probe.visibleLightCount);
    process.exit(6);
  }
  if (!probe.hasPump || !probe.hasCabinet || !probe.hasHatch || !probe.hasSky || !probe.hasBulks) {
    console.log('HARD FAIL missing key meshes', {
      pump: probe.hasPump, cabinet: probe.hasCabinet, hatch: probe.hasHatch, sky: probe.hasSky, bulks: probe.hasBulks,
    });
    process.exit(7);
  }
  if (probe.seats && probe.seats.ok === false) {
    console.log('HARD FAIL unexpected seats');
    process.exit(4);
  }
  if (probe.leak && probe.leak.ok === false) {
    console.log('HARD FAIL chair/door/corr leak', probe.leak.items);
    process.exit(8);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
