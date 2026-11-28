/* ============================================================
   冒烟测试：用 Playwright 打开各入口，验证页面真的渲染出来、模型真的加载到。
   这是唯一覆盖「浏览器里到底能不能跑」的一层——vitest 全是 node 环境纯逻辑。

   用法：
     npm run smoke                              # 自己起 vite preview（先 npm run build）
     SMOKE_BASE_URL=http://127.0.0.1:5173 npm run smoke   # 复用已开着的 dev server

   退出码 0 = 全过；非 0 = 有入口挂了（CI 直接失败）。
   ============================================================ */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { pinEsbuild } from './pin-esbuild.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = 4173;
const BASE = process.env.SMOKE_BASE_URL || `http://127.0.0.1:${PORT}`;
/** 无头浏览器用 SwiftShader 软件渲染 WebGL，首帧比真机慢，给足余量 */
const NAV_TIMEOUT = 45000;

/** 浏览器噪声：不影响页面正确性，也不该让 CI 变红 */
const IGNORED_CONSOLE = [
  /favicon/i,
  /AudioContext was not allowed to start/i,
  /WebGL.*software/i,
  // 冒烟测试只起前端，没有 backend serve；舞台 / 观察者页本来就允许连不上（降级 local）
  /WebSocket connection to .*\/ws\/stage.* failed/i,
];

const CASES = [
  {
    name: 'stage · OBS 横屏（?page=ship&layout=landscape）',
    url: '/?page=ship&layout=landscape',
    async check(page) {
      await page.waitForSelector('[data-testid="ship-stage"]', { timeout: NAV_TIMEOUT });
      await page.waitForSelector('canvas', { timeout: NAV_TIMEOUT });
    },
  },
  {
    name: 'watch · 裸根路径（观察者视图）',
    url: '/',
    async check(page) {
      await page.waitForSelector('[data-testid="ship-stage"]', { timeout: NAV_TIMEOUT });
      await page.waitForSelector('canvas', { timeout: NAV_TIMEOUT });
    },
  },
  {
    name: 'console · 导播控制台（?page=console）',
    url: '/?page=console',
    async check(page) {
      await page.waitForSelector('nav[aria-label="控制台视图"]', { timeout: NAV_TIMEOUT });
      const views = await page.locator('nav[aria-label="控制台视图"] button').count();
      if (views !== 3) throw new Error(`控制台视图数量应为 3，实际 ${views}`);
      const body = await page.locator('body').innerText();
      if (!body.includes('控制台')) throw new Error('控制台标题没渲染出来');
    },
  },
  {
    name: 'experience · 互动序章（?page=experience）',
    url: '/?page=experience',
    async check(page) {
      await page.waitForFunction(() => (document.body.innerText || '').length > 50, undefined, { timeout: NAV_TIMEOUT });
    },
  },
];

async function waitForServer(url, deadlineMs = 60000) {
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return;
    } catch {
      /* 还没起来 */
    }
    await sleep(300);
  }
  throw new Error(`preview server 没能在 ${deadlineMs}ms 内起来：${url}`);
}

/** 没给 SMOKE_BASE_URL 时自己起 vite preview；返回 stop() */
async function startPreview() {
  if (process.env.SMOKE_BASE_URL) return () => {};
  // 直接起 vite preview，但先把本机全局 esbuild 覆盖挡掉（见 pin-esbuild.mjs）；
  // 中间不再套一层 scripts/dev.mjs，否则 kill 只能杀掉包装进程、留下孤儿占着端口。
  pinEsbuild();
  const vite = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: process.env,
  });
  const stop = () => {
    if (child.exitCode !== null || child.killed) return;
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill();
    }
  };
  try {
    await waitForServer(BASE);
  } catch (err) {
    stop();
    throw err;
  }
  return stop;
}

/** 单个入口的硬上限（导航 + 断言 + 收尾），超出按失败记录并继续下一个 */
const CASE_TIMEOUT = 90000;
/** 关闭页面 / 浏览器的上限：CI 无 GPU 时 SwiftShader 下的 WebGL 页面偶尔关不掉 */
const CLOSE_TIMEOUT = 15000;

/** p 在 ms 内没完成就 reject（不取消 p，只是不再等它） */
function within(p, ms, what) {
  let timer;
  return Promise.race([
    p.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} 超过 ${ms / 1000}s`)), ms);
    }),
  ]);
}

/** 每个入口一个独立浏览器：上一个入口的 WebGL 上下文卡死不会拖住下一个 */
function launch() {
  return chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
}

async function closeQuietly(browser, problems) {
  try {
    await within(browser.close(), CLOSE_TIMEOUT, '关闭浏览器');
  } catch (err) {
    problems?.push?.(`收尾: ${String(err).split('\n')[0]}`);
    // 关不掉就直接杀进程，避免占着资源让后面的入口也卡住
    try {
      browser.process?.()?.kill('SIGKILL');
    } catch {
      /* 已经退出 */
    }
  }
}

async function run() {
  const stopPreview = await startPreview();
  const failures = [];
  try {
    for (const c of CASES) {
      const t0 = Date.now();
      const browser = await launch();
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await context.newPage();
      const problems = [];

      page.on('pageerror', (e) => problems.push(`未捕获异常: ${String(e).split('\n')[0]}`));
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const text = m.text();
        if (IGNORED_CONSOLE.some((re) => re.test(text))) return;
        problems.push(`console.error: ${text.slice(0, 200)}`);
      });
      // 模型 404 是真实事故：assets 没入库时页面照样「能开」，但全是空舱
      page.on('response', (r) => {
        if (r.url().includes('/models/') && r.status() >= 400) problems.push(`模型 ${r.status()}: ${r.url()}`);
      });

      try {
        await within(
          (async () => {
            await page.goto(BASE + c.url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
            await c.check(page);
            // 给异步资源（GLB / WS 重连）一点时间把错误暴露出来
            await page.waitForTimeout(1500);
          })(),
          CASE_TIMEOUT,
          '导航与断言',
        );
      } catch (err) {
        problems.push(`断言失败: ${String(err).split('\n')[0]}`);
      }

      await closeQuietly(browser, problems);
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (problems.length) {
        failures.push({ name: c.name, problems });
        console.log(`✗ ${c.name}（${secs}s）`);
        for (const p of problems) console.log(`    ${p}`);
      } else {
        console.log(`✓ ${c.name}（${secs}s）`);
      }
    }
  } finally {
    stopPreview();
  }

  if (failures.length) {
    console.error(`\n冒烟测试失败：${failures.length}/${CASES.length} 个入口有问题`);
    return 1;
  }
  console.log(`\n冒烟测试通过：${CASES.length}/${CASES.length}`);
  return 0;
}

/** 整轮硬超时：软件渲染偶尔会卡住，CI 里不允许无限等 */
const WATCHDOG_MS = 6 * 60 * 1000;

setTimeout(() => {
  console.error(`\n冒烟测试超时（${WATCHDOG_MS / 1000}s），强制退出`);
  process.exit(1);
}, WATCHDOG_MS).unref?.();

// 显式退出：preview 子进程与 playwright 的句柄可能让事件循环多挂一会儿，CI 里等不起
run()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
