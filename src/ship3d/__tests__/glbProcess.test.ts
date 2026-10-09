/* glbProcess：用合成的 Group / Mesh / 材质验证分组、合批、裁切材质克隆、航行灯隔离、起落架代理件、锚点回退；cutaway 平面推进 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it, vi } from 'vitest';
import { FX } from '../fx.config';
import { CUTAWAY, GLB } from '../ship.config';
import { CLIP_PLANES, STBD_FADE, applyCutaway, cutawayZ, stbdFadeHook, stepStbdFade } from '../scene/hull/cutaway';
import { fxOverrides, setFxOverride } from '../scene/hull/fxOverrides';
import { classify, emissiveIntensity, glbMaterialName, matchIslandRule, processGlb, topNodeName, triangleIslands } from '../scene/hull/glbProcess';

const std = (name: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ name, ...extra });

function box(name: string, mat: THREE.Material, pos: [number, number, number], size = 1): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
  m.name = name;
  m.position.set(...pos);
  return m;
}

/** 合成场景：shell × 2（同材质）、belly、none、XB_hull（两个连通块）、航行灯（两侧 + 共用红灯材质的船体灯）、起落架、锚点 */
function makeScene() {
  const hull = std('BAKE_hull');
  const armor = std('BAKE_armor');
  const engine = std('BAKE_engines');
  const red = std('EMIT_navlight_port', { emissive: 0xff0000, emissiveIntensity: 22 });
  const green = std('EMIT_navlight_stbd', { emissive: 0x00ff00, emissiveIntensity: 22 });
  const windows = std('EMIT_windows', { color: 0xffffff, metalness: 0.8, emissive: 0xffcc88, emissiveIntensity: 7 });
  const gearMat = std('BAKE_gear');

  const root = new THREE.Group();
  root.add(box('HULL_fuselage', hull, [20, 0, 0], 4));
  root.add(box('HULL_chine', hull, [20, -2, 5]));
  root.add(box('BELLY_seed_vault_armor', armor, [18, -5.5, 0]));
  root.add(box('ENG_pod_upper_stbd', engine, [5, 4, 11.5]));
  root.add(box('ENG_pod_upper_port', engine, [5, 4, -11.5]));
  root.add(box('EMI_windows', windows, [20, 1, 6.9], 0.2));

  // 烘焙版合并 mesh：机身块 + 挂架整流罩块（|z| > 7.8：右舷 → stbd，左舷 → none）
  const a = new THREE.BoxGeometry(2, 2, 2).translate(10, 0, 0);
  const b = new THREE.BoxGeometry(1, 1, 1).translate(6, 2, 9);
  const c = new THREE.BoxGeometry(1, 1, 1).translate(6, 2, -9);
  const xb = new THREE.Mesh(mergeGeometries([a, b, c], false)!, hull);
  xb.name = 'XB_hull';
  root.add(xb);

  // 航行灯：多 primitive 节点（Group + 2 子 mesh）；船体灯与左舷航行灯共用红色材质
  const nav = new THREE.Group();
  nav.name = 'EMI_navlights';
  nav.add(box('EMI_navlights_1', red, [2.55, -3, -14], 0.2), box('EMI_navlights_2', green, [2.55, -3, 14], 0.2));
  root.add(nav);
  root.add(box('EMI_hull_lamps', red, [30, 5, 3], 0.2));

  // 起落架：舱门 + 腿（含子节点）
  const door = box('GEAR_DOOR_fl_a', gearMat, [38, -4.5, 3], 1);
  const leg = box('GEAR_fl', gearMat, [36, -2.6, 3], 0.5);
  leg.add(box('GEAR_fl_oleo', gearMat, [0, -1, 0], 0.3));
  root.add(door, leg);

  const beacon = new THREE.Object3D();
  beacon.name = 'ANCHOR_beacon';
  beacon.position.set(31, 9.5, 0.5);
  root.add(beacon);

  // gear_deploy：第 0 帧舱门绕 x 转 90°，末帧回到 0
  const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const clip = new THREE.AnimationClip(GLB.gearClip, 2.5, [
    new THREE.QuaternionKeyframeTrack('GEAR_DOOR_fl_a.quaternion', [0, 2.5], [...q0.toArray(), 0, 0, 0, 1]),
  ]);
  return { root, clip, mats: { hull, armor, engine, red, green, windows, gearMat }, door };
}

