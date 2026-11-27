/* ============================================================
   GLB 下载压缩：EXT_meshopt_compression + 法线 / UV / 颜色量化。

   为什么不量化 position：gltf-transform 量化 position 时要把反量化的
   缩放 / 平移写进引用该 mesh 的节点矩阵；节点有子节点或带动画时，还会把
   mesh 挪到一个新建的无名子节点上。舱内代码按节点名找 mesh、按 mesh 名改色、
   直接写门扇 / 轿厢的 position，这两种改动都会让它们悄悄失效。
   position 保持 Float32 时节点树与矩阵原样不动，代价是压缩率低一些。

   不碰 crew.glb：蒙皮 + 骨架元数据由 crewRig.test.ts 卡着，且只有 1.6 MB。

   安全检查：写出前把压缩结果重新解码，逐节点比对名字 / 层级 / 局部矩阵 /
   动画通道，逐 primitive 比对顶点数、索引与 position（应逐位一致），
   以及法线 / UV 的最大误差；任何一项不过就不覆盖原文件。

   用法：
     node scripts/compress-glb.mjs              # 压缩 public/models 下全部（已压过的跳过）
     node scripts/compress-glb.mjs --dry-run    # 只报告体积，不写文件
     node scripts/compress-glb.mjs bridge.glb   # 只处理指定文件
     GLB_DEBUG=1 …                              # 逐三角形打印超差的 mesh
   原文件在 Git LFS 历史里，回滚用 git checkout。
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { PropertyType } from '@gltf-transform/core';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIR = path.join(ROOT, 'public', 'models');
const SKIP = new Set(['crew.glb']);
const MESHOPT = 'EXT_meshopt_compression';

/** 法线 / UV 允许的最大绝对误差（法线 int8 ≈ 1/127，UV 12 bit 相对包围盒） */
const TOL = { NORMAL: 0.02, TEXCOORD: 1e-3, COLOR: 0.01, TANGENT: 0.02 };

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const only = args.filter((a) => !a.startsWith('--'));

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const mb = (n) => (n / 1e6).toFixed(2).padStart(6) + ' MB';
const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;

async function compress(doc) {
  await doc.transform(
    // 只去重访问器与贴图；材质不去重（代码按材质 uuid / 名字区分实例）
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(NORMAL|TANGENT|TEXCOORD_\d+|COLOR_\d+)$/, quantizeNormal: 10, quantizeTexcoord: 12 }),
  );
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  return io.writeBinary(doc);
}

/* ---------------- 比对 ---------------- */

function nodeSig(doc) {
  const root = doc.getRoot();
  const anim = new Map();
  for (const a of root.listAnimations()) {
    for (const c of a.listChannels()) {
      const key = c.getTargetNode()?.getName() ?? '';
      anim.set(key, [...(anim.get(key) ?? []), `${a.getName()}:${c.getTargetPath()}`].sort());
    }
  }
  return root.listNodes().map((n) => ({
    name: n.getName(),
    parent: n.getParentNode()?.getName() ?? null,
    children: n.listChildren().length,
    matrix: n.getMatrix().map((v) => +v.toFixed(6)).join(','),
    mesh: n.getMesh()?.getName() ?? null,
    prims: n.getMesh()?.listPrimitives().length ?? 0,
    anim: (anim.get(n.getName()) ?? []).join('|'),
  }));
}

function readAttr(acc) {
  const n = acc.getCount();
  const size = acc.getElementSize();
  const out = new Float64Array(n * size);
  const el = new Array(size);
  for (let i = 0; i < n; i++) {
    acc.getElement(i, el); // 归一化整型会被解码回 [-1,1] / [0,1]
    for (let k = 0; k < size; k++) out[i * size + k] = el[k];
  }
  return out;
}

/** 展开成「每个角的顶点号」 */
function corners(prim) {
  const idx = prim.getIndices();
  const count = idx ? idx.getCount() : prim.getAttribute('POSITION').getCount();
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i++) out[i] = idx ? idx.getScalar(i) : i;
  return out;
}

