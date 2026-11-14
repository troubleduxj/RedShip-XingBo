const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'mess-hydro-qa3');
fs.mkdirSync(outDir, { recursive: true });

const shots = [
  {
    name: 'mess-oath.png',
    cam: { pos: [32.40, 3.20, -3.20], target: [32.15, 3.25, -6.20], fov: 42, near: 0.12, roomCut: 'mess' },
  },
  {
    name: 'mess-oath-b.png',
    cam: { pos: [33.20, 3.25, -1.50], target: [32.15, 3.30, -6.20], fov: 50, near: 0.12, roomCut: 'mess' },
  },
  {
    name: 'mess-oath-c.png',
    cam: { pos: [32.15, 3.10, -4.20], target: [32.15, 3.20, -6.15], fov: 35, near: 0.12, roomCut: 'mess' },
  },
];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  await page.goto('http://127.0.0.1:5181/?page=ship&layout=landscape&interior=v2&live=0&debug=1', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  const ready = await page.waitForFunction(() => window.__ship3d && window.__ship3dWorld, null, { timeout: 45000 }).then(() => true).catch(() => false);
  if (!ready) { console.log('no api'); await browser.close(); process.exit(2); }
  const glbOk = await page.waitForSelector('[data-testid="glb-loading"]', { state: 'detached', timeout: 180000 }).then(() => true).catch(() => false);
  console.log('glbReady', glbOk);
  if (!glbOk) { await browser.close(); process.exit(2); }
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    window.__ship3d.setLayout('landscape');
    window.__ship3d.setMode('cutaway');
    if (typeof window.__ship3d.resetView === 'function') window.__ship3d.resetView();
    document.querySelectorAll('body *').forEach((el) => {
      if (el.tagName === 'CANVAS') return;
      if (el.querySelector && el.querySelector('canvas')) return;
      const st = window.getComputedStyle(el);
      if (st && (st.position === 'fixed' || st.position === 'absolute' || st.position === 'sticky')) el.style.visibility = 'hidden';
    });
  });
  await page.waitForTimeout(400);

  const probe = await page.evaluate(() => {
    const all = [];
    const mats = [];
    const visit = (obj) => {
      if (obj && obj.name && /Oath|bench_|TableTop|WinFrame|rack_back|Fridge|StoveBody/.test(obj.name)) {
        obj.updateWorldMatrix(true, false);
        const e = obj.matrixWorld.elements;
        all.push({ name: obj.name, wx: +e[12].toFixed(3), wy: +e[13].toFixed(3), wz: +e[14].toFixed(3) });
        if (/Oath/.test(obj.name) && obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of list) {
            mats.push({
              name: obj.name,
              type: m.type,
              map: !!(m.map),
              emissive: m.emissive && m.emissive.getHexString && m.emissive.getHexString(),
              ei: m.emissiveIntensity,
              color: m.color && m.color.getHexString && m.color.getHexString(),
            });
          }
        }
      }
      if (obj && obj.children) obj.children.forEach(visit);
    };
    if (window.__messGlb) visit(window.__messGlb);
    if (window.__hydroGlb) visit(window.__hydroGlb);
    const seats = all.filter((x) => x.name === 'bench_Seat');
    const backs = all.filter((x) => x.name === 'bench_Back');
    const nearest = (list, z) => list.slice().sort((a, b) => Math.abs(a.wz - z) - Math.abs(b.wz - z))[0];
    const face = (label, zHint, expect) => {
      const s = nearest(seats, zHint);
      const b = s ? nearest(backs, s.wz) : null;
      if (!s || !b) return { ok: false, reason: 'missing', label };
      const dz = b.wz - s.wz;
      const ok = expect === '-z' ? dz > 0.05 : dz < -0.05;
      return { ok, dz: +dz.toFixed(3), seatZ: +s.wz.toFixed(3), backZ: +b.wz.toFixed(3), expect, label };
    };
    const sternS = all.find((x) => x.name === 'bench_back_Seat');
    const sternB = all.find((x) => x.name === 'bench_back_Back');
    const facing = {
      mess_door_bench: face('mess_door_bench', -1.1, '-z'),
      mess_stern_bench: (!sternS || !sternB) ? { ok: false, reason: 'missing' } : { ok: (sternB.wz - sternS.wz) < -0.05, dz: +(sternB.wz - sternS.wz).toFixed(3), seatZ: sternS.wz, backZ: sternB.wz, expect: '+z' },
      hydro_bench: face('hydro_bench', 1.0, '-z'),
    };
    return { all, mats, facing, hasMess: !!window.__messGlb, hasHydro: !!window.__hydroGlb };
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors }, null, 2));
  console.log('PROBE', JSON.stringify(probe, null, 2).slice(0, 4000));

  for (const shot of shots) {
    await page.evaluate((cam) => { window.__ship3dCamOverride = cam; }, shot.cam);
    await page.waitForTimeout(1600);
    const info = await page.evaluate(() => {
      const c = window.__ship3dCamera;
      if (!c) return null;
      const d = { x: 0, y: 0, z: 0 };
      if (c.getWorldDirection) {
        const v = { x: 0, y: 0, z: 0 };
        // getWorldDirection writes into a Vector3; synthesize via matrix if needed
      }
      const e = c.matrixWorld && c.matrixWorld.elements;
      // camera -Z axis in world is -e[8], -e[9], -e[10]
      const dir = e ? [-e[8], -e[9], -e[10]] : null;
      return {
        pos: [+c.position.x.toFixed(3), +c.position.y.toFixed(3), +c.position.z.toFixed(3)],
        dir: dir && dir.map((n) => +n.toFixed(3)),
        fov: c.fov,
        near: c.near,
        roomCut: c.userData && c.userData.roomCut,
      };
    });
    const file = path.join(outDir, shot.name);
    await page.screenshot({ path: file, type: 'png' });
    console.log('SHOT', shot.name, fs.statSync(file).size, JSON.stringify(info));
  }
  await browser.close();
  console.log('DONE');
})().catch((e) => { console.error(String(e)); process.exit(1); });
