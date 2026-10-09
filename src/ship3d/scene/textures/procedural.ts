/* ============================================================
   程序化贴图（canvas → CanvasTexture），按 key 全局缓存，不要 dispose。
   - panelTexture()：船壳 / 墙板面板分割线 + 铆钉点（灰度，RepeatWrapping，作 map 与底色相乘）
   - hazardTexture()：黄黑 45° 警示条（RepeatWrapping）
   - gratingTexture()：舱室地板格栅（1 张 = 1 m，RepeatWrapping）
   - textAtlas(labels)：等宽白字、透明底的文字图集 + 每个 label 的 uv 矩形
   - textTexture(text, opts)：单条文字（中文字体回退 Noto Sans SC / 微软雅黑）
   依赖 document：只能在组件内（浏览器）调用；node 单测不要 import 本文件。
   ============================================================ */
import * as THREE from 'three';

const cache = new Map<string, unknown>();

function cached<T>(key: string, make: () => T): T {
  let v = cache.get(key) as T | undefined;
  if (v === undefined) {
    v = make();
    cache.set(key, v);
  }
  return v;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, repeat: boolean, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** 确定性伪随机（贴图每次生成一致） */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const PANEL_TILE = {
  /** 一张贴图横向 / 纵向的面板数 */
  cols: 4,
  rows: 2,
};

/**
 * 面板贴图：cols × rows 块面板，块间深色分割线 + 沿边铆钉点 + 轻微色差。
 * 底色接近白（作 map 与材质 color 相乘，整体只轻微压暗），分割线约 55%。
 */
export function panelTexture(): THREE.CanvasTexture {
  return cached('panel', () => {
    const S = 512;
    const [c, g] = canvas(S, S);
    const rand = rng(7);
    const pw = S / PANEL_TILE.cols;
    const ph = S / PANEL_TILE.rows;
    g.fillStyle = 'rgb(232,232,232)';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < PANEL_TILE.cols; i++) {
      for (let j = 0; j < PANEL_TILE.rows; j++) {
        // 每块面板轻微明暗差 + 少量划痕
        const v = 214 + Math.floor(rand() * 30);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(i * pw + 3, j * ph + 3, pw - 6, ph - 6);
        g.strokeStyle = 'rgba(150,150,150,0.35)';
        g.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          const x = i * pw + 10 + rand() * (pw - 20);
          const y = j * ph + 10 + rand() * (ph - 20);
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + (rand() - 0.5) * 40, y + (rand() - 0.5) * 8);
          g.stroke();
        }
        // 检修小盖板（部分面板）
        if (rand() > 0.55) {
          g.strokeStyle = 'rgb(165,165,165)';
          g.lineWidth = 2;
          g.strokeRect(i * pw + pw * 0.62, j * ph + ph * 0.2, pw * 0.24, ph * 0.18);
        }
      }
    }
    // 分割线（贴图边缘各画半宽，平铺后拼成完整线）
    g.fillStyle = 'rgb(130,130,130)';
    for (let i = 0; i <= PANEL_TILE.cols; i++) g.fillRect(i * pw - 3, 0, 6, S);
    for (let j = 0; j <= PANEL_TILE.rows; j++) g.fillRect(0, j * ph - 3, S, 6);
    // 铆钉：沿每块面板四边
    for (let i = 0; i < PANEL_TILE.cols; i++) {
      for (let j = 0; j < PANEL_TILE.rows; j++) {
        const x0 = i * pw + 10;
        const y0 = j * ph + 10;
        const x1 = (i + 1) * pw - 10;
        const y1 = (j + 1) * ph - 10;
        const dots: [number, number][] = [];
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          dots.push([x0 + (x1 - x0) * t, y0], [x0 + (x1 - x0) * t, y1]);
        }
        for (let k = 1; k < 6; k++) {
          const t = k / 6;
          dots.push([x0, y0 + (y1 - y0) * t], [x1, y0 + (y1 - y0) * t]);
        }
        for (const [x, y] of dots) {
          g.fillStyle = 'rgb(150,150,150)';
          g.beginPath();
          g.arc(x, y, 2.6, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = 'rgb(250,250,250)';
          g.beginPath();
          g.arc(x - 0.8, y - 0.8, 1.1, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    return toTexture(c, true);
  });
}

/**
 * 地板格栅（FEAT-004 C1）：一张 = 1 m × 1 m，4 块格栅板（2 × 2），每块 6 道长条孔 + 板缝 + 角部螺栓。
 * 灰度，作 map 与材质底色相乘；RepeatWrapping，uv 以米为单位直接平铺。
 */
export function gratingTexture(): THREE.CanvasTexture {
  return cached('grating', () => {
    const S = 256;
    const [c, g] = canvas(S, S);
    g.fillStyle = 'rgb(200,200,200)';
    g.fillRect(0, 0, S, S);
    const half = S / 2;
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const x0 = i * half;
        const y0 = j * half;
        // 长条孔：相邻两块方向错开（横 / 竖），呈复古工业格栅
        const vertical = (i + j) % 2 === 0;
        g.fillStyle = 'rgb(38,38,40)';
        for (let k = 0; k < 6; k++) {
          const t = 14 + k * 17.5;
          if (vertical) g.fillRect(x0 + t, y0 + 12, 9, half - 24);
          else g.fillRect(x0 + 12, y0 + t, half - 24, 9);
        }
        // 角部螺栓
        g.fillStyle = 'rgb(240,240,240)';
        for (const [bx, by] of [
          [6, 6],
          [half - 6, 6],
          [6, half - 6],
          [half - 6, half - 6],
        ]) {
          g.beginPath();
          g.arc(x0 + bx, y0 + by, 2.4, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    // 板缝（边缘各画半宽，平铺后拼成完整缝）
    g.fillStyle = 'rgb(70,70,72)';
    for (let k = 0; k <= 2; k++) {
      g.fillRect(k * half - 2, 0, 4, S);
      g.fillRect(0, k * half - 2, S, 4);
    }
    return toTexture(c, true);
  });
}

/** 黄黑 45° 警示条：一张贴图含 4 道黄 + 4 道黑，u / v 方向都可平铺 */
export function hazardTexture(): THREE.CanvasTexture {
  return cached('hazard', () => {
    const S = 128;
    const [c, g] = canvas(S, S);
    g.fillStyle = '#16161a';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#E8B10E';
    const w = S / 8;
    for (let k = -8; k < 16; k += 2) {
      g.beginPath();
      g.moveTo(k * w, 0);
      g.lineTo((k + 1) * w, 0);
      g.lineTo((k + 1) * w - S, S);
      g.lineTo(k * w - S, S);
      g.closePath();
      g.fill();
    }
    return toTexture(c, true);
  });
}

export interface UvRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** 文字宽高比（宽 / 高），用于按高度确定贴片宽度 */
  aspect: number;
}

export interface TextAtlas {
  texture: THREE.CanvasTexture;
  rects: Record<string, UvRect>;
}

const MONO = "'Consolas','DejaVu Sans Mono','Noto Sans SC','Microsoft YaHei',monospace";
const CJK = "'Noto Sans SC','Microsoft YaHei',sans-serif";

/**
 * 文字图集：两列（每列宽 512 px）、每个 label 一个单元（高 64 px），等宽粗体白字、透明底。
 * 返回的 uv 矩形（v 向上，three 约定）紧包文字宽度。P3 起 label 约 80 个，两列让贴图高度保持 4096。
 */
export function textAtlas(labels: string[]): TextAtlas {
  return cached(`atlas|${labels.join('\u0001')}`, () => {
    const CELL_H = 64;
    const COL_W = 512;
    const COLS = 2;
    const W = COL_W * COLS;
    const rows = Math.ceil(Math.max(1, labels.length) / COLS);
    const H = THREE.MathUtils.ceilPowerOfTwo(rows * CELL_H);
    const [c, g] = canvas(W, H);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#ffffff';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = `bold 48px ${MONO}`;
    const rects: Record<string, UvRect> = {};
    labels.forEach((label, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const cy = row * CELL_H + CELL_H / 2;
      const tw = Math.min(COL_W - 8, g.measureText(label).width + 16);
      g.fillText(label, col * COL_W + COL_W / 2, cy + 2, COL_W - 8);
      const x0 = col * COL_W + (COL_W - tw) / 2;
      rects[label] = { u0: x0 / W, u1: (x0 + tw) / W, v0: 1 - ((row + 1) * CELL_H) / H, v1: 1 - (row * CELL_H) / H, aspect: tw / CELL_H };
    });
    return { texture: toTexture(c, false), rects };
  });
}

/**
 * 火种库纪念墙：210 个名字（确定性生成：姓 + 名）按 cols 列细行排布，琥珀暖白字、深底。
 * 一张贴图（2048 × 1024），作 map + emissiveMap。
 */
export function memorialTexture(names: string[], cols: number): THREE.CanvasTexture {
  return cached(`memorial|${cols}|${names.length}`, () => {
    const W = 2048;
    const H = 1024;
    const [c, g] = canvas(W, H);
    g.fillStyle = '#0d0907';
    g.fillRect(0, 0, W, H);
    const rows = Math.ceil(names.length / cols);
    const top = 70;
    const cw = W / cols;
    const rh = (H - top - 30) / rows;
    g.fillStyle = '#ffd9a0';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 44px ${CJK}`;
    g.fillText('薪火不熄 · 二百一十人', W / 2, top / 2 + 4);
    g.font = `${Math.floor(rh * 0.62)}px ${CJK}`;
    names.forEach((n, i) => {
      const col = Math.floor(i / rows);
      const row = i % rows;
      g.fillStyle = i % 7 === 3 ? '#e8c38a' : '#f3dcc0';
      g.fillText(n, col * cw + cw / 2, top + row * rh + rh / 2);
    });
    // 细分隔线
    g.fillStyle = 'rgba(200,150,90,0.35)';
    for (let k = 1; k < cols; k++) g.fillRect(k * cw - 1, top, 2, H - top - 30);
    return toTexture(c, false);
  });
}

export interface TextOpts {
  /** 字号 px（默认 64） */
  size?: number;
  color?: string;
  /** 底色；缺省透明 */
  background?: string;
  weight?: 'normal' | 'bold';
  /** 字距 / 留白 px */
  padding?: number;
}

/** 单条文字贴图（中文 / 混排）；返回贴图与宽高比 */
export function textTexture(text: string, opts: TextOpts = {}): { texture: THREE.CanvasTexture; aspect: number } {
  const { size = 64, color = '#ffffff', background, weight = 'bold', padding = 16 } = opts;
  return cached(`text|${text}|${size}|${color}|${background ?? ''}|${weight}|${padding}`, () => {
    const font = `${weight} ${size}px ${CJK}`;
    const [, probe] = canvas(4, 4);
    probe.font = font;
    const w = Math.ceil(probe.measureText(text).width + padding * 2);
    const h = Math.ceil(size * 1.3 + padding);
    const [c, g] = canvas(w, h);
    if (background) {
      g.fillStyle = background;
      g.fillRect(0, 0, w, h);
    }
    g.font = font;
    g.fillStyle = color;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillText(text, w / 2, h / 2 + 2);
    return { texture: toTexture(c, false), aspect: w / h };
  });
}
