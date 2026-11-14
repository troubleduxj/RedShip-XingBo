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
  await page.goto('http://127.0.0.1:5173/?page=ship&interior=v2&live=0&debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(1000);
    if (await page.evaluate(() => !!(window).__ship3d)) break;
  }
  const before = await page.evaluate(() => {
    const api = window.__ship3d;
    return { rooms: api && api.listRooms ? api.listRooms() : null, hasFocus: !!(api && api.focusRoom) };
  });
  console.log('before', JSON.stringify(before));
  await page.evaluate(() => window.__ship3d.focusRoom('mess', 0));
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(outDir, 'qa-vault-pre-mess.png'), type: 'png' });
  await page.evaluate(() => window.__ship3d.focusRoom('vault', 0));
  await page.waitForTimeout(5000);
  const after = await page.evaluate(() => {
    const api = window.__ship3d;
    let state = null;
    try { state = api.getState ? api.getState() : (api.state || null); } catch (e) { state = String(e); }
    return { state, canvas: !!document.querySelector('canvas'), bodyHint: (document.body.innerText||'').slice(0,300) };
  });
  console.log('after', JSON.stringify(after).slice(0,800));
  await page.screenshot({ path: path.join(outDir, 'qa-vault.png'), type: 'png' });
  console.log('shot vault done');
  await browser.close();
})().catch((e) => { console.error(String(e)); process.exit(1); });