describe('classify / topNodeName', () => {
  it('前缀分组', () => {
    expect(classify('HULL_fuselage')).toBe('shell');
    expect(classify('CANOPY_frame')).toBe('shell');
    expect(classify('XB_hull')).toBe('shell');
    expect(classify('BELLY_seed_vault_armor')).toBe('belly');
    expect(classify('EMI_cryo_tanks')).toBe('belly');
    expect(classify('ENG_pod_upper_port')).toBe('none');
    expect(classify('FIN_dorsal')).toBe('none');
    expect(classify('XB_engines')).toBe('none');
    expect(classify('GEAR_DOOR_fl_a')).toBe('gear');
    expect(classify('GEAR_fl')).toBe('gear');
    expect(classify('ANCHOR_beacon')).toBe('anchor');
    // 右舷 03 / 04 引擎舱件：先于 ANCHOR_ 匹配
    expect(classify('ENG_pod_lower_stbd')).toBe('stbd');
    expect(classify('ENG_pod_lower_port')).toBe('none');
    expect(classify('EMI_exhaust_lower_stbd')).toBe('stbd');
    expect(classify('EMI_exhaust_lower_port')).toBe('none');
    expect(classify('EMI_exhaust_main')).toBe('none');
    expect(classify('ANCHOR_intake_lower_stbd')).toBe('stbd');
    expect(classify('ANCHOR_intake_lower_port')).toBe('anchor');
    expect(classify('EMI_ember_damaged')).toBe('stbd');
  });

  it('topNodeName 取 root 的直接子节点名', () => {
    const { root } = makeScene();
    const oleo = root.getObjectByName('GEAR_fl_oleo')!;
    expect(topNodeName(oleo, root)).toBe('GEAR_fl');
    expect(topNodeName(root.getObjectByName('EMI_navlights_2')!, root)).toBe('EMI_navlights');
  });

  it('材质别名：v4 规范名 → 烘焙版名', () => {
    expect(glbMaterialName('E_Beacon')).toBe('EMIT_beacon');
    expect(glbMaterialName('E_NavRed')).toBe('EMIT_navlight_port');
    expect(glbMaterialName('BAKE_hull')).toBe('BAKE_hull');
  });
});

describe('triangleIslands / matchIslandRule', () => {
  it('两个不相连的盒子 = 2 个连通块；规则按包围盒命中', () => {
    const g = mergeGeometries(
      [new THREE.BoxGeometry(1, 1, 1), new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 9), new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -9)],
      false,
    )!;
    const { island, boxes } = triangleIslands(g);
    expect(boxes.length).toBe(3);
    expect(island.length).toBe(36);
    const rules = GLB.islandRules.XB_hull;
    // 机身块不命中（归节点前缀 shell）；右舷挂架整流罩 → stbd；左舷 → none
    expect(boxes.map((b) => matchIslandRule(b, rules))).toEqual([null, 'stbd', 'none']);
    // XB_engines：整块 z > 3 = 右舷引擎舱 → stbd；跨中线的主喷口 / 左舷不命中（归 none）
    expect(matchIslandRule(new THREE.Box3(new THREE.Vector3(-0.1, 0.5, 8.7), new THREE.Vector3(12.8, 5.8, 14)), GLB.islandRules.XB_engines)).toBe('stbd');
    expect(matchIslandRule(new THREE.Box3(new THREE.Vector3(1.7, 2.2, 3.45), new THREE.Vector3(11.4, 6.5, 11.6)), GLB.islandRules.XB_engines)).toBe('stbd');
    expect(matchIslandRule(new THREE.Box3(new THREE.Vector3(-3.5, -2, -2.1), new THREE.Vector3(0, 2.4, 2.1)), GLB.islandRules.XB_engines)).toBeNull();
    expect(matchIslandRule(new THREE.Box3(new THREE.Vector3(-0.1, 0.5, -14), new THREE.Vector3(12.8, 5.8, -8.7)), GLB.islandRules.XB_engines)).toBeNull();
    const vault = new THREE.Box3(new THREE.Vector3(6, -6.7, -4), new THREE.Vector3(30, -4.1, 4));
    expect(matchIslandRule(vault, GLB.islandRules.XB_details)).toBe('belly');
    expect(matchIslandRule(new THREE.Box3(new THREE.Vector3(35, 0, -6), new THREE.Vector3(42, 5, 6)), GLB.islandRules.XB_details)).toBeNull();
  });
});

