/* ============================================================
   glb 后处理（纯函数，不依赖 document / WebGL，可在 node 中单测）
   - classify(顶层节点名) → shell / belly / none / gear / anchor（前缀表来自 GLB.groups）
   - 烘焙版把静态件合成了 XB_hull / XB_details / XB_engines：按 GLB.islandRules 对「位置焊接后的连通块」再分组
   - 静态 mesh 按「材质 × 组」合并（世界矩阵烘进几何，只保留 position / normal / uv，缺 uv 补 0），原 mesh 设 visible=false
   - shell / belly 克隆材质：clippingPlanes 引用 CLIP_PLANES 共享数组、clipIntersection、DoubleSide，
     onBeforeCompile 把背面（被切开后看到的内壁）乘 FX.cutaway.innerShade
   - 起落架：GEAR_* 保留动画层级（材质换成 shell 裁切克隆）；GEAR_DOOR_* 在 gear_deploy 第 0 帧姿态的静态副本合成 1 个代理件
   - 自发光（E_* / EMIT_*）：toneMapped=false（Bloom 拾取），去掉底色 / 金属 / 镜面（只剩自发光，避免尾锥「银锥」），
     强度 = FX.glb.emissive[name] ?? glb 原值，× 增益（见 emissiveIntensity）
   - 航行灯（EMI_navlights）材质单独克隆，闪烁不影响共用同一材质的其它灯
   - stbd 组（右舷 03 / 04 引擎舱件：GLB.groups.stbd 前缀 + islandRules 拆出的引擎舱 / 挂架块 + 右舷航行灯）：
     不裁切，克隆材质 onBeforeCompile 按共享 STBD_FADE 抖动丢弃（剖面模式淡出，见 cutaway.ts）
   - 锚点：ANCHOR_* 世界坐标，缺失用 GLB.anchors 回退值并 warn
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../fx.config';
import { GLB, type ClipGroup, type IslandRule } from '../../ship.config';
import { CLIP_PLANES, stbdFadeHook, type CutGroup } from './cutaway';
import { fxOverrides } from './fxOverrides';

export type NodeClass = ClipGroup | 'gear' | 'anchor';
export type AnchorKey = keyof typeof GLB.anchors;

/** obj 所在的顶层节点名（root 的直接子节点；未给 root 时停在场景根之下一层） */
export function topNodeName(obj: THREE.Object3D, root?: THREE.Object3D): string {
  let o = obj;
  while (o.parent && o.parent !== root && (root !== undefined || o.parent.parent !== null)) o = o.parent;
  return o.name;
}

export function classify(name: string): NodeClass {
  if (name.startsWith('GEAR_')) return 'gear';
  if (GLB.groups.stbd.some((p) => name.startsWith(p))) return 'stbd';
  if (name.startsWith('ANCHOR_')) return 'anchor';
  if (GLB.groups.shell.some((p) => name.startsWith(p))) return 'shell';
  if (GLB.groups.belly.some((p) => name.startsWith(p))) return 'belly';
  return 'none';
}

/** 规范名（v4，如 E_Beacon）→ glb 内材质名 */
export function glbMaterialName(name: string): string {
  return GLB.materialAlias[name] ?? name;
}

export function isEmissiveName(name: string): boolean {
  return GLB.emissivePrefixes.some((p) => name.startsWith(p));
}

/** 由组件逐帧驱动的自发光（不参与统一刷新）：信标呼吸、航行灯闪烁、03 号余烬随电火花闪 */
const DYNAMIC = ['E_Beacon', 'E_NavRed', 'E_NavGreen', 'E_Ember'];

export interface EmissiveEntry {
  /** glb 材质名 */
  name: string;
  material: THREE.MeshStandardMaterial;
  /** glb 原始强度（emissiveStrength） */
  original: number;
  dynamic: boolean;
}

/** 基准强度：进气环 = fxOverrides.intake；其余 FX.glb.emissive[name] ?? glb 原值 */
export function emissiveBase(name: string, original: number): number {
  if (name === glbMaterialName('E_Intake')) return fxOverrides.intake;
  return FX.glb.emissive[name] ?? original;
}

export function emissiveIntensity(e: Pick<EmissiveEntry, 'name' | 'original'>): number {
  return emissiveBase(e.name, e.original) * FX.glb.emissiveGain * fxOverrides.emissiveGain;
}

