/* ============================================================
   GLB 体检（只读）：文件大小、节点/网格/primitive 数、三角形、顶点、材质、贴图。
   用来回答两个问题：
     1. 首屏 44 MB 到底花在哪几个模型上；
     2. 该做「下载压缩」（meshopt / Draco）还是「减面 / 合材质」（Blender 侧）。

   用法：node scripts/analyze-glb.mjs [目录]
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const dir = process.argv[2] || path.join(ROOT, 'public', 'models');

function readGlb(file) {
  const buf = fs.readFileSync(file);
  let off = 12;
  let json = null;
  let binBytes = 0;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString('utf8'));
    if (type === 0x004e4942) binBytes = len;
    off += 8 + len;
  }
  return { json, binBytes, size: buf.length };
}

function stats(file) {
  const { json: g, binBytes, size } = readGlb(file);
  const accessors = g.accessors || [];
  const meshes = g.meshes || [];
  const materials = g.materials || [];
  const textures = g.textures || [];
  const images = g.images || [];
  const nodes = g.nodes || [];

  let tris = 0;
  let verts = 0;
  let prims = 0;
  for (const m of meshes) {
    for (const p of m.primitives || []) {
      prims++;
      const pos = p.attributes?.POSITION;
      if (pos !== undefined) verts += accessors[pos]?.count || 0;
      if (p.indices !== undefined) tris += (accessors[p.indices]?.count || 0) / 3;
      else if (pos !== undefined) tris += (accessors[pos]?.count || 0) / 3;
    }
  }
  // 节点引用网格的次数 ≈ 实际 draw 调用（同网格多实例会重复画）
  const meshRefs = nodes.filter((n) => n.mesh !== undefined).length;
  const usedMaterials = new Set(meshes.flatMap((m) => (m.primitives || []).map((p) => p.material).filter((x) => x !== undefined)));

  return {
    file: path.basename(file),
    mb: size / 1024 / 1024,
    binMb: binBytes / 1024 / 1024,
    nodes: nodes.length,
    meshRefs,
    meshes: meshes.length,
    prims,
    tris,
    verts,
    materials: usedMaterials.size,
    allMaterials: materials.length,
    textures: textures.length,
    images: images.length,
  };
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => path.join(dir, f));
if (!files.length) {
  console.error(`没有找到 .glb：${dir}`);
  process.exit(1);
}

const rows = files.map(stats).sort((a, b) => b.mb - a.mb);
const pad = (v, n) => String(v).padStart(n);
const fmt = (n) => n.toLocaleString('en-US');

console.log(
  ['file'.padEnd(22), pad('MB', 6), pad('BIN', 6), pad('nodes', 6), pad('draws', 6), pad('tris', 9), pad('verts', 9), pad('mat', 4), pad('tex', 4)].join(' '),
);
for (const r of rows) {
  console.log(
    [
      r.file.padEnd(22),
      pad(r.mb.toFixed(2), 6),
      pad(r.binMb.toFixed(2), 6),
      pad(r.nodes, 6),
      pad(r.meshRefs, 6),
      pad(fmt(Math.round(r.tris)), 9),
      pad(fmt(r.verts), 9),
      pad(r.materials, 4),
      pad(r.textures, 4),
    ].join(' '),
  );
}

const t = rows.reduce(
  (a, r) => ({
    mb: a.mb + r.mb,
    binMb: a.binMb + r.binMb,
    nodes: a.nodes + r.nodes,
    draws: a.draws + r.meshRefs,
    tris: a.tris + r.tris,
    verts: a.verts + r.verts,
    materials: a.materials + r.materials,
    textures: a.textures + r.textures,
  }),
  { mb: 0, binMb: 0, nodes: 0, draws: 0, tris: 0, verts: 0, materials: 0, textures: 0 },
);

console.log(
  ['合计'.padEnd(21), pad(t.mb.toFixed(1), 6), pad(t.binMb.toFixed(1), 6), pad(t.nodes, 6), pad(t.draws, 6), pad(fmt(Math.round(t.tris)), 9), pad(fmt(t.verts), 9), pad(t.materials, 4), pad(t.textures, 4)].join(' '),
);
console.log(`\n几何数据占文件 ${(t.binMb / t.mb * 100).toFixed(0)}%；顶点 ${(t.verts / (t.tris || 1)).toFixed(2)} 个/三角形（共享顶点越少，压缩收益越大）`);
