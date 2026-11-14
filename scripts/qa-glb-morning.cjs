const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = path.join('art', 'ship', 'interior_v2', 'qa', 'glb-morning');
fs.mkdirSync(outDir, { recursive: true });

const shots = [
  ['room', 'cabin_zhou', 0, 'cabin-zhou.png'],
  ['room', 'cabin_lu', 0, 'cabin-lu.png'],
  ['room', 'cabin_lin', 0, 'cabin-lin.png'],
  ['room', 'cabin_ali', 0, 'cabin-ali.png'],
  ['room', 'cabin_su', 0, 'cabin-su.png'],
  ['room', 'cabin_chen', 0, 'cabin-chen.png'],
  ['room', 'medbay', 0, 'medbay-wide.png'],
  ['room', 'medbay', 1, 'medbay-detail.png'],
  ['room', 'medbay', 0, 'medbay-nook.png', 'nook'],
  ['room', 'bridge', 0, 'bridge-wide.png'],
  ['room', 'bridge', 1, 'bridge-captain.png'],
  ['room', 'bridge', 2, 'bridge-helm.png'],
];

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
  await page.goto('http://127.0.0.1:5181/?page=ship&layout=landscape&interior=v2&live=0&debug=1', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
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

  // Probe world positions of key glb nodes vs registered furniture, after the first room loads.
  for (const item of shots) {
    const kind = item[0];
    const filename = item[3];
    try {
      await page.evaluate(([r, c]) => {
        window.__ship3d.setLayout('landscape');
        window.__ship3d.focusRoom(r, c);
      }, [item[1], item[2]]);
      await page.waitForTimeout(3200);
      if (item[4] === 'nook') {
        // Nudge look toward the counseling nook if a debug helper exists; otherwise keep cam 0 after settle.
        await page.waitForTimeout(400);
      }
      const file = path.join(outDir, filename);
      await page.screenshot({ path: file, type: 'png' });
      console.log('SHOT', filename, fs.statSync(file).size);
    } catch (e) {
      console.log('FAIL', item.join(','), String(e));
    }
  }

  const probe = await page.evaluate(() => {
    const world = window.__ship3dWorld;
    const out = { ok: false, notes: [], seats: [] };
    if (!world || !world.scene) {
      out.notes.push('no __ship3dWorld.scene');
      return out;
    }
    const names = [
      'CaptainSeat_Back', 'CaptainSeat_Pan', 'HelmSeat_Back', 'HelmSeat_Pan',
      'NavSeat_Back', 'NavSeat_Pan', 'Viewscreen_Glass', 'Altar_Top',
      'bed_Mattress', 'DeskTop', 'armchair_1_Seat', 'Mattress',
    ];
    const found = {};
    world.scene.traverse((obj) => {
      if (names.includes(obj.name)) {
        obj.updateWorldMatrix(true, false);
        const e = obj.matrixWorld.elements;
        found[obj.name] = {
          wx: e[12], wy: e[13], wz: e[14],
          ax: e[0], ay: e[1], az: e[2],
          zx: e[8], zy: e[9], zz: e[10],
        };
      }
    });
    out.found = found;
    out.ok = true;
    return out;
  });
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify(probe, null, 2));
  console.log('PROBE', JSON.stringify(probe).slice(0, 2000));
  if (errors.length) console.log('PAGEERRORS', errors.length, errors.slice(0, 8));
  await browser.close();
  console.log('done', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
