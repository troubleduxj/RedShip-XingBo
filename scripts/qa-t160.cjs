const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = path.join('art', 'ship', 'interior_v2', 'qa', 't160');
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

  await browser.close();
  console.log('done', outDir);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
