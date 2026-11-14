const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outputDir = path.resolve('output', 'playwright', 'room-recheck');
fs.mkdirSync(outputDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (error) => console.error('PAGEERROR', error.message));
  await page.goto('http://127.0.0.1:5181/?page=ship&layout=landscape&interior=v2&live=0&debug=1', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await page.waitForFunction(
    () => window.__ship3d && typeof window.__ship3d.focusRoom === 'function',
    null,
    { timeout: 45000 },
  );

  const shots = [
    ['bridge', 0, 'bridge-wide.png'],
    ['bridge', 1, 'bridge-table.png'],
    ['medbay', 0, 'medbay-wide.png'],
    ['medbay', 1, 'medbay-nurse.png'],
    ['medbay', 2, 'medbay-counsel.png'],
    ['cabin_zhou', 0, 'cabin-zhou-wide.png'],
    ['cabin_zhou', 1, 'cabin-zhou-keepsake.png'],
  ];

  for (const [room, camera, filename] of shots) {
    await page.evaluate(([id, index]) => window.__ship3d.focusRoom(id, index), [room, camera]);
    await page.waitForTimeout(2800);
    const filenamePath = path.join(outputDir, filename);
    await page.screenshot({ path: filenamePath, type: 'png' });
    console.log('SHOT', room, camera, filenamePath, fs.statSync(filenamePath).size);
  }

  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
