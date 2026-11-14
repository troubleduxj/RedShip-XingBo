const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const outDir = path.join('art', 'ship', 'interior_v2', 'qa');
fs.mkdirSync(outDir, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto('http://127.0.0.1:5173/?page=ship&interior=v2&live=0&debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => !!(window).__ship3d)) break;
  }
  if (!(await page.evaluate(() => !!(window).__ship3d))) {
    console.log('no api');
    await browser.close();
    process.exit(2);
  }
  for (const cam of [0, 1]) {
    await page.evaluate((c) => window.__ship3d.focusRoom('bridge', c), cam);
    await page.waitForTimeout(3500);
    const file = path.join(outDir, `qa-bridge-st-cam${cam}.png`);
    await page.screenshot({ path: file, type: 'png' });
    console.log('shot', cam, fs.statSync(file).size);
  }
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(String(e)); process.exit(1); });
