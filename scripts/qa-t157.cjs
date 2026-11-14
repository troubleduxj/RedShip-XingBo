const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = path.join('art', 'ship', 'interior_v2', 'qa', 't157');
fs.mkdirSync(outDir, { recursive: true });

const rooms = [
  ['cutaway', null, 'cutaway.png'],
  ['room', 'cabin_zhou', 0, 'cabin-zhou-wide.png'],
  ['room', 'cabin_zhou', 1, 'cabin-zhou-detail.png'],
  ['room', 'cabin_lu', 0, 'cabin-lu-wide.png'],
  ['room', 'cabin_ali', 0, 'cabin-ali-wide.png'],
  ['room', 'cabin_chen', 0, 'cabin-chen-wide.png'],
  ['room', 'cold_store', 0, 'cold-wide.png'],
  ['room', 'cold_store', 1, 'cold-detail.png'],
  ['room', 'logistics', 0, 'logistics-wide.png'],
  ['room', 'logistics', 1, 'logistics-detail.png'],
  ['room', 'workshop', 0, 'workshop.png'],
  ['room', 'medbay', 0, 'medbay-wide.png'],
  ['room', 'bridge', 0, 'bridge-wide.png'],
];

const custom = [
  ['cabin_zhou', [12.55, -2.65, 5.42], [12.85, -3.7, 2.05], 'cabin-zhou-hero.png'],
  ['cabin_zhou', [12.7, -3.05, 4.15], [14.05, -3.7, 2.9], 'cabin-zhou-vanity.png'],
  ['cabin_zhou', [13.15, -3.05, 3.55], [11.55, -3.85, 2.1], 'cabin-zhou-berth.png'],
  ['cabin_lu', [16.05, -2.65, 5.42], [16.35, -3.7, 2.05], 'cabin-lu-hero.png'],
  ['cold_store', [19.6, 3.55, 4.6], [19.5, 2.7, -2.8], 'cold-hero.png'],
  ['logistics', [14.2, 0.35, 4.7], [14.0, -0.3, -3.2], 'logistics-hero.png'],
];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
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

  for (const item of rooms) {
    const kind = item[0];
    let filename;
    try {
      if (kind === 'cutaway') {
        filename = item[2];
        await page.evaluate(() => {
          window.__ship3d.setLayout('landscape');
          window.__ship3d.setMode('cutaway');
          window.__ship3d.resetView();
        });
      } else {
        filename = item[3];
        await page.evaluate(([r, c]) => {
          window.__ship3d.setLayout('landscape');
          window.__ship3d.focusRoom(r, c);
        }, [item[1], item[2]]);
      }
      await page.waitForTimeout(2800);
      const file = path.join(outDir, filename);
      await page.screenshot({ path: file, type: 'png' });
      console.log('SHOT', filename, fs.statSync(file).size);
    } catch (e) {
      console.log('FAIL', item.join(','), String(e));
    }
  }

  const setCam = async (pos, target) => page.evaluate(([p, t]) => {
    const canvas = document.querySelector('canvas');
    const st = canvas && (canvas.__r3f?.getState?.() || canvas.__r3f?.root?.getState?.());
    const cam = st?.camera || window.__ship3dCamera;
    if (!cam) return false;
    cam.position.set(p[0], p[1], p[2]);
    cam.lookAt(t[0], t[1], t[2]);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    return true;
  }, [pos, target]);

  for (const [room, pos, target, filename] of custom) {
    try {
      await page.evaluate((r) => {
        window.__ship3d.setLayout('landscape');
        window.__ship3d.focusRoom(r, 0);
      }, room);
      await page.waitForTimeout(2000);
      const ok = await setCam(pos, target);
      console.log('CUSTOM_CAM', filename, ok);
      await page.waitForTimeout(600);
      const file = path.join(outDir, filename);
      await page.screenshot({ path: file, type: 'png' });
      console.log('SHOT', filename, fs.statSync(file).size);
    } catch (e) {
      console.log('FAIL', filename, String(e));
    }
  }

  await browser.close();
  console.log('done', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});

