const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'escape-bay-swap-20261123', 'qa');
fs.mkdirSync(outDir, { recursive: true });

// escape_bay is an active RoomId (sealed, door=null). Must set roomCut: 'escape_bay'.
// World origin / RoomLocal o = (15.75, -4.6, -3.6).
// Blender Z-up, +Y starboard. Game Y-up, +Z starboard. game_local=(bx, bz, by); world=origin+game_local.
// 16:9 vfov from 36 mm sensor: 26 mm → fov 43, 24 mm → fov 46. near 0.12.
// Do not click minimap. Do not change official cameras. Do not CSS-flip screenshots.
const shots = [
  {
    name: 'escape-bay-hero.png',
    cam: { pos: [15.85, -3.08, -1.12], target: [15.80, -3.55, -4.30], fov: 43, near: 0.12, roomCut: 'escape_bay' },
  },
  {
    name: 'escape-bay-hero-34.png',
    cam: { pos: [13.60, -2.78, -1.20], target: [16.30, -3.65, -4.40], fov: 46, near: 0.12, roomCut: 'escape_bay' },
  },
  // Intact pod 01 status screen + label (aft / -X).
  {
    name: 'escape-bay-pod01-screen.png',
    cam: { pos: [14.95, -3.12, -2.15], target: [14.95, -3.18, -3.615], fov: 42, near: 0.12, roomCut: 'escape_bay' },
  },
  // Damaged pod 02 patch / crack close-up (bow / +X).
  {
    name: 'escape-bay-pod02-patch.png',
    cam: { pos: [16.90, -3.25, -2.20], target: [16.90, -3.30, -3.615], fov: 48, near: 0.12, roomCut: 'escape_bay' },
  },
  // Optional sealed hatch close-up (official 34 is almost edge-on).
  {
    name: 'escape-bay-hatch.png',
    cam: { pos: [14.25, -3.30, -2.20], target: [13.90, -3.55, -0.75], fov: 40, near: 0.12, roomCut: 'escape_bay' },
  },
  // Official wide is PROBE ONLY — camera sits outside the room (zmax=-0.7). Do not send to 晓.
  {
    name: 'escape-bay-wide-probe.png',
    probeOnly: true,
    cam: { pos: [15.75, -2.6, 8.5], target: [15.75, -3.4, -4.3], fov: 12, near: 0.12, nearZ: -2.45, roomCut: 'escape_bay' },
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
    console.log('SHOT', shot.name, shot.probeOnly ? 'PROBE_ONLY' : '', fs.statSync(file).size, JSON.stringify(info));
  }

  const probe = await page.evaluate(() => {
    const names = new Set([
      'Pod01_Body', 'Pod01_Label', 'Pod01_Screen', 'Pod01_ScreenBezel',
      'Pod01_Seat_0', 'Pod01_Seat_1', 'Pod01_Seat_2', 'Pod01_EjectRing', 'Pod01_Strip',
      'Pod02_Body', 'Pod02_Label', 'Pod02_Screen', 'Pod02_PatchA', 'Pod02_PatchB',
      'Pod02_CrackA', 'Pod02_CrackB', 'Pod02_Scab', 'Pod02_Seat_0', 'Pod02_Seat_1', 'Pod02_Seat_2',
      'SealedHatch_Passage_Leaf', 'SealedHatch_Passage_Wheel', 'SealedHatch_Passage_Frame',
      'SealedHatch_Passage_Coam', 'SealedHatch_Passage_Panel',
      'SkyA_Panel', 'SkyA_LEDX0', 'SkyA_WellX0',
      'AisleMid', 'Bay01', 'Bay02',
      'BowBulkPanel_0_0', 'SternBulkPanel_0_0', 'PortSoffit',
    ]);
    const found = {};
    const all = [];
    let root = window.__escapeBayGlb || null;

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
      escapeBayGlb: !!(window.__escapeBayGlb),
      glbMeshCount,
      lightCount,
      visibleLightCount,
      leak,
      aabb: { min: rnd(aabb.min), max: rnd(aabb.max) },
      found,
      hasPod01: !!(found.Pod01_Body && found.Pod01_Label && found.Pod01_Screen && found.Pod01_Seat_0 && found.Pod01_Seat_1 && found.Pod01_Seat_2),
      hasPod02: !!(found.Pod02_Body && found.Pod02_Label && found.Pod02_PatchA && found.Pod02_CrackA && found.Pod02_Seat_0 && found.Pod02_Seat_1 && found.Pod02_Seat_2),
      hasHatch: !!(found.SealedHatch_Passage_Leaf && found.SealedHatch_Passage_Wheel && found.SealedHatch_Passage_Frame),
      hasSky: !!(found.SkyA_Panel && found.SkyA_LEDX0),
      namePrefixes,
      allCount: all.length,
    };
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors, shots }, null, 2));
  console.log('PROBE', JSON.stringify(probe, null, 2));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  if (!probe.escapeBayGlb) {
    console.log('HARD FAIL escape bay glb not mounted');
    process.exit(5);
  }
  if (probe.visibleLightCount > 0) {
    console.log('HARD FAIL visible lights', probe.visibleLightCount);
    process.exit(6);
  }
  if (Math.abs(probe.glbMeshCount - 199) > 2) {
    console.log('HARD FAIL unexpected mesh count', probe.glbMeshCount);
    process.exit(7);
  }
  if (probe.leak && probe.leak.length) {
    console.log('HARD FAIL Chair/Door/Corr/WallDoor leak', probe.leak);
    process.exit(4);
  }
  if (!probe.hasPod01 || !probe.hasPod02 || !probe.hasHatch) {
    console.log('HARD FAIL missing pods or hatch', { pod01: probe.hasPod01, pod02: probe.hasPod02, hatch: probe.hasHatch });
    process.exit(8);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
