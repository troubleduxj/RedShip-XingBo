const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const outDir = path.join('art', 'ship', 'interior_v2', 'qa');
(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 180)));
  page.on('response', (r) => {
    if (r.status() >= 400) console.log('HTTP', r.status(), r.url().slice(0, 120));
  });
  await page.goto('http://127.0.0.1:5173/?page=ship&interior=v2&live=0&debug=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(1000);
    const info = await page.evaluate(() => ({
      hasApi: !!(window).__ship3d,
      canvas: !!document.querySelector('canvas'),
      title: document.title,
      text: (document.body && document.body.innerText || '').slice(0, 160),
    }));
    console.log('tick', i, JSON.stringify(info));
    if (info.hasApi) break;
  }
  if (!(await page.evaluate(() => !!(window).__ship3d))) {
    await page.screenshot({ path: path.join(outDir, 'qa-boot-fail.png'), type: 'png' });
    console.log('no api');
    await browser.close();
    process.exit(2);
  }
  await page.evaluate(() => window.__ship3d.focusRoom('vault', 0));
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(outDir, 'qa-vault.png'), type: 'png' });
  console.log('vault size', fs.statSync(path.join(outDir, 'qa-vault.png')).size);
  await page.evaluate(() => window.__ship3d.focusRoom('mess', 0));
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(outDir, 'qa-mess-after-vault.png'), type: 'png' });
  console.log('mess size', fs.statSync(path.join(outDir, 'qa-mess-after-vault.png')).size);
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(String(e)); process.exit(1); });
