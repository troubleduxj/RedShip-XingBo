const { chromium } = require('playwright');
const path = require('path');
const outDir = path.join('art', 'ship', 'interior_v2', 'qa');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto('http://127.0.0.1:5173/?page=ship&interior=v2&live=0', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5000);
  await page.waitForFunction(() => window.__ship3d && typeof window.__ship3d.focusRoom === 'function', null, { timeout: 45000 });
  async function shot(room, name) {
    await page.evaluate((r) => window.__ship3d.focusRoom(r, 0), room);
    await page.waitForTimeout(3000);
    const file = path.join(outDir, name);
    await page.screenshot({ path: file, type: 'png' });
    console.log('shot', room, file);
    return file;
  }
  await shot('mess', 'qa-mess.png');
  await shot('cabin_zhou', 'qa-cabin_zhou.png');
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(String(e)); process.exit(1); });