describe('processGlb', () => {
  it('按「材质 × 组」合并：数量 = 不同 (组, 材质) 数 + 航行灯两侧 + 起落架代理件；原 mesh 隐藏', () => {
    const { root, clip } = makeScene();
    const p = processGlb(root, { clips: [clip], warn: () => {} });
    const keys = p.merged.filter((m) => !m.userData.gearProxy).map((m) => `${m.userData.clipGroup}|${m.userData.source}`);
    // shell|BAKE_hull（机身 + 边条 + XB 机身块）、none|BAKE_hull（XB 左舷挂架块）、stbd|BAKE_hull（XB 右舷挂架块）、belly|BAKE_armor、
    // none|BAKE_engines（左舷引擎舱）、stbd|BAKE_engines（右舷引擎舱）、shell|EMIT_windows、
    // shell|EMIT_navlight_port（船体灯）、none|航行灯 port、stbd|航行灯 stbd（装在 04 号引擎舱外端）
    expect(keys.sort()).toEqual(
      [
        'shell|BAKE_hull', 'none|BAKE_hull', 'stbd|BAKE_hull', 'belly|BAKE_armor', 'none|BAKE_engines', 'stbd|BAKE_engines', 'shell|EMIT_windows',
        'shell|EMIT_navlight_port', 'none|EMIT_navlight_port', 'stbd|EMIT_navlight_stbd',
      ].sort(),
    );
    expect(p.stbdMeshes.map((m) => m.userData.source).sort()).toEqual(['BAKE_engines', 'BAKE_hull', 'EMIT_navlight_stbd']);
    expect(p.merged.filter((m) => m.userData.gearProxy).length).toBe(1);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) expect(m.visible).toBe(false);
    });
    const shellHull = p.merged.find((m) => m.userData.clipGroup === 'shell' && m.userData.source === 'BAKE_hull')!;
    // 2 个 BoxGeometry（各 12 三角形）+ XB 机身块 12
    expect(shellHull.geometry.index!.count / 3).toBe(36);
  });

  it('裁切材质是克隆：引用共享平面数组、clipIntersection、DoubleSide；源材质不受影响', () => {
    const { root, clip, mats } = makeScene();
    const p = processGlb(root, { clips: [clip], warn: () => {} });
    const shell = p.merged.find((m) => m.userData.clipGroup === 'shell' && m.userData.source === 'BAKE_hull')!.material as THREE.Material;
    const belly = p.merged.find((m) => m.userData.clipGroup === 'belly')!.material as THREE.Material;
    const none = p.merged.find((m) => m.userData.clipGroup === 'none' && m.userData.source === 'BAKE_engines')!.material as THREE.Material;
    expect(shell).not.toBe(mats.hull);
    expect(shell.clippingPlanes).toBe(CLIP_PLANES.shell);
    expect(belly.clippingPlanes).toBe(CLIP_PLANES.belly);
    expect(shell.clipIntersection).toBe(true);
    expect(shell.side).toBe(THREE.DoubleSide);
    expect(typeof shell.onBeforeCompile).toBe('function');
    expect(mats.hull.clippingPlanes ?? []).toEqual([]);
    expect(mats.hull.side).toBe(THREE.FrontSide);
    expect(none).toBe(mats.engine);
    expect(p.clipMaterials).toContain(shell);
    expect(p.clipMaterials).toContain(belly);
    // 同一源材质在同一组只克隆一次
    expect(p.clipMaterials.filter((m) => m.name === 'BAKE_hull').length).toBe(1);
  });

  it('右舷 stbd 组：克隆材质（源材质不变）、不裁切、挂抖动淡出钩子；左舷引擎舱仍用源材质', () => {
    const { root, clip, mats } = makeScene();
    const p = processGlb(root, { clips: [clip], warn: () => {} });
    const eng = p.stbdMeshes.find((m) => m.userData.source === 'BAKE_engines')!.material as THREE.Material;
    expect(eng).not.toBe(mats.engine);
    expect(eng.clippingPlanes ?? []).toEqual([]);
    expect(eng.onBeforeCompile).toBe(stbdFadeHook);
    expect(p.clipMaterials).not.toContain(eng);
    expect(typeof mats.engine.onBeforeCompile).toBe('function');
    expect(mats.engine.onBeforeCompile).not.toBe(stbdFadeHook);
    const port = p.merged.find((m) => m.userData.clipGroup === 'none' && m.userData.source === 'BAKE_engines')!.material;
    expect(port).toBe(mats.engine);
    // 右舷航行灯也在 stbd 组，左舷不在
    expect((p.navLightMaterials.stbd as THREE.Material).onBeforeCompile).toBe(stbdFadeHook);
    expect((p.navLightMaterials.port as THREE.Material).onBeforeCompile).not.toBe(stbdFadeHook);
    // 钩子注入共享 uniform 与丢弃语句
    const shader = { uniforms: {}, fragmentShader: 'void main() {\n#include <clipping_planes_fragment>\n}', vertexShader: '' } as unknown as THREE.WebGLProgramParametersWithUniforms;
    stbdFadeHook(shader);
    expect(shader.uniforms.uStbdFade).toBe(STBD_FADE);
    expect(shader.fragmentShader).toContain('discard');
  });

  it('航行灯材质隔离：闪烁只改航行灯克隆，不影响共用红色材质的船体灯', () => {
    const { root, clip, mats } = makeScene();
    const p = processGlb(root, { clips: [clip], warn: () => {} });
    const { port, stbd } = p.navLightMaterials;
    expect(port).not.toBeNull();
    expect(stbd).not.toBeNull();
    expect(port).not.toBe(mats.red);
    expect(stbd).not.toBe(mats.green);
    const lamp = p.merged.find((m) => m.userData.clipGroup === 'shell' && m.userData.source === 'EMIT_navlight_port')!.material as THREE.MeshStandardMaterial;
    const before = lamp.emissiveIntensity;
    port!.emissiveIntensity = 0;
    expect(lamp.emissiveIntensity).toBe(before);
    expect(p.emissive.find((e) => e.material === port)!.dynamic).toBe(true);
  });

  it('自发光材质：toneMapped=false、只剩自发光；强度 = 配置 × 增益（运行时覆盖可调）', () => {
    const { root, clip } = makeScene();
    const p = processGlb(root, { clips: [clip], warn: () => {} });
    const win = p.emissive.find((e) => e.name === 'EMIT_windows')!;
    expect(win.material.toneMapped).toBe(false);
    expect(win.material.color.getHex()).toBe(0);
    expect(win.material.metalness).toBe(0);
    expect(win.original).toBe(7);
    expect(win.material.emissiveIntensity).toBeCloseTo((FX.glb.emissive.EMIT_windows ?? 7) * FX.glb.emissiveGain, 6);
    setFxOverride('emissiveGain', 2);
    expect(emissiveIntensity(win)).toBeCloseTo((FX.glb.emissive.EMIT_windows ?? 7) * FX.glb.emissiveGain * 2, 6);
    setFxOverride('emissiveGain', 1);
    expect(fxOverrides.emissiveGain).toBe(1);
    // 进气环：基准 = fxOverrides.intake
    expect(emissiveIntensity({ name: 'EMIT_intake', original: 5 })).toBeCloseTo(fxOverrides.intake * FX.glb.emissiveGain, 6);
  });

  it('起落架：原件保留动画层级并隐藏；舱门代理件取第 0 帧姿态（不是当前姿态）', () => {
    const { root, clip, door } = makeScene();
    const p = processGlb(root, { clips: [clip], warn: () => {} });
    expect(p.gearMeshes.map((m) => m.name).sort()).toEqual(['GEAR_DOOR_fl_a', 'GEAR_fl', 'GEAR_fl_oleo']);
    expect(root.getObjectByName('GEAR_fl_oleo')!.parent!.name).toBe('GEAR_fl');
    expect(p.gearMeshes.every((m) => (m.material as THREE.Material).clippingPlanes === CLIP_PLANES.shell)).toBe(true);
    // 当前姿态未被改动
    expect(door.quaternion.equals(new THREE.Quaternion())).toBe(true);
    const proxy = p.gearProxy!;
    expect(proxy.userData.clipGroup).toBe('shell');
    expect(p.merged).toContain(proxy);
    proxy.geometry.computeBoundingBox();
    const c = proxy.geometry.boundingBox!.getCenter(new THREE.Vector3());
    expect(c.toArray().map((v) => +v.toFixed(4))).toEqual([38, -4.5, 3]);
    // 长条门（y 2、z 0.2）第 0 帧绕 x 转 90° → 代理件 y 0.2、z 2
    const { root: r2, clip: c2, door: d2 } = makeScene();
    d2.geometry = new THREE.BoxGeometry(1, 2, 0.2);
    const p2 = processGlb(r2, { clips: [c2], warn: () => {} });
    p2.gearProxy!.geometry.computeBoundingBox();
    const size = p2.gearProxy!.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(size.y).toBeCloseTo(0.2, 4);
    expect(size.z).toBeCloseTo(2, 4);
  });

  it('锚点：读到的用世界坐标，缺失的用回退值并 warn', () => {
    const { root, clip } = makeScene();
    const warn = vi.fn();
    const p = processGlb(root, { clips: [clip], warn });
    expect(p.anchors.beacon.toArray()).toEqual([31, 9.5, 0.5]);
    expect(p.missingAnchors).toContain('spark_damaged');
    expect(p.missingAnchors).not.toContain('beacon');
    expect(p.anchors.spark_damaged.toArray()).toEqual(GLB.anchors.spark_damaged);
    expect(warn.mock.calls.some(([m]) => String(m).includes('ANCHOR_spark_damaged'))).toBe(true);
  });

  it('切线来源只含裁切组的不透明非自发光几何', () => {
    const { root, clip } = makeScene();
    const p = processGlb(root, { clips: [clip], warn: () => {} });
    expect(p.sliceSource.shell.length).toBeGreaterThan(0);
    expect(p.sliceSource.belly.length).toBe(1);
    const emissiveGeos = p.merged.filter((m) => (m.material as THREE.Material).name.startsWith('EMIT_')).map((m) => m.geometry);
    for (const g of emissiveGeos) expect(p.sliceSource.shell).not.toContain(g);
  });
});

