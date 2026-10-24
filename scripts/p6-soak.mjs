#!/usr/bin/env node
/**
 * P6 soak runner — plan D6.
 * Usage: node scripts/p6-soak.mjs --minutes 65 --restartAt 30 --workdir <TEMP> --repo <repo>
 */
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import process from 'node:process';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : def;
}
const minutes = Number(arg('minutes', '65'));
const restartAt = Number(arg('restartAt', '30'));
const workdir = arg('workdir', join(process.env.TEMP || '/tmp', 'redship-p6-soak'));
const repo = arg('repo', join(__dirname, '..'));
const frontPort = Number(arg('frontPort', '5180'));
const backPort = Number(arg('backPort', '8775'));

mkdirSync(workdir, { recursive: true });
mkdirSync(join(workdir, 'soak-shots'), { recursive: true });
mkdirSync(join(workdir, 'soak-serve'), { recursive: true });
const shotDir = join(repo, '.agents', 'screenshots', 'p6');
mkdirSync(shotDir, { recursive: true });

const jsonlPath = join(workdir, 'soak.jsonl');
const summaryPath = join(workdir, 'soak-summary.json');
const log = (...a) => console.log(new Date().toISOString(), ...a);

let playwright;
try {
  playwright = createRequire(join(workdir, 'package.json'))('playwright');
} catch {
  playwright = createRequire(join(workdir, 'node_modules', 'playwright', 'package.json'))('playwright');
}
const { chromium: cr } = playwright;

const children = [];
function track(p) { children.push(p); return p; }
function killTree(pid) {
  try { execFileSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' }); } catch {}
}
function cleanup() {
  for (const p of children) {
    if (p && !p.killed) killTree(p.pid);
  }
}
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });
process.on('SIGTERM', () => { cleanup(); process.exit(143); });

function backendRss() {
  try {
    const ps = '(Get-Process -Id (Get-NetTCPConnection -LocalPort ' + backPort + ' -State Listen).OwningProcess -ErrorAction Stop).WorkingSet64';
    const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' });
    return Number(String(out).trim()) || null;
  } catch { return null; }
}

function waitPort(port, ms = 60000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const ps = 'if (Get-NetTCPConnection -LocalPort ' + port + ' -State Listen -EA SilentlyContinue) { exit 0 } else { exit 1 }';
      execFileSync('powershell', ['-NoProfile', '-Command', ps]);
      return true;
    } catch {}
    execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 500']);
  }
  return false;
}

function spawnBackend() {
  const py = join(repo, 'backend', '.venv', 'Scripts', 'python.exe');
  const outDir = join(workdir, 'soak-serve');
  const args = ['-m', 'redship_engine', 'serve', '--llm', 'mock', '--port', String(backPort),
    '--tick-seconds', '8', '--seed', '20260601', '--danmaku', 'mock',
    '--out-dir', outDir,
    '--allow-origin', 'http://localhost:' + frontPort,
    '--allow-origin', 'http://127.0.0.1:' + frontPort];
  const env = { ...process.env, HTTP_PROXY: '', HTTPS_PROXY: '', http_proxy: '', https_proxy: '', ALL_PROXY: '' };
  const p = spawn(py, args, { cwd: join(repo, 'backend'), env, windowsHide: true });
  p.stdout.pipe(createWriteStream(join(workdir, 'soak-serve.log'), { flags: 'a' }));
  p.stderr.pipe(createWriteStream(join(workdir, 'soak-serve.err'), { flags: 'a' }));
  track(p);
  log('backend pid', p.pid);
  return p;
}

function spawnVite() {
  const p = spawn('cmd.exe', ['/c', 'npm', 'run', 'dev', '--', '--port', String(frontPort), '--strictPort'], {
    cwd: repo, env: { ...process.env }, windowsHide: true,
  });
  p.stdout.pipe(createWriteStream(join(workdir, 'vite.log'), { flags: 'a' }));
  p.stderr.pipe(createWriteStream(join(workdir, 'vite.err'), { flags: 'a' }));
  track(p);
  log('vite pid', p.pid);
  return p;
}

async function measureFps(page) {
  return page.evaluate(() => new Promise((resolve) => {
    let n = 0; const t0 = performance.now();
    function tick(t) { n++; if (t - t0 < 2000) requestAnimationFrame(tick); else resolve(n / 2); }
    requestAnimationFrame(tick);
  }));
}

