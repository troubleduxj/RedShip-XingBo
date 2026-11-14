const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'elev-qa');
fs.mkdirSync(outDir, { recursive: true });

const CX = 23.85;
const CZ = 3.65;
const B = -1.4; // deck B floor
const eye = B + 1.55;

const shots = [
  // corridor, doors closed — pull back so the frame is in view
  {
    name: 'corridor-closed.png',
    door: 0,
    y: B,
    cam: { pos: [CX, eye, 6.55], target: [CX, B + 1.45, 4.95], fov: 50, near: 0.12, roomCut: null },
  },
  // corridor, doors open — see into the car
  {
    name: 'corridor-open.png',
    door: 1,
    y: B,
    cam: { pos: [CX, eye, 6.55], target: [CX, B + 1.45, 4.95], fov: 50, near: 0.12, roomCut: null },
  },
  // inside car looking at the door
  {
    name: 'car-door.png',
    door: 0,
    y: B,
    cam: { pos: [CX, eye, CZ - 0.2], target: [CX, B + 1.45, CZ + 1.15], fov: 55, near: 0.12, roomCut: null },
  },
  // inside car looking at the back wall / screen, slightly up to catch cove lights
  {
    name: 'car-interior.png',
    door: 0,
    y: B,
    cam: { pos: [CX + 0.2, B + 1.5, CZ + 0.65], target: [CX, B + 1.85, CZ - 1.05], fov: 58, near: 0.12, roomCut: null },
  },
  // shaft cutaway from the starboard stage side
  {
    name: 'shaft-cutaway.png',
    door: 1,
    y: B,
    cam: { pos: [CX + 3.4, B + 3.1, 8.4], target: [CX, B + 1.3, CZ], fov: 48, near: 0.2, roomCut: null },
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
    .waitForSelector('[data-testid="glb-loading"]', { state: 'detached', timeout: 120000 })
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
    window.__ship3d.resetView();
  });
  await page.waitForTimeout(800);
  await page.keyboard.press('h');
  await page.waitForTimeout(400);

  for (const shot of shots) {
    await page.evaluate(({ door, y, cam }) => {
      const w = window.__ship3dWorld;
      if (w && w.elevator) {
        const e = w.elevator;
        e.y = y;
        e.v = 0;
        e.dir = null;
        e.stopDeck = 'B';
        e.phase = door > 0.5 ? 'doorsOpen' : 'idle';
        e.door = door;
        // pin: the sim would lerp the door shut again on the next tick
        e.update = function () {
          this.y = y;
          this.v = 0;
          this.door = door;
          this.phase = door > 0.5 ? 'doorsOpen' : 'idle';
        };
      }
      window.__ship3dCamOverride = cam;
    }, shot);
    await page.waitForTimeout(2200);
    const info = await page.evaluate(() => {
      const c = window.__ship3dCamera;
      const w = window.__ship3dWorld;
      const names = ['CarDoor_L', 'CarDoor_R', 'LandDoor_B_L', 'LandDoor_B_R'];
      const doors = {};
      let root = c;
      while (root && root.parent) root = root.parent;
      if (root) {
        names.forEach((n) => {
          const o = root.getObjectByName(n);
          if (o) doors[n] = [+o.position.x.toFixed(3), +o.position.y.toFixed(3), +o.position.z.toFixed(3)];
        });
      }
      return {
        pos: c ? [c.position.x, c.position.y, c.position.z] : null,
        near: c && c.near,
        fov: c && c.fov,
        elev: w && w.elevator ? { y: w.elevator.y, door: w.elevator.door, phase: w.elevator.phase } : null,
        doors,
      };
    });
    const file = path.join(outDir, shot.name);
    await page.screenshot({ path: file, type: 'png' });
    console.log('SHOT', shot.name, fs.statSync(file).size, JSON.stringify(info));
  }

  const probe = await page.evaluate(() => {
    const w = window.__ship3dWorld;
    return {
      elevator: w && w.elevator ? { y: w.elevator.y, door: w.elevator.door } : null,
      errors: 0,
    };
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ probe, errors }, null, 2));
  console.log('DONE', { errors });
  await browser.close();
  if (errors.length) process.exit(3);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
