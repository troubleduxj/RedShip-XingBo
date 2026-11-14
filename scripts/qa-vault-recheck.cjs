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
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0,200)); });
  await page.goto('http://127.0.0.1:5173/?page=ship&interior=v2&live=0&debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => !!(window).__ship3d)) break;
  }
  if (!(await page.evaluate(() => !!(window).__ship3d))) {
    console.log('no api');
    await browser.close();
    process.exit(2);
  }
  async function shot(room, name) {
    await page.evaluate((r) => (window).__ship3d.focusRoom(r, 0), room);
    await page.waitForTimeout(3500);
    const file = path.join(outDir, name);
    await page.screenshot({ path: file, type: 'png' });
    console.log('shot', room, file, fs.statSync(file).size);
  }
  await shot('vault', 'qa-vault.png');
  await shot('mess', 'qa-mess-after-vault.png');
  console.log('errors', errors.slice(0,5));
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(String(e)); process.exit(1); });