async function viewportFill(page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return 0;
    const w = Math.min(c.width, 320), h = Math.min(c.height, 180);
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const ctx = off.getContext('2d');
    ctx.drawImage(c, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    let non = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] + data[i + 1] + data[i + 2] > 30) non++;
    }
    return non / (w * h);
  });
}

async function sample(page, cdp, tMin) {
  let metrics = {};
  try {
    const m = await cdp.send('Performance.getMetrics');
    for (const x of m.metrics) metrics[x.name] = x.value;
  } catch {}
  let postGc = null;
  try {
    await cdp.send('HeapProfiler.collectGarbage');
    const m2 = await cdp.send('Performance.getMetrics');
    postGc = m2.metrics.find((x) => x.name === 'JSHeapUsedSize')?.value ?? null;
  } catch {}
  const mem = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null).catch(() => null);
  const fps = await measureFps(page).catch(() => null);
  const fill = await viewportFill(page).catch(() => null);
  const p6 = await page.evaluate(() => window.__p6 || null).catch(() => null);
  const row = {
    t_min: tMin,
    JSHeapUsedSize: metrics.JSHeapUsedSize ?? null,
    JSHeapTotalSize: metrics.JSHeapTotalSize ?? null,
    JSHeapUsedSize_postGC: postGc,
    Nodes: metrics.Nodes ?? null,
    JSEventListeners: metrics.JSEventListeners ?? null,
    usedJSHeapSize: mem,
    fps,
    backend_rss: backendRss(),
    opens: p6?.opens ?? null,
    closes: p6?.closes ?? null,
    snapshots: p6?.snapshots ?? null,
    vote_result: p6?.msgCount?.vote_result ?? null,
    round: p6?.msgCount?.round ?? null,
    console_errors: p6?.consoleErrors ?? null,
    pageerrors: p6?.pageerrors ?? null,
    context_lost: p6?.contextLost ?? null,
    fill,
    ts: new Date().toISOString(),
  };
  writeFileSync(jsonlPath, JSON.stringify(row) + '\n', { flag: 'a' });
  log('sample', tMin, 'heap=', row.JSHeapUsedSize, 'fps=', fps, 'fill=', fill);
  return row;
}