/**
 * reorder 会同时重排顶点与三角形，所以按三角形比：三个角的 position（应逐位一致）
 * 拼成 key，绕组方向不变、只把最小的角转到最前。返回 key → 该三角形的角顶点号列表。
 */
function triangles(prim, pos) {
  const c = corners(prim);
  const key = (v) => `${pos[v * 3]},${pos[v * 3 + 1]},${pos[v * 3 + 2]}`;
  const map = new Map();
  for (let t = 0; t + 2 < c.length; t += 3) {
    const v = [c[t], c[t + 1], c[t + 2]];
    const ks = v.map(key);
    // 取三种旋转里拼起来最小的（退化三角形有重复角，只比单个角会有歧义）
    let k = null;
    let tri = null;
    for (let r = 0; r < 3; r++) {
      const kr = [ks[r], ks[(r + 1) % 3], ks[(r + 2) % 3]].join('|');
      if (k === null || kr < k) {
        k = kr;
        tri = [v[r], v[(r + 1) % 3], v[(r + 2) % 3]];
      }
    }
    const list = map.get(k);
    if (list) list.push(tri);
    else map.set(k, [tri]);
  }
  return map;
}

function compare(a, b) {
  const errs = [];
  const sa = nodeSig(a);
  const sb = nodeSig(b);
  if (sa.length !== sb.length) errs.push(`节点数 ${sa.length} → ${sb.length}`);
  sa.forEach((x, i) => {
    const y = sb[i];
    if (!y) return;
    for (const k of Object.keys(x)) if (x[k] !== y[k]) errs.push(`节点 ${x.name}.${k}: ${x[k]} → ${y[k]}`);
  });

  const ma = a.getRoot().listMeshes();
  const mbs = b.getRoot().listMeshes();
  const maxErr = {};
  ma.forEach((mesh, mi) => {
    mesh.listPrimitives().forEach((pa, pi) => {
      const pb = mbs[mi]?.listPrimitives()[pi];
      if (!pb) return void errs.push(`mesh ${mesh.getName()} 缺 primitive ${pi}`);
      if (pa.getMaterial()?.getName() !== pb.getMaterial()?.getName()) errs.push(`mesh ${mesh.getName()} 材质变了`);
      const name = mesh.getName();
      if (pa.getMode() !== pb.getMode()) errs.push(`mesh ${name} 图元模式变了`);
      if (corners(pa).length !== corners(pb).length) return void errs.push(`mesh ${name} 索引数变了`);
      const sems = pa.listSemantics();
      if (sems.some((s) => !pb.getAttribute(s))) return void errs.push(`mesh ${name} 缺属性`);
      const A = Object.fromEntries(sems.map((s) => [s, readAttr(pa.getAttribute(s))]));
      const B = Object.fromEntries(sems.map((s) => [s, readAttr(pb.getAttribute(s))]));
      const ta = triangles(pa, A.POSITION);
      const tb = triangles(pb, B.POSITION);
      for (const [k, listA] of ta) {
        const listB = tb.get(k);
        if (!listB || listB.length !== listA.length) {
          errs.push(`mesh ${name} 三角形 position 不一致`);
          return;
        }
        // 每个属性的逐分量最大误差
        const diff = (triA, triB) => {
          const out = {};
          for (const s of sems) {
            if (s === 'POSITION') continue;
            const size = pa.getAttribute(s).getElementSize();
            const base = s.replace(/_\d+$/, '');
            let m = out[base] ?? 0;
            for (let j = 0; j < 3; j++) {
              for (let d = 0; d < size; d++) m = Math.max(m, Math.abs(A[s][triA[j] * size + d] - B[s][triB[j] * size + d]));
            }
            out[base] = m;
          }
          return out;
        };
        const worst = (o) => Math.max(0, ...Object.values(o));
        // 退化三角形（有两个角重合）的旋转有歧义：三种旋转都试，取最小
        const pk = (v) => `${B.POSITION[v * 3]},${B.POSITION[v * 3 + 1]},${B.POSITION[v * 3 + 2]}`;
        const pair = (triA, triB) => {
          let best = null;
          for (let r = 0; r < 3; r++) {
            const rot = [triB[r], triB[(r + 1) % 3], triB[(r + 2) % 3]];
            if (rot.some((v, j) => pk(v) !== pk(triB[j]))) continue;
            const d = diff(triA, rot);
            if (!best || worst(d) < worst(best)) best = d;
          }
          return best;
        };
        // 位置完全重合的三角形（双面件 / 叠面）reorder 后顺序不定：
        // 少量时穷举配对取最优，多了退回贪心
        let chosen = null;
        if (listA.length <= 7) {
          const cost = listA.map((a) => listB.map((b) => pair(a, b)));
          const used = new Array(listB.length).fill(false);
          const pick = [];
          let bestWorst = Infinity;
          const search = (i, acc) => {
            if (acc >= bestWorst) return;
            if (i === listA.length) {
              bestWorst = acc;
              chosen = pick.map((j, ia) => cost[ia][j]);
              return;
            }
            for (let j = 0; j < listB.length; j++) {
              if (used[j]) continue;
              used[j] = true;
              pick.push(j);
              search(i + 1, Math.max(acc, worst(cost[i][j])));
              pick.pop();
              used[j] = false;
            }
          };
          search(0, 0);
        } else {
          const pool = [...listB];
          chosen = listA.map((triA) => {
            let best = 0;
            let bestDiff = pair(triA, pool[0]);
            for (let i = 1; i < pool.length && worst(bestDiff) > 0; i++) {
              const d = pair(triA, pool[i]);
              if (worst(d) < worst(bestDiff)) {
                best = i;
                bestDiff = d;
              }
            }
            pool.splice(best, 1);
            return bestDiff;
          });
        }
        for (const d of chosen) {
          if (process.env.GLB_DEBUG && worst(d) > 0.02) console.log('  ', name, listA.length, JSON.stringify(d));
          for (const [base, e] of Object.entries(d)) if (e > (maxErr[base] ?? 0)) maxErr[base] = e;
        }
      }
    });
  });
  for (const [sem, tol] of Object.entries(TOL)) {
    if ((maxErr[sem] ?? 0) > tol) errs.push(`${sem} 误差 ${maxErr[sem].toFixed(4)} > ${tol}`);
  }
  return { errs, maxErr };
}

