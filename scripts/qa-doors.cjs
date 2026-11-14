const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const outDir = process.argv[2] || path.join('C:', 'Users', 'duxia', 'agent-tools', 'door-qa');
fs.mkdirSync(outDir, { recursive: true });

const shots = [
  {
    name: 'door-mess-closed.png',
    open: { mess: 0 },
    cam: { pos: [31.0, 3.35, 6.55], target: [31.0, 3.25, 4.95], fov: 50, near: 0.12, roomCut: null },
  },
  {
    name: 'door-mess-open.png',
    open: { mess: 1 },
    cam: { pos: [31.0, 3.35, 6.55], target: [31.0, 3.25, 4.95], fov: 50, near: 0.12, roomCut: null },
  },
  {
    name: 'door-medbay-closed.png',
    open: { medbay: 0 },
    cam: { pos: [20.5, 0.15, 6.55], target: [20.5, 0.05, 4.95], fov: 50, near: 0.12, roomCut: null },
  },
  {
    name: 'door-medbay-pocket.png',
    open: { medbay: 1 },
    cam: { pos: [21.45, 0.35, 6.15], target: [20.9, 0.55, 4.95], fov: 48, near: 0.12, roomCut: null },
  },
];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  page.on('console', (msg) => {
    const t = msg.type();
    if (t === 'error' || t === 'warning') console.log('CONS', t, msg.text().slice(0, 300));
  });
  await page.goto('http://127.0.0.1:5181/?page=ship&layout=landscape&interior=v2&live=0&debug=1', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  const ready = await page.waitForFunction(() => window.__ship3d && typeof window.__ship3d.setMode === 'function' && window.__ship3dWorld, null, { timeout: 45000 }).then(() => true).catch(() => false);
  if (!ready) {
    await page.screenshot({ path: path.join(outDir, 'boot-fail.png'), type: 'png' });
    console.log('no api');
    await browser.close();
    process.exit(2);
  }
  const t0 = Date.now();
  const glbOk = await page.waitForSelector('[data-testid="glb-loading"]', { state: 'detached', timeout: 180000 }).then(() => true).catch(() => false);
  console.log('glbReady', glbOk, 'waitMs', Date.now() - t0);
  if (!glbOk) {
    await page.screenshot({ path: path.join(outDir, 'glb-timeout.png'), type: 'png' });
    console.log('glb still loading');
    await browser.close();
    process.exit(2);
  }
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__ship3d.setLayout('landscape');
    window.__ship3d.setMode('cutaway');
    if (typeof window.__ship3d.resetView === 'function') window.__ship3d.resetView();
    document.querySelectorAll('body *').forEach((el) => {
      if (el.tagName === 'CANVAS') return;
      if (el.querySelector && el.querySelector('canvas')) return;
      const st = window.getComputedStyle(el);
      if (st && (st.position === 'fixed' || st.position === 'absolute' || st.position === 'sticky')) el.style.visibility = 'hidden';
    });
  });
  await page.waitForTimeout(600);

  for (const shot of shots) {
    await page.evaluate(({ open, cam }) => {
      window.__ship3dDoorOpen = open;
      window.__ship3dCamOverride = cam;
    }, shot);
    await page.waitForTimeout(2000);
    const file = path.join(outDir, shot.name);
    await page.screenshot({ path: file, type: 'png' });
    console.log('SHOT', shot.name, fs.statSync(file).size);
  }
  fs.writeFileSync(path.join(outDir, 'probe.json'), JSON.stringify({ errors }, null, 2));
  console.log('DONE', { errors });
  await browser.close();
  if (errors.length) process.exit(3);
})().catch((e) => { console.error(e); process.exit(1); });