describe('右舷引擎舱淡出', () => {
  it('剖面 → 0、外观 → 1，按 FX.cutaway.stbdFade（0.4–0.6 s）线性推进，不越界', () => {
    const d = FX.cutaway.stbdFade;
    expect(d).toBeGreaterThanOrEqual(0.4);
    expect(d).toBeLessThanOrEqual(0.6);
    expect(stepStbdFade(1, 'cutaway', d / 2, d)).toBeCloseTo(0.5, 9);
    expect(stepStbdFade(0.5, 'cutaway', d, d)).toBe(0);
    expect(stepStbdFade(0, 'exterior', d / 4, d)).toBeCloseTo(0.25, 9);
    expect(stepStbdFade(0.9, 'exterior', d, d)).toBe(1);
    expect(stepStbdFade(1, 'exterior', 0.1, d)).toBe(1);
    // duration 0：直接落到目标（首帧）
    expect(stepStbdFade(1, 'cutaway', 0, 0)).toBe(0);
  });

  it('隐藏只涉及 03 / 04；01 / 02 / 主喷口尾焰不在名单内', () => {
    expect([...CUTAWAY.stbdEngines].sort()).toEqual(['03', '04']);
    expect(GLB.groups.stbd.some((p) => /port|main/.test(p))).toBe(false);
  });
});

