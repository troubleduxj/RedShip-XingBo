const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'mess-hydro-qa');
fs.mkdirSync(outDir, { recursive: true });

// World = room-local + origin. Mess (30.05, 1.8, -0.8), hydro (14.25, 1.8, -0.8).
// Blender cameras were Z-up / +Y door; converted to game Y-up / +Z door.
const shots = [
  {
    name: 'mess-dining.png',
    room: 'mess',
    cam: { pos: [31.25, 3.35, 1.60], target: [33.05, 2.80, -2.50], fov: 55, near: 0.12, roomCut: 'mess' },
  },
  {
    name: 'mess-oath.png',
    room: 'mess',
    cam: { pos: [32.15, 3.35, -3.40], target: [32.15, 3.38, -6.30], fov: 40, near: 0.12, roomCut: 'mess' },
  },
  {
    name: 'mess-galley.png',
    room: 'mess',
    cam: { pos: [30.25, 3.35, 1.20], target: [26.65, 2.80, -0.50], fov: 60, near: 0.12, roomCut: 'mess' },
  },
  {
    name: 'mess-34.png',
    room: 'mess',
    cam: { pos: [33.45, 3.50, 2.00], target: [30.55, 2.90, -2.30], fov: 55, near: 0.12, roomCut: 'mess' },
  },
  {
    name: 'hydro-hero.png',
    room: 'hydro',
    cam: { pos: [14.25, 3.35, 2.40], target: [14.25, 3.00, -3.60], fov: 55, near: 0.12, roomCut: 'hydro' },
  },
  {
    name: 'hydro-34.png',
    room: 'hydro',
    cam: { pos: [16.25, 3.50, 2.20], target: [13.75, 2.80, -3.00], fov: 55, near: 0.12, roomCut: 'hydro' },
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
    if (t === 'error' || t === 'warning') console.log('CONS', t, msg.text().slice(0, 300));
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
    // Hide chrome; keep the WebGL canvas visible.
    document.querySelectorAll('body *').forEach((el) => {
      if (el.tagName === 'CANVAS') return;
      if (el.querySelector && el.querySelector('canvas')) return;
      const st = window.getComputedStyle(el);
      if (!st) return;
      const pos = st.position;
      if (pos === 'fixed' || pos === 'absolute' || pos === 'sticky') hide(el);
    });
  });
  await page.waitForTimeout(200);

  for (const shot of shots) {
    await page.evaluate(({ room, cam }) => {
      // Stay in cutaway for layers, but pin roomCut via the override so the front wall is opened.
      window.__ship3dCamOverride = cam;
    }, shot);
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
      'OathPlate', 'OathBack', 'TableTop', 'bench_Seat', 'bench_Back',
      'bench_back_Seat', 'bench_back_Back', 'StoveBody', 'FridgeBody',
      'WinFrame', 'WinGlass', 'rack_back_panel', 'rack_front_sill',
    ]);
    const found = {};
    const all = [];
    const world = window.__ship3dWorld;
    let root = (world && world.scene) || null;
    if (!root) {
      root = window.__ship3dCamera;
      while (root && root.parent) root = root.parent;
    }
    const visit = (obj) => {
      if (obj && obj.name && names.has(obj.name)) {
        obj.updateWorldMatrix(true, false);
        const e = obj.matrixWorld.elements;
        const rec = { name: obj.name, wx: e[12], wy: e[13], wz: e[14] };
        all.push(rec);
        found[obj.name] = rec;
      }
      if (obj && obj.children) obj.children.forEach(visit);
    };
    if (root) visit(root);
    const seats = all.filter((x) => x.name === 'bench_Seat');
    const backs = all.filter((x) => x.name === 'bench_Back');
    const nearest = (list, z) => list.slice().sort((a, b) => Math.abs(a.wz - z) - Math.abs(b.wz - z))[0];
    const pairAt = (label, seatZHint, expect) => {
      const s = nearest(seats, seatZHint);
      const b = s ? nearest(backs, s.wz) : null;
      if (!s || !b) return { ok: false, reason: 'missing' };
      const dz = b.wz - s.wz;
      const ok = expect === '-z' ? dz > 0.05 : dz < -0.05;
      return { ok, dz: +dz.toFixed(3), seatZ: +s.wz.toFixed(3), backZ: +b.wz.toFixed(3), expect, label };
    };
    // World Z: mess door-side bench ~-1.1, mess stern bench uses bench_back_*, hydro bench ~1.0
    const facing = {
      mess_door_bench: pairAt('mess_door_bench', -1.1, '-z'),
      mess_stern_bench: (() => {
        const s = all.find((x) => x.name === 'bench_back_Seat');
        const b = all.find((x) => x.name === 'bench_back_Back');
        if (!s || !b) return { ok: false, reason: 'missing' };
        const dz = b.wz - s.wz;
        return { ok: dz < -0.05, dz: +dz.toFixed(3), seatZ: +s.wz.toFixed(3), backZ: +b.wz.toFixed(3), expect: '+z' };
      })(),
      hydro_bench: pairAt('hydro_bench', 1.0, '-z'),
    };
    return {
      found,
      all,
      facing,
      oath: all.some((x) => x.name === 'OathPlate'),
      farm: all.some((x) => x.name === 'rack_back_panel'),
      winX: (all.find((x) => x.name === 'WinFrame') || {}).wx ?? null,
      worldKeys: world ? Object.keys(world) : [],
      hasScene: !!(world && world.scene),
      allCount: all.length,
    };
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors }, null, 2));
  console.log('PROBE', JSON.stringify(probe, null, 2));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  const hard = ['mess_door_bench', 'mess_stern_bench', 'hydro_bench'].some((k) => probe.facing[k] && probe.facing[k].ok === false);
  if (hard) {
    console.log('HARD FAIL chair facing');
    process.exit(4);
  }
  console.log('DONE', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