/** 剖面内壁压暗（所有裁切材质共享） */
export const INNER_SHADE = { value: FX.cutaway.innerShade };

function innerShadeHook(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.uInnerShade = INNER_SHADE;
  shader.fragmentShader = 'uniform float uInnerShade;\n' + shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    'if (!gl_FrontFacing) outgoingLight *= uInnerShade;\n#include <opaque_fragment>',
  );
}

export interface ProcessOpts {
  /** gltf.animations（用于取起落架第 0 帧姿态） */
  clips?: THREE.AnimationClip[];
  planes?: Record<CutGroup, THREE.Plane[]>;
  warn?: (msg: string) => void;
}

export interface GlbProcessed {
  /** 合并后的 mesh（单位矩阵，世界坐标），含起落架舱门代理件 */
  merged: THREE.Mesh[];
  gearProxy: THREE.Mesh | null;
  /** 起落架动画原件（收起静止时隐藏） */
  gearMeshes: THREE.Mesh[];
  /** 全部裁切克隆材质 */
  clipMaterials: THREE.Material[];
  /** glb 材质名 → 参与渲染的全部实例（源材质或克隆） */
  materialRegistry: Map<string, THREE.Material[]>;
  emissive: EmissiveEntry[];
  navLightMaterials: { port: THREE.MeshStandardMaterial | null; stbd: THREE.MeshStandardMaterial | null };
  anchors: Record<AnchorKey, THREE.Vector3>;
  missingAnchors: AnchorKey[];
  /** 剖面描边的切线来源：各裁切组的不透明、非自发光合并几何 */
  sliceSource: Record<CutGroup, THREE.BufferGeometry[]>;
  /** 右舷 03 / 04 引擎舱件（stbd 组，含右舷航行灯）：剖面模式淡出，完全隐藏时 visible = false 省 draw call */
  stbdMeshes: THREE.Mesh[];
}

/* ---------------- 几何工具 ---------------- */

type AnyAttr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

function copyAttr(a: AnyAttr | undefined, count: number, size: number): Float32Array {
  const out = new Float32Array(count * size);
  if (!a) return out;
  if (a instanceof THREE.BufferAttribute && a.array instanceof Float32Array && !a.normalized && a.itemSize === size) {
    out.set(a.array.subarray(0, count * size));
    return out;
  }
  const n = Math.min(size, a.itemSize);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < n; k++) out[i * size + k] = a.getComponent(i, k);
  }
  return out;
}

/** 世界空间、带索引、只含 position / normal / uv 的副本 */
function worldGeometry(src: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const pos = src.getAttribute('position');
  const count = pos.count;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(copyAttr(pos, count, 3), 3));
  const normal = src.getAttribute('normal');
  if (normal) g.setAttribute('normal', new THREE.BufferAttribute(copyAttr(normal, count, 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(copyAttr(src.getAttribute('uv'), count, 2), 2));
  const idx = new Uint32Array(src.index ? src.index.count : count);
  if (src.index) for (let i = 0; i < idx.length; i++) idx[i] = src.index.getX(i);
  else for (let i = 0; i < idx.length; i++) idx[i] = i;
  if (matrix.determinant() < 0) {
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const tmp = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = tmp;
    }
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.applyMatrix4(matrix);
  if (!normal) g.computeVertexNormals();
  return g;
}

/** 取三角形子集并压缩顶点 */
function subsetGeometry(g: THREE.BufferGeometry, tris: number[]): THREE.BufferGeometry {
  const idx = g.index!.array;
  const vc = g.getAttribute('position').count;
  const remap = new Int32Array(vc).fill(-1);
  const order: number[] = [];
  const out = new Uint32Array(tris.length * 3);
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      if (remap[v] < 0) {
        remap[v] = order.length;
        order.push(v);
      }
      out[i * 3 + k] = remap[v];
    }
  });
  const s = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const n = a.itemSize;
    const src = a.array as Float32Array;
    const arr = new Float32Array(order.length * n);
    order.forEach((v, i) => {
      for (let k = 0; k < n; k++) arr[i * n + k] = src[v * n + k];
    });
    s.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  s.setIndex(new THREE.BufferAttribute(out, 1));
  return s;
}

