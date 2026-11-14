const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = path.join('C:\\Users\\duxia\\agent-tools\\cabin-v5-qa');
fs.mkdirSync(outDir, { recursive: true });

const rooms = ['cabin_zhou', 'cabin_lu', 'cabin_lin', 'cabin_ali', 'cabin_su', 'cabin_chen'];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => {
    console.log('PAGEERROR', e.message);
    errors.push(e.message);
  });
  const url = 'http://127.0.0.1:5181/?page=ship&layout=landscape&interior=v2&live=0&debug=1&v=cabin-v5';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const ready = await page.waitForFunction(
    () => window.__ship3d && typeof window.__ship3d.focusRoom === 'function',
    null,
    { timeout: 45000 },
  ).then(() => true).catch(() => false);
  if (!ready) {
    await page.screenshot({ path: path.join(outDir, 'boot-fail.png'), type: 'png' });
    console.log('no api');
    await browser.close();
    process.exit(2);
  }
  const t0 = Date.now();
  const glbOk = await page.waitForSelector('[data-testid="glb-loading"]', { state: 'detached', timeout: 120000 }).then(() => true).catch(() => false);
  console.log('glbReady', glbOk, 'waitMs', Date.now() - t0);
  if (!glbOk) {
    await page.screenshot({ path: path.join(outDir, 'glb-timeout.png'), type: 'png' });
    console.log('glb still loading');
    await browser.close();
    process.exit(2);
  }
  await page.waitForTimeout(1500);
  await page.keyboard.press('h');

  const probeNames = [
    'Mattress', 'InfoScreen', 'InfoBezel', 'SpareDoorLeaf', 'SpareDoorFrame',
    'BathDoor', 'WardCarcass', 'SideCoatRail', 'BerthLockerCarcass', 'Worktop',
  ];

  for (const room of rooms) {
    await page.evaluate((r) => {
      window.__ship3d.setLayout('landscape');
      window.__ship3d.focusRoom(r, 0);
    }, room);
    await page.waitForTimeout(3500);
    const file = path.join(outDir, room + '-wide.png');
    await page.screenshot({ path: file, type: 'png' });
    console.log('SHOT', file, fs.statSync(file).size);
  }

  // One interior complement from just inside Zhou's door, looking inward,
  // using the official QA override (not the deliverable cam).
  await page.evaluate(() => {
    window.__ship3d.focusRoom('cabin_zhou', 0);
  });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__ship3dCamOverride = {
      pos: [12.4, -2.9, 4.55],
      target: [13.2, -3.4, 1.4],
      fov: 62,
      roomCut: 'cabin_zhou',
    };
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, 'cabin_zhou-interior.png'), type: 'png' });
  console.log('SHOT interior', fs.statSync(path.join(outDir, 'cabin_zhou-interior.png')).size);
  await page.evaluate(() => { delete window.__ship3dCamOverride; });

  const probe = await page.evaluate((names) => {
    const world = window.__ship3dWorld;
    const out = { ok: false, found: {}, notes: [] };
    if (!world || !world.scene) {
      out.notes.push('no __ship3dWorld.scene');
      return out;
    }
    world.scene.traverse((obj) => {
      if (names.includes(obj.name)) {
        obj.updateWorldMatrix(true, false);
        const e = obj.matrixWorld.elements;
        if (!out.found[obj.name]) out.found[obj.name] = { wx: e[12], wy: e[13], wz: e[14], count: 0 };
        out.found[obj.name].count += 1;
      }
    });
    out.ok = true;
    return out;
  }, probeNames);
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify(probe, null, 2));
  console.log('PROBE', JSON.stringify(probe));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  console.log('done', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
