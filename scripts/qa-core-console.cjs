const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'core-qa');
fs.mkdirSync(outDir, { recursive: true });
const shot = {
  name: 'core-console.png',
  cam: { pos: [2.85, 0.05, 4.15], target: [2.60, -0.30, 2.76], fov: 48, near: 0.12, roomCut: 'core' },
};
(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  await page.goto('http://127.0.0.1:5181/?page=ship&layout=landscape&interior=v2&live=0&debug=1', {
    waitUntil: 'domcontentloaded', timeout: 60000,
  });
  const ready = await page.waitForFunction(
    () => window.__ship3d && typeof window.__ship3d.setMode === 'function' && window.__ship3dWorld,
    null, { timeout: 45000 },
  ).then(() => true).catch(() => false);
  if (!ready) { console.log('no api'); await browser.close(); process.exit(2); }
  const glbOk = await page.waitForSelector('[data-testid="glb-loading"]', { state: 'detached', timeout: 180000 }).then(() => true).catch(() => false);
  console.log('glbReady', glbOk);
  if (!glbOk) { await browser.close(); process.exit(2); }
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__ship3d.setLayout('landscape');
    window.__ship3d.setMode('cutaway');
    if (typeof window.__ship3d.resetView === 'function') window.__ship3d.resetView();
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const hide = (el) => { if (el && el.style) el.style.visibility = 'hidden'; };
    document.querySelectorAll('canvas').forEach((el) => {
      const w = el.clientWidth || el.width || 0;
      const h = el.clientHeight || el.height || 0;
      if (w < 800 && h < 800) hide(el);
    });
    document.querySelectorAll('body *').forEach((el) => {
      if (el.tagName === 'CANVAS') return;
      if (el.querySelector && el.querySelector('canvas')) return;
      const st = window.getComputedStyle(el);
      if (!st) return;
      const pos = st.position;
      const text = (el.textContent || '').trim();
      if (pos === 'fixed' || pos === 'absolute' || pos === 'sticky') hide(el);
      else if (/FPS/i.test(text) && text.length < 40) hide(el);
    });
  });
  await page.evaluate((cam) => { window.__ship3dCamOverride = cam; }, shot.cam);
  await page.waitForTimeout(1800);
  const info = await page.evaluate(() => {
    const c = window.__ship3dCamera;
    return { pos: c ? [+c.position.x.toFixed(3), +c.position.y.toFixed(3), +c.position.z.toFixed(3)] : null, fov: c && c.fov, roomCut: c && c.userData && c.userData.roomCut };
  });
  const file = path.join(outDir, shot.name);
  await page.screenshot({ path: file, type: 'png' });
  console.log('SHOT', shot.name, fs.statSync(file).size, JSON.stringify(info));
  if (errors.length) console.log('PAGEERRORS', errors);
  await browser.close();
  console.log('DONE');
})().catch((e) => { console.error(String(e)); process.exit(1); });