/** 位置焊接（1e-4 m）后的连通块：返回每个三角形的块号与每块包围盒 */
export function triangleIslands(g: THREE.BufferGeometry): { island: Int32Array; boxes: THREE.Box3[] } {
  const pos = g.getAttribute('position').array as Float32Array;
  const idx = g.index!.array;
  const vc = pos.length / 3;
  const parent = new Int32Array(vc);
  for (let i = 0; i < vc; i++) parent[i] = i;
  const find = (x: number) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  const weld = new Map<string, number>();
  for (let i = 0; i < vc; i++) {
    const k = `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
    const j = weld.get(k);
    if (j === undefined) weld.set(k, i);
    else union(i, j);
  }
  const tc = idx.length / 3;
  for (let t = 0; t < tc; t++) {
    union(idx[t * 3], idx[t * 3 + 1]);
    union(idx[t * 3], idx[t * 3 + 2]);
  }
  const ids = new Map<number, number>();
  const island = new Int32Array(tc);
  const boxes: THREE.Box3[] = [];
  const v = new THREE.Vector3();
  for (let t = 0; t < tc; t++) {
    const r = find(idx[t * 3]);
    let id = ids.get(r);
    if (id === undefined) {
      id = boxes.length;
      ids.set(r, id);
      boxes.push(new THREE.Box3());
    }
    island[t] = id;
    for (let k = 0; k < 3; k++) {
      const vi = idx[t * 3 + k];
      boxes[id].expandByPoint(v.set(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]));
    }
  }
  return { island, boxes };
}

export function matchIslandRule(b: THREE.Box3, rules: IslandRule[]): ClipGroup | null {
  for (const r of rules) {
    if (r.absZGt !== undefined && !(Math.max(-b.min.z, b.max.z) > r.absZGt)) continue;
    if (r.minZGt !== undefined && !(b.min.z > r.minZGt)) continue;
    if (r.maxYLt !== undefined && !(b.max.y < r.maxYLt)) continue;
    if (r.x && !(b.min.x >= r.x[0] && b.max.x <= r.x[1])) continue;
    return r.group;
  }
  return null;
}

/* ---------------- 材质 ---------------- */

function isStd(m: THREE.Material): m is THREE.MeshStandardMaterial {
  return (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
}

/** 源材质就地整理（每个材质一次）：自发光只留自发光、AO 减半 */
function prepareSource(m: THREE.Material, done: Set<THREE.Material>) {
  if (done.has(m)) return;
  done.add(m);
  if (!isStd(m)) return;
  if (m.aoMap) m.aoMapIntensity = Math.min(m.aoMapIntensity, FX.glb.aoIntensity);
  if (isEmissiveName(m.name)) {
    m.userData.emissiveOriginal = m.emissiveIntensity;
    m.toneMapped = false;
    m.color.set(0x000000);
    m.metalness = 0;
    m.roughness = 1;
    m.envMapIntensity = 0;
    const p = m as THREE.MeshPhysicalMaterial;
    if (p.isMeshPhysicalMaterial) {
      p.clearcoat = 0;
      p.specularIntensity = 0;
    }
  }
}

function clipClone(src: THREE.Material, group: CutGroup, planes: Record<CutGroup, THREE.Plane[]>): THREE.Material {
  const m = src.clone();
  m.clippingPlanes = planes[group];
  m.clipIntersection = true;
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = innerShadeHook;
  m.customProgramCacheKey = () => 'ship3d-inner-shade';
  m.userData = { ...src.userData, clipGroup: group, source: src.name };
  return m;
}

/** 右舷引擎舱件的克隆：不裁切，片元按 STBD_FADE 抖动丢弃（剖面模式淡出） */
function stbdClone(src: THREE.Material): THREE.Material {
  const m = src.clone();
  m.onBeforeCompile = stbdFadeHook;
  m.customProgramCacheKey = () => 'ship3d-stbd-fade';
  m.userData = { ...src.userData, clipGroup: 'stbd', source: src.name };
  return m;
}

/* ---------------- 主流程 ---------------- */

interface StaticItem {
  mesh: THREE.Mesh;
  top: string;
  group: ClipGroup;
  nav: boolean;
}

const defaultWarn = (msg: string) => {
  if (import.meta.env?.DEV) console.warn(msg);
};

export function processGlb(root: THREE.Object3D, opts: ProcessOpts = {}): GlbProcessed {
  const planes = opts.planes ?? CLIP_PLANES;
  const warn = opts.warn ?? defaultWarn;
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const rel = (o: THREE.Object3D) => new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);

  const statics: StaticItem[] = [];
  const gearMeshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.getAttribute('position')) return;
    if (Array.isArray(mesh.material)) {
      warn(`[ship3d] glb mesh ${mesh.name} 使用多材质，未处理`);
      return;
    }
    const top = topNodeName(mesh, root);
    const cls = classify(top);
    if (cls === 'gear') gearMeshes.push(mesh);
    else statics.push({ mesh, top, group: cls === 'anchor' ? 'none' : cls, nav: top.startsWith('EMI_navlights') });
  });

  const prepared = new Set<THREE.Material>();
  const clones = new Map<string, THREE.Material>();
  const clipMaterials: THREE.Material[] = [];
  const navLightMaterials: GlbProcessed['navLightMaterials'] = { port: null, stbd: null };

  const renderMaterial = (src: THREE.Material, group: ClipGroup): THREE.Material => {
    prepareSource(src, prepared);
    if (group === 'none') return src;
    const key = `${group}|${src.uuid}`;
    let m = clones.get(key);
    if (!m) {
      if (group === 'stbd') m = stbdClone(src);
      else {
        m = clipClone(src, group, planes);
        clipMaterials.push(m);
      }
      clones.set(key, m);
    }
    return m;
  };

  // 按 (组, 材质, 航行灯侧) 分桶
  interface Bucket {
    group: ClipGroup;
    material: THREE.Material;
    geos: THREE.BufferGeometry[];
  }
  const buckets = new Map<string, Bucket>();
  const put = (key: string, group: ClipGroup, material: THREE.Material, geo: THREE.BufferGeometry) => {
    let b = buckets.get(key);
    if (!b) {
      b = { group, material, geos: [] };
      buckets.set(key, b);
    }
    b.geos.push(geo);
  };

  for (const it of statics) {
    const src = it.mesh.material as THREE.Material;
    const geo = worldGeometry(it.mesh.geometry, rel(it.mesh));
    it.mesh.visible = false;
    if (it.nav) {
      // 航行灯：每侧单独克隆（按几何中心 z 判左右舷）
      prepareSource(src, prepared);
      geo.computeBoundingBox();
      const side = geo.boundingBox!.getCenter(new THREE.Vector3()).z < 0 ? 'port' : 'stbd';
      const key = `nav|${side}|${src.uuid}`;
      let m = clones.get(key) as THREE.MeshStandardMaterial | undefined;
      if (!m) {
        m = src.clone() as THREE.MeshStandardMaterial;
        m.name = src.name;
        m.userData = { ...src.userData, navSide: side };
        // 右舷航行灯装在 04 号引擎舱外端，随引擎舱一起淡出
        if (side === 'stbd') {
          m.onBeforeCompile = stbdFadeHook;
          m.customProgramCacheKey = () => 'ship3d-stbd-fade';
        }
        clones.set(key, m);
        navLightMaterials[side] = m;
      }
      put(key, side === 'stbd' ? 'stbd' : 'none', m, geo);
      continue;
    }
    const rules = GLB.islandRules[it.top];
    if (!rules) {
      put(`${it.group}|${src.uuid}`, it.group, renderMaterial(src, it.group), geo);
      continue;
    }
    const { island, boxes } = triangleIslands(geo);
    const groupOf = boxes.map((b) => matchIslandRule(b, rules) ?? it.group);
    const tris = new Map<ClipGroup, number[]>();
    island.forEach((id, t) => {
      const g = groupOf[id];
      const list = tris.get(g) ?? [];
      list.push(t);
      tris.set(g, list);
    });
    for (const [g, list] of tris) put(`${g}|${src.uuid}`, g, renderMaterial(src, g), tris.size === 1 ? geo : subsetGeometry(geo, list));
    if (tris.size > 1) geo.dispose();
  }

  const merged: THREE.Mesh[] = [];
  const sliceSource: Record<CutGroup, THREE.BufferGeometry[]> = { shell: [], belly: [] };
  for (const [key, b] of buckets) {
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (!geo) {
      warn(`[ship3d] glb 合批失败：${key}`);
      continue;
    }
    if (geo !== b.geos[0]) for (const g of b.geos) g.dispose();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.name = `glb:${b.group}:${b.material.name}`;
    mesh.userData = { clipGroup: b.group, source: b.material.userData.source ?? b.material.name };
    merged.push(mesh);
    if ((b.group === 'shell' || b.group === 'belly') && !b.material.transparent && !isEmissiveName(b.material.name)) sliceSource[b.group].push(geo);
  }
  const stbdMeshes = merged.filter((m) => m.userData.clipGroup === 'stbd');

  // 起落架：动画原件换裁切材质；舱门第 0 帧姿态的静态代理件
  for (const m of gearMeshes) m.material = renderMaterial(m.material as THREE.Material, 'shell');
  const gearProxy = buildGearProxy(root, gearMeshes, opts.clips, rel);
  if (gearProxy) merged.push(gearProxy);
  for (const m of gearMeshes) m.visible = false;

  // 材质注册表与自发光
  const materialRegistry = new Map<string, THREE.Material[]>();
  const register = (m: THREE.Material) => {
    const list = materialRegistry.get(m.name) ?? [];
    if (!list.includes(m)) list.push(m);
    materialRegistry.set(m.name, list);
  };
  for (const m of merged) register(m.material as THREE.Material);
  for (const m of gearMeshes) register(m.material as THREE.Material);
  const dynamic = new Set(DYNAMIC.map(glbMaterialName));
  const emissive: EmissiveEntry[] = [];
  for (const [name, list] of materialRegistry) {
    if (!isEmissiveName(name)) continue;
    for (const m of list) {
      if (!isStd(m)) continue;
      const e: EmissiveEntry = { name, material: m, original: m.userData.emissiveOriginal ?? m.emissiveIntensity, dynamic: dynamic.has(name) || !!m.userData.navSide };
      m.emissiveIntensity = emissiveIntensity(e);
      emissive.push(e);
    }
  }

  // 锚点
  const anchors = {} as Record<AnchorKey, THREE.Vector3>;
  const missingAnchors: AnchorKey[] = [];
  for (const key of Object.keys(GLB.anchors) as AnchorKey[]) {
    const o = root.getObjectByName(`ANCHOR_${key}`);
    if (o) anchors[key] = new THREE.Vector3().setFromMatrixPosition(rel(o));
    else {
      anchors[key] = new THREE.Vector3(...GLB.anchors[key]);
      missingAnchors.push(key);
      warn(`[ship3d] glb 缺少锚点 ANCHOR_${key}，使用回退坐标 ${GLB.anchors[key].join(', ')}`);
    }
  }

  return { merged, gearProxy, gearMeshes, clipMaterials, materialRegistry, emissive, navLightMaterials, anchors, missingAnchors, sliceSource, stbdMeshes };
}

/** GEAR_DOOR_* 在 gear_deploy 第 0 帧的姿态合成一个静态 mesh（无动画时用当前姿态） */
function buildGearProxy(
  root: THREE.Object3D,
  gearMeshes: THREE.Mesh[],
  clips: THREE.AnimationClip[] | undefined,
  rel: (o: THREE.Object3D) => THREE.Matrix4,
): THREE.Mesh | null {
  const doors = gearMeshes.filter((m) => topNodeName(m, root).startsWith('GEAR_DOOR_'));
  if (!doors.length) return null;
  const clip = clips?.find((c) => c.name === GLB.gearClip);
  const saved: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = [];
  if (clip) {
    for (const track of clip.tracks) {
      const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
      const o = nodeName ? root.getObjectByName(nodeName) : undefined;
      if (!o) continue;
      if (!saved.some((s) => s.o === o)) saved.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
      const v = track.createInterpolant().evaluate(0) as ArrayLike<number>;
      if (propertyName === 'quaternion') o.quaternion.set(v[0], v[1], v[2], v[3]);
      else if (propertyName === 'position') o.position.set(v[0], v[1], v[2]);
      else if (propertyName === 'scale') o.scale.set(v[0], v[1], v[2]);
    }
    root.updateMatrixWorld(true);
  }
  const geos = doors.map((m) => worldGeometry(m.geometry, rel(m)));
  for (const s of saved) {
    s.o.position.copy(s.p);
    s.o.quaternion.copy(s.q);
    s.o.scale.copy(s.s);
  }
  if (saved.length) root.updateMatrixWorld(true);
  const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
  if (!geo) return null;
  if (geo !== geos[0]) for (const g of geos) g.dispose();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, doors[0].material as THREE.Material);
  mesh.name = 'glb:shell:gear_door_proxy';
  mesh.userData = { clipGroup: 'shell', gearProxy: true, source: (doors[0].material as THREE.Material).userData.source };
  return mesh;
}
