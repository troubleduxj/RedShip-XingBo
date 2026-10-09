import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildBatches } from '../scene/batch/buildBatches';

const BOX = new THREE.BoxGeometry(1, 1, 1);

function std(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.6, ...opts });
}

function box(root: THREE.Object3D, material: THREE.Material, x: number, opts: { y?: number; rotY?: number; scale?: number } = {}) {
  const m = new THREE.Mesh(BOX, material);
  m.position.set(x, opts.y ?? 0, 0);
  if (opts.rotY) m.rotation.y = opts.rotY;
  if (opts.scale) m.scale.setScalar(opts.scale);
  root.add(m);
  return m;
}

/** 合并 mesh 的颜色属性中出现的颜色集合（hex） */
function colorsOf(mesh: THREE.Mesh): Set<number> {
  const c = mesh.geometry.getAttribute('color');
  const out = new Set<number>();
  const tmp = new THREE.Color();
  for (let i = 0; i < c.count; i++) out.add(tmp.setRGB(c.getX(i), c.getY(i), c.getZ(i)).getHex());
  return out;
}

describe('buildBatches', () => {
  it('10 个两色、同 metal/rough 的盒子合成 1 个 mesh，顶点色正确', () => {
    const root = new THREE.Group();
    const red = std('#ff0000');
    const blue = std('#0000ff');
    const src = Array.from({ length: 10 }, (_, i) => box(root, i % 2 ? blue : red, i * 2));
    const { meshes, hidden } = buildBatches(root);
    expect(meshes).toHaveLength(1);
    expect(hidden).toHaveLength(10);
    expect(new Set(hidden)).toEqual(new Set(src));
    const m = meshes[0];
    const mat = m.material as THREE.MeshStandardMaterial;
    expect(mat.vertexColors).toBe(true);
    expect(mat.color.getHex()).toBe(0xffffff);
    expect(mat).not.toBe(red);
    // 盒子非索引 36 顶点
    expect(m.geometry.getAttribute('position').count).toBe(360);
    expect(Object.keys(m.geometry.attributes).sort()).toEqual(['color', 'normal', 'position', 'uv']);
    expect(colorsOf(m)).toEqual(new Set([0xff0000, 0x0000ff]));
    // 第 0 个盒子（红，x=0）与第 1 个盒子（蓝，x=2）的顶点颜色
    const c = m.geometry.getAttribute('color');
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const idx = Math.round(p.getX(i) / 2);
      const expected = idx % 2 ? blue.color : red.color;
      expect(c.getX(i)).toBeCloseTo(expected.r, 6);
      expect(c.getZ(i)).toBeCloseTo(expected.b, 6);
    }
  });

  it('layer 参数：合并 mesh 设到该层（只在该层可见），原 mesh 留在 layer 0（可拾取）', () => {
    const root = new THREE.Group();
    const m = std('#808080');
    const src = [box(root, m, 0), box(root, m, 2), box(root, m, 4)];
    const { meshes, hidden } = buildBatches(root, { layer: 2 });
    expect(meshes).toHaveLength(1);
    const cam = new THREE.Layers();
    cam.set(2);
    expect(meshes[0].layers.test(cam)).toBe(true);
    cam.set(0);
    expect(meshes[0].layers.test(cam)).toBe(false);
    for (const o of hidden) expect(o.layers.test(cam)).toBe(true);
    expect(new Set(hidden)).toEqual(new Set(src));
    // 缺省 layer 0
    const r2 = new THREE.Group();
    box(r2, m, 0);
    box(r2, m, 1);
    expect(buildBatches(r2).meshes[0].layers.mask).toBe(1);
    // 舱内用法：LAYERS.DETAIL 根合并结果不进全景（layers 0 + 1），进舱室镜头（0 + 2）
    const wide = new THREE.Layers();
    wide.set(0);
    wide.enable(1);
    const close = new THREE.Layers();
    close.set(0);
    close.enable(2);
    expect(meshes[0].layers.test(wide)).toBe(false);
    expect(meshes[0].layers.test(close)).toBe(true);
  });

  it('不同 emissive 分成 2 组', () => {
    const root = new THREE.Group();
    for (let i = 0; i < 3; i++) box(root, std('#222222', { emissive: '#ff0000', emissiveIntensity: 2 }), i);
    for (let i = 0; i < 3; i++) box(root, std('#222222', { emissive: '#00ff00', emissiveIntensity: 2 }), i + 5);
    const { meshes, hidden } = buildBatches(root);
    expect(meshes).toHaveLength(2);
    expect(hidden).toHaveLength(6);
    const emissives = meshes.map((m) => (m.material as THREE.MeshStandardMaterial).emissive.getHex()).sort();
    expect(emissives).toEqual([0x00ff00, 0xff0000].sort());
  });

  it('transparent、InstancedMesh、userData.noBatch 被排除且不隐藏', () => {
    const root = new THREE.Group();
    const a = box(root, std('#888888'), 0);
    const b = box(root, std('#888888'), 2);
    const glassMat = std('#888888', { transparent: true, opacity: 0.3 });
    const t1 = box(root, glassMat, 4);
    const t2 = box(root, glassMat, 6);
    const inst = new THREE.InstancedMesh(BOX, std('#888888'), 4);
    root.add(inst);
    const n1 = box(root, std('#888888'), 8);
    n1.userData.noBatch = true;
    // noBatch 组：整个子树跳过
    const g = new THREE.Group();
    g.userData.noBatch = true;
    root.add(g);
    const n2 = box(g, std('#888888'), 10);
    const { meshes, hidden } = buildBatches(root);
    expect(meshes).toHaveLength(1);
    expect(new Set(hidden)).toEqual(new Set([a, b]));
    for (const o of [t1, t2, inst, n1, n2]) expect(hidden).not.toContain(o);
    // 纯函数：不改原 mesh 可见性
    for (const o of [a, b, t1, t2, inst, n1, n2]) expect(o.visible).toBe(true);
  });

  it('合并几何的包围盒 = 原 mesh 相对 root 的包围盒并集（root 带变换）', () => {
    const root = new THREE.Group();
    root.position.set(3, -2, 5);
    root.rotation.set(0.3, 0.7, -0.2);
    root.scale.set(1.5, 0.5, 2);
    const parent = new THREE.Group();
    parent.position.set(0, 4, 0);
    parent.rotation.z = 0.4;
    root.add(parent);
    const m = std('#abcdef');
    box(root, m, 0, { rotY: 0.5 });
    box(parent, m, 3, { y: 1, scale: 2 });
    box(parent, m, -2, { rotY: 1.1, scale: 0.5 });
    const scene = new THREE.Scene();
    scene.add(root);
    scene.updateMatrixWorld(true);

    const expected = new THREE.Box3();
    const originals: THREE.Mesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) originals.push(o as THREE.Mesh);
    });
    for (const o of originals) expected.union(new THREE.Box3().setFromObject(o, true));

    const { meshes } = buildBatches(root);
    expect(meshes).toHaveLength(1);
    root.add(meshes[0]);
    scene.updateMatrixWorld(true);
    const got = new THREE.Box3().setFromObject(meshes[0], true);
    for (const k of ['x', 'y', 'z'] as const) {
      expect(Math.abs(got.min[k] - expected.min[k])).toBeLessThan(1e-5);
      expect(Math.abs(got.max[k] - expected.max[k])).toBeLessThan(1e-5);
    }
    // geometry 包围体已计算
    expect(meshes[0].geometry.boundingSphere).not.toBeNull();
    expect(meshes[0].geometry.boundingBox).not.toBeNull();
  });

  it('嵌套 staticBatchRoot 子树不被外层合并', () => {
    const root = new THREE.Group();
    const m = std('#777777');
    const outerA = box(root, m, 0);
    const outerB = box(root, m, 2);
    const nested = new THREE.Group();
    nested.userData.staticBatchRoot = true;
    root.add(nested);
    const innerA = box(nested, m, 4);
    const innerB = box(nested, m, 6);
    const outer = buildBatches(root);
    expect(outer.meshes).toHaveLength(1);
    expect(new Set(outer.hidden)).toEqual(new Set([outerA, outerB]));
    // 嵌套根自己合并时只含内部件
    const inner = buildBatches(nested);
    expect(inner.meshes).toHaveLength(1);
    expect(new Set(inner.hidden)).toEqual(new Set([innerA, innerB]));
  });

  it('同一 ShaderMaterial 的 2 个平面合成 1 个（复用原材质，无 color 属性）', () => {
    const root = new THREE.Group();
    const shader = new THREE.ShaderMaterial({ vertexShader: 'void main(){}', fragmentShader: 'void main(){}' });
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), shader);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), shader);
    p1.position.set(-3, 1, 0);
    p2.position.set(3, 2, 0);
    p2.rotation.y = Math.PI / 2;
    root.add(p1, p2);
    const { meshes, hidden } = buildBatches(root);
    expect(meshes).toHaveLength(1);
    expect(meshes[0].material).toBe(shader);
    expect(hidden).toHaveLength(2);
    expect(meshes[0].geometry.getAttribute('color')).toBeUndefined();
    expect(meshes[0].geometry.getAttribute('position').count).toBe(12);
    expect(meshes[0].geometry.getAttribute('uv').count).toBe(12);
  });

  it('单成员组不合并、镜像矩阵翻转绕序后法线仍朝外', () => {
    const root = new THREE.Group();
    box(root, std('#123456', { metalness: 0.9 }), 0);
    expect(buildBatches(root).meshes).toHaveLength(0);

    const r2 = new THREE.Group();
    const m = std('#654321');
    box(r2, m, 0);
    const mirrored = box(r2, m, 5);
    mirrored.scale.set(-1, 1, 1);
    const { meshes } = buildBatches(r2);
    const g = meshes[0].geometry;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const face = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    for (let t = 0; t < p.count; t += 3) {
      a.fromBufferAttribute(p, t);
      b.fromBufferAttribute(p, t + 1);
      c.fromBufferAttribute(p, t + 2);
      face.subVectors(c, b).cross(a.clone().sub(b));
      nrm.fromBufferAttribute(n, t);
      // 绕序法线（CCW）与顶点法线同向
      expect(face.dot(nrm)).toBeGreaterThan(0);
    }
  });
});
