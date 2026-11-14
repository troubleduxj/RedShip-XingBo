const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const outDir = path.join('art', 'ship', 'interior_v2', 'qa');
(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.type(), m.text()); });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto('http://127.0.0.1:5173/?page=ship&interior=v2&live=0&debug=1', { waitUntil: 'networkidle', timeout: 90000 });
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(1000);
    const info = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      let px = null;
      if (c) {
        try {
          const ctx = c.getContext('webgl2') || c.getContext('webgl');
          px = { w: c.width, h: c.height, webgl: !!ctx };
        } catch (e) { px = String(e); }
      }
      return { hasApi: !!(window).__ship3d, canvas: !!c, px, fpsText: (document.body.innerText||'').match(/\d+\s*FPS/)?.[0] };
    });
    console.log('tick', i, JSON.stringify(info));
    if (info.hasApi && info.px && info.px.w > 0) break;
  }
  await page.evaluate(() => window.__ship3d.focusRoom('mess', 0));
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(outDir, 'qa-mess-recheck.png'), type: 'png' });
  await page.evaluate(() => window.__ship3d.focusRoom('vault', 0));
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(outDir, 'qa-vault.png'), type: 'png' });
  console.log('sizes', fs.statSync(path.join(outDir,'qa-mess-recheck.png')).size, fs.statSync(path.join(outDir,'qa-vault.png')).size);
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(String(e)); process.exit(1); });