async function main() {
  writeFileSync(jsonlPath, '');
  let backend = spawnBackend();
  spawnVite();
  if (!waitPort(backPort) || !waitPort(frontPort)) throw new Error('ports not ready');
  await sleep(3000);

  const browser = await cr.launch({
    headless: true,
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--no-proxy-server',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    window.__p6 = { opens: 0, closes: 0, snapshots: 0, msgCount: {}, consoleErrors: 0, pageerrors: 0, contextLost: 0 };
    const Orig = window.WebSocket;
    window.WebSocket = function (...args) {
      const ws = new Orig(...args);
      window.__p6.opens++;
      ws.addEventListener('close', () => { window.__p6.closes++; });
      ws.addEventListener('message', (ev) => {
        try {
          const j = JSON.parse(ev.data);
          const t = j.type || j.kind;
          if (t) window.__p6.msgCount[t] = (window.__p6.msgCount[t] || 0) + 1;
          if (t === 'snapshot') window.__p6.snapshots++;
        } catch {}
      });
      return ws;
    };
    window.WebSocket.prototype = Orig.prototype;
    window.addEventListener('error', () => { window.__p6.pageerrors++; });
    const _err = console.error;
    console.error = (...a) => { window.__p6.consoleErrors++; _err.apply(console, a); };
  });

  const url = 'http://127.0.0.1:' + frontPort + '/?page=ship&layout=landscape&ws=ws://127.0.0.1:' + backPort + '/ws/stage';
  await page.goto(url, { waitUntil: 'networkidle', timeout: 120000 });
  await sleep(5000);
  await page.evaluate(() => {
    document.querySelectorAll('canvas').forEach((c) => {
      c.addEventListener('webglcontextlost', () => { window.__p6.contextLost++; });
    });
  }).catch(() => {});

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable').catch(() => {});
  await cdp.send('HeapProfiler.enable').catch(() => {});

  const samples = [];
  const t0 = Date.now();
  let restarted = false;
  let reconnectMs = null;

  await page.screenshot({ path: join(shotDir, 'p6-soak-start.png'), type: 'png' });
  samples.push(await sample(page, cdp, 0));

  while (true) {
    const elapsedMin = (Date.now() - t0) / 60000;
    if (!restarted && restartAt > 0 && elapsedMin >= restartAt) {
      log('restart backend at', elapsedMin.toFixed(1));
      killTree(backend.pid);
      await sleep(20000);
      backend = spawnBackend();
      waitPort(backPort, 60000);
      const waitStart = Date.now();
      for (let i = 0; i < 60; i++) {
        await sleep(1000);
        const p6 = await page.evaluate(() => window.__p6).catch(() => null);
        if (p6 && p6.opens > (samples[samples.length - 1]?.opens || 0)) {
          reconnectMs = Date.now() - waitStart;
          break;
        }
      }
      await sleep(10000);
      await page.screenshot({ path: join(shotDir, 'p6-soak-reconnected.png'), type: 'png' });
      restarted = true;
      log('reconnectMs', reconnectMs);
    }
    const nextSample = samples.length * 5;
    if (elapsedMin >= nextSample && nextSample <= minutes) {
      await page.screenshot({ path: join(workdir, 'soak-shots', 't' + String(nextSample).padStart(2, '0') + '.png'), type: 'png' }).catch(() => {});
      samples.push(await sample(page, cdp, nextSample));
    }
    if (elapsedMin >= minutes) break;
    await sleep(5000);
  }

  await page.screenshot({ path: join(shotDir, 'p6-soak-end.png'), type: 'png' });
  await browser.close();
  cleanup();

  const summary = {
    minutes, restartAt, samples, reconnect_ms: reconnectMs, restarted,
    frontPort, backPort, repo, workdir, finished_at: new Date().toISOString(),
  };
  writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  log('done summary', summaryPath);

  const rows = samples.map((s) => {
    const fill = s.fill != null ? (s.fill * 100).toFixed(1) + '%' : '-';
    const fps = s.fps != null ? Number(s.fps).toFixed(1) : '-';
    return '| ' + [s.t_min, s.JSHeapUsedSize ?? '-', s.JSHeapUsedSize_postGC ?? '-', s.Nodes ?? '-', s.JSEventListeners ?? '-', fps, s.backend_rss ?? '-', (s.opens + '/' + s.closes + '/' + s.snapshots), (s.vote_result + '/' + s.round), s.console_errors, s.pageerrors, s.context_lost, fill].join(' | ') + ' |';
  }).join('\n');

  const status = minutes >= 60 ? 'RAN' : 'SHORT_SMOKE';
  const report = [
    '# P6 浸泡报告',
    '',
    '**状态**: ' + status + ' （由 scripts/p6-soak.mjs 自动生成）',
    '**完成时间**: ' + summary.finished_at,
    '**参数**: minutes=' + minutes + ', restartAt=' + restartAt + ', front=' + frontPort + ', back=' + backPort + ', llm=mock',
    '',
    '## 环境',
    '',
    '- Chromium: playwright headless + --use-angle=d3d11',
    '- 采样: `' + jsonlPath.replace(/\\/g, '/') + '`',
    '- Summary: `' + summaryPath.replace(/\\/g, '/') + '`',
    '',
    '## 采样表（每 5 分钟）',
    '',
    '| t_min | JSHeap raw | post-GC | Nodes | Listeners | fps | backend RSS | opens/closes/snapshots | vote/round | console err | pageerror | ctx lost | fill |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    rows,
    '',
    '## 重连',
    '',
    '- 已重启: ' + restarted,
    '- 重连耗时 ms: ' + (reconnectMs ?? 'n/a'),
    '- 截图: `.agents/screenshots/p6/p6-soak-start.png`, `p6-soak-reconnected.png`, `p6-soak-end.png`',
    '',
    '## 判据（人工复核）',
    '',
    '对照 soak-plan.md。**本文件不自动写 APPROVED。**',
    '',
    '## 后端耐力（本脚本未跑）',
    '',
    'plan §8 fast-forward / --run 300 / 加速 serve 需另开窗口补跑。',
    '',
  ].join('\n');
  writeFileSync(join(repo, '.agents', 'tasks', 'p6-prelive-polish', 'soak-report.md'), report, 'utf8');
  log('wrote soak-report.md');
}

main().catch((e) => { console.error(e); cleanup(); process.exit(1); });