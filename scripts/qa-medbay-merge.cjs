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
    await page.screenshot({ path: path.join(outDir, 'qa-boot-fail.png'), type: 'png' });
    console.log('no api');
    await browser.close();
    process.exit(2);
  }
  const mapText = await page.evaluate(() => (document.body.innerText || ''));
  console.log('has_counsel_word', /心理疏导|counsel/i.test(mapText));
  console.log('has_medbay', /医疗|medbay/i.test(mapText));
  // list rooms if API exposes
  const rooms = await page.evaluate(() => {
    const api = window.__ship3d;
    if (api.listRooms) return api.listRooms();
    if (api.rooms) return api.rooms;
    return null;
  });
  console.log('rooms', JSON.stringify(rooms));
  await page.evaluate(() => window.__ship3d.focusRoom('medbay', 0));
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(outDir, 'qa-medbay-merged.png'), type: 'png' });
  // try second cam if exists for counsel nook angle
  try {
    await page.evaluate(() => window.__ship3d.focusRoom('medbay', 1));
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(outDir, 'qa-medbay-cam1.png'), type: 'png' });
    console.log('cam1 ok');
  } catch (e) { console.log('cam1 skip', String(e)); }
  // counsel should fail or redirect
  let counselResult = null;
  try {
    counselResult = await page.evaluate(() => {
      try { window.__ship3d.focusRoom('counsel', 0); return 'focused'; }
      catch (e) { return 'throw:' + e.message; }
    });
  } catch (e) { counselResult = String(e); }
  console.log('counsel_focus', counselResult);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, 'qa-counsel-gone.png'), type: 'png' });
  console.log('sizes', fs.statSync(path.join(outDir,'qa-medbay-merged.png')).size);
  await browser.close();
  console.log('done');
})().catch((e) => { console.error(String(e)); process.exit(1); });