describe('cutaway 平面', () => {
  /** clipIntersection：所有平面距离都 < 0 才被裁掉 */
  const clipped = (planes: THREE.Plane[], p: THREE.Vector3) => planes.every((pl) => pl.distanceToPoint(p) < 0);

  it('外观（p = 0）推到 exteriorZ，不裁切；剖面（p = 1）到 4.6 / 2.0', () => {
    expect(cutawayZ(0)).toEqual({ shell: CUTAWAY.exteriorZ, belly: CUTAWAY.exteriorZ });
    expect(cutawayZ(1).shell).toBeCloseTo(CUTAWAY.shell.minZ, 9);
    expect(cutawayZ(1).belly).toBeCloseTo(CUTAWAY.belly.minZ, 9);
    const mid = cutawayZ(0.5);
    expect(mid.shell).toBeLessThan(CUTAWAY.revealFromZ);
    expect(mid.shell).toBeGreaterThan(CUTAWAY.shell.minZ);
    expect(cutawayZ(1e-6).shell).toBeCloseTo(CUTAWAY.revealFromZ, 3);
  });

  it('裁切盒语义：shell z > 4.6 且 1.0 < x < 45.5；不改数组长度', () => {
    const n = CLIP_PLANES.shell.length;
    applyCutaway(1);
    const s = CLIP_PLANES.shell;
    expect(clipped(s, new THREE.Vector3(20, 0, 6.9))).toBe(true);
    expect(clipped(s, new THREE.Vector3(20, 0, 4.0))).toBe(false);
    expect(clipped(s, new THREE.Vector3(0.5, 0, 6.9))).toBe(false);
    expect(clipped(s, new THREE.Vector3(46, 0, 6.9))).toBe(false);
    const b = CLIP_PLANES.belly;
    expect(clipped(b, new THREE.Vector3(18, -5.5, 3))).toBe(true);
    expect(clipped(b, new THREE.Vector3(10, -5.5, 3))).toBe(false);
    applyCutaway(0);
    expect(clipped(s, new THREE.Vector3(20, 0, 6.9))).toBe(false);
    expect(CLIP_PLANES.shell.length).toBe(n);
  });
});