/* ---------------- 主流程 ---------------- */

const files = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.glb') && !SKIP.has(f))
  .filter((f) => only.length === 0 || only.includes(f));

let before = 0;
let after = 0;
let beforeGz = 0;
let afterGz = 0;
let failed = 0;

for (const f of files) {
  const file = path.join(DIR, f);
  const src = fs.readFileSync(file);
  const original = await io.readBinary(new Uint8Array(src));
  if (original.getRoot().listExtensionsUsed().some((e) => e.extensionName === MESHOPT)) {
    console.log(`${f.padEnd(22)} 已压缩，跳过`);
    continue;
  }
  const out = await compress(await io.readBinary(new Uint8Array(src)));
  const { errs, maxErr } = compare(original, await io.readBinary(out));

  const errText = Object.entries(maxErr)
    .filter(([k]) => k !== 'POSITION')
    .map(([k, v]) => `${k} ${v.toFixed(4)}`)
    .join(' ');
  console.log(
    `${f.padEnd(22)} ${mb(src.length)} → ${mb(out.length)}   gzip ${mb(gz(src))} → ${mb(gz(out))}   ${errText}`,
  );
  if (errs.length) {
    failed++;
    console.log('  ✗ 比对不过，不写入：\n    ' + errs.slice(0, 10).join('\n    '));
    continue;
  }
  before += src.length;
  after += out.length;
  beforeGz += gz(src);
  afterGz += gz(out);
  if (!dryRun) fs.writeFileSync(file, out);
}

console.log(`\n合计 ${mb(before)} → ${mb(after)}   gzip ${mb(beforeGz)} → ${mb(afterGz)}${dryRun ? '（dry-run，未写入）' : ''}`);
if (failed) {
  console.log(`${failed} 个文件比对不过，未写入`);
  process.exitCode = 1;
}
