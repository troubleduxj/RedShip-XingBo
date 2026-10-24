/* ============================================================
   舱室美术共用件（FEAT-004）：按 key 全局缓存的贴图材质 / 几何，以及小组件。
   - panelMaterial(zone)：墙板面板贴图（底色 = ZONE_STYLE.wall）
   - gratingMaterial(zone) + gratingGeometry(room)：地板格栅贴片（1 张贴图 = 1 m）
   - hazardMaterial() + hazardGeometry(w, h)：黄黑警示条（1 张贴图 = 0.6 m，保持 45°）
   - signMaterial() + labelGeometry(label, h)：门牌 / 舱号 / 铭牌 / 货签共用 1 张文字图集
   - <Label> / <Hazard> / <WallLamp>（钨丝壁灯：金属罩 + 自发光灯泡）
   所有材质不透明：同一舱的 StaticBatch 内按 material.uuid 合成 1 个 draw call。
   依赖 document（程序化贴图）：只能在组件内调用，node 单测不要 import。
   ============================================================ */
import * as THREE from 'three';
import { CREW } from '../../crew.config';
import { PALETTE, ROOMS, ROOM_IDS, ZONE_STYLE, type RoomId, type Vec3, type Zone } from '../../ship.config';
import { gratingOutline, roomCode, roomPlateText, roomSign } from '../interior/layout';
import { PANEL_TILE, gratingTexture, hazardTexture, memorialTexture, panelTexture, textAtlas } from '../textures/procedural';
import { B, Sp } from './primitives';

/* ---------------- 文字 ---------------- */

export { roomCode, roomSign };

/** 后勤货签 */
export const CARGO_TAGS = ['A-01', 'A-02', 'B-07', 'B-11', 'C-03', 'O2'];
/** 陈默的编号收纳箱 */
export const CHEN_TAGS = ['N-01', 'N-02', 'N-03', 'N-04', 'N-05', 'N-06'];
/** FEAT-003 舱内铭牌（武器库 / 火种库三区 / 档案柜 / 总控台 / 卫浴 / 逃生舱坞） */
export const PLATE_LABELS = ['ARMORY', 'AMMO', 'R-01', 'R-02', 'GENE', 'EMBRYO', 'SEED', 'ARCHIVE', 'SEALED', 'THRUST', 'GRAV', 'DOCK', 'SHOWER', 'LOCKED', 'POD', 'VAULT', '火种库'];

/** 文字图集 label 全集（全部 RoomId 的舱号与舱名牌 + 船员名 + 货签 / 铭牌） */
const LABELS: string[] = Array.from(
  new Set([
    ...ROOM_IDS.flatMap((id) => [roomCode(id), roomPlateText(id), roomSign(id)]),
    ...CREW.map((c) => c.name),
    ...CARGO_TAGS,
    ...CHEN_TAGS,
    ...PLATE_LABELS,
    'EVA', 'AIRLOCK', 'ESCAPE 01', 'ESCAPE 02',
  ]),
);

/** 纪念墙 210 个名字（确定性：姓 × 名组合，不与船员重名） */
export const MEMORIAL_NAMES: string[] = (() => {
  const sur = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘蒋蔡余杜叶程魏苏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤';
  const given = ['远', '宁', '岚', '川', '舟', '星', '禾', '安', '辰', '晓', '湛', '恒', '青', '默', '朗', '曦', '澄', '岳', '帆', '霖', '知', '行', '然', '一'];
  const out: string[] = [];
  const taken = new Set(CREW.map((c) => c.name));
  let s = 97;
  while (out.length < 210) {
    s = (s * 16807) % 2147483647;
    const a = sur[s % sur.length];
    const b = given[(s >> 5) % given.length];
    const c = s % 3 === 0 ? given[(s >> 9) % given.length] : '';
    const n = a + b + c;
    if (!taken.has(n)) {
      taken.add(n);
      out.push(n);
    }
  }
  return out;
})();

const cache = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  let v = cache.get(key) as T | undefined;
  if (v === undefined) {
    v = make();
    cache.set(key, v);
  }
  return v;
}

/** 重映射 uv（贴图平铺 / 取图集子矩形） */
export function remapUv(g: THREE.BufferGeometry, f: (u: number, v: number, i: number) => [number, number]): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = f(uv.getX(i), uv.getY(i), i);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return g;
}

/** 文字贴片材质：琥珀自发光字、透明底（alphaTest，不透明队列，可合批） */
export function signMaterial(): THREE.MeshStandardMaterial {
  return cached('mat:sign', () => {
    const t = textAtlas(LABELS).texture;
    return new THREE.MeshStandardMaterial({
      color: '#f6e7c8',
      map: t,
      emissive: PALETTE.amber,
      emissiveMap: t,
      emissiveIntensity: 0.9,
      alphaTest: 0.5,
      metalness: 0.2,
      roughness: 0.7,
    });
  });
}

/** 文字贴片几何：高 h，宽 = h × 文字宽高比，朝 +z */
export function labelGeometry(label: string, h: number): THREE.BufferGeometry {
  return cached(`geo:label|${label}|${h}`, () => {
    const r = textAtlas(LABELS).rects[label];
    if (!r) throw new Error(`文字图集未登记：${label}`);
    return remapUv(new THREE.PlaneGeometry(h * r.aspect, h), (u, v) => [r.u0 + (r.u1 - r.u0) * u, r.v0 + (r.v1 - r.v0) * v]);
  });
}

/** 火种库纪念墙：210 个名字的细行文字贴图（7 列 × 30 行），暖白自发光 */
export function memorialMaterial(): THREE.MeshStandardMaterial {
  return cached('mat:memorial', () => {
    const t = memorialTexture(MEMORIAL_NAMES, 7);
    return new THREE.MeshStandardMaterial({ color: '#ffffff', map: t, emissive: '#ffcf8a', emissiveMap: t, emissiveIntensity: 0.6, metalness: 0.3, roughness: 0.6 });
  });
}

/** 文字贴片宽度（布局用） */
export function labelWidth(label: string, h: number): number {
  return h * textAtlas(LABELS).rects[label].aspect;
}

/* ---------------- 警示条 / 墙板 / 格栅 ---------------- */

export function hazardMaterial(): THREE.MeshStandardMaterial {
  return cached('mat:hazard', () => {
    const t = hazardTexture();
    return new THREE.MeshStandardMaterial({ color: '#ffffff', map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.18, metalness: 0.3, roughness: 0.6 });
  });
}

/** 警示条平面 w × h（朝 +z），1 张贴图 = 0.6 m */
export function hazardGeometry(w: number, h: number): THREE.BufferGeometry {
  return cached(`geo:hazard|${w}|${h}`, () => remapUv(new THREE.PlaneGeometry(w, h), (u, v) => [(u * w) / 0.6, (v * h) / 0.6]));
}

/** 面板贴图一张对应的墙面尺寸（m）：4 列 × 1.2 m、2 行 × 1.2 m */
const PANEL_M = 1.2;

export function panelMaterial(zone: Zone): THREE.MeshStandardMaterial {
  return cached(`mat:panel|${zone}`, () => {
    // 贴图均值约 0.85：底色略提亮，整体亮度与 P1 无贴图墙接近
    const c = new THREE.Color(ZONE_STYLE[zone].wall).multiplyScalar(1.15);
    return new THREE.MeshStandardMaterial({ color: c, map: panelTexture(), metalness: 0.5, roughness: 0.6 });
  });
}

/**
 * 墙板盒几何（尺寸 sx × sy × sz）：各面 uv 按世界尺寸缩放，面板格保持 1.2 m 见方。
 * BoxGeometry 面序 px nx py ny pz nz，每面 4 个顶点。
 */
export function panelBoxGeometry(sx: number, sy: number, sz: number): THREE.BufferGeometry {
  return cached(`geo:panelBox|${sx}|${sy}|${sz}`, () => {
    const tw = PANEL_TILE.cols * PANEL_M;
    const th = PANEL_TILE.rows * PANEL_M;
    return remapUv(new THREE.BoxGeometry(sx, sy, sz), (u, v, i) => {
      const face = Math.floor(i / 4);
      if (face < 2) return [(u * sz) / tw, (v * sy) / th];
      if (face < 4) return [(u * sx) / tw, (v * sz) / th];
      return [(u * sx) / tw, (v * sy) / th];
    });
  });
}

export function gratingMaterial(zone: Zone): THREE.MeshStandardMaterial {
  return cached(`mat:grating|${zone}`, () => {
    const c = new THREE.Color(ZONE_STYLE[zone].floor).multiplyScalar(1.9);
    return new THREE.MeshStandardMaterial({ color: c, map: gratingTexture(), metalness: 0.7, roughness: 0.45 });
  });
}

/**
 * 舱室地板格栅（世界坐标，y = 地板 + 0.01）：舱室 x / z 内缩 0.2，并贴船壳内轮廓收窄（layout.gratingOutline）。
 * ShapeGeometry 的 uv = 形状坐标（m），贴图 1 张 = 1 m 直接平铺。
 */
export function gratingGeometry(id: RoomId): THREE.BufferGeometry {
  return cached(`geo:grating|${id}`, () => {
    const pts = gratingOutline(ROOMS[id]);
    // 形状平面 (sx, sy) 经 rotateX(−π/2) 映射到世界 (x, −z)
    const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);
    g.translate(0, ROOMS[id].y[0] + 0.01, 0);
    return g;
  });
}

/* ---------------- 小组件 ---------------- */

/** 文字贴片（朝 +z，r 旋转） */
export function Label({ label, h, p, r }: { label: string; h: number; p: Vec3; r?: Vec3 }) {
  return <mesh geometry={labelGeometry(label, h)} material={signMaterial()} position={p} rotation={r} />;
}

/** 警示条贴片（朝 +z，r 旋转） */
export function Hazard({ w, h, p, r }: { w: number; h: number; p: Vec3; r?: Vec3 }) {
  return <mesh geometry={hazardGeometry(w, h)} material={hazardMaterial()} position={p} rotation={r} />;
}

/** 墙面朝向：灯具从墙面向该方向伸出 */
export type WallFacing = 'x+' | 'x-' | 'z+';
const FACING_ROT: Record<WallFacing, number> = { 'x+': Math.PI / 2, 'x-': -Math.PI / 2, 'z+': 0 };

const LAMP_METAL = '#2b2f36';

/**
 * 钨丝壁灯：背板 + 支架 + 金属灯罩 + 自发光灯泡 + 护条。p 为墙面安装点。
 * 灯泡的 (e, ei) 取舱室灯带同参数时与灯带合成同一批次（不增加 draw call）。
 */
export function WallLamp({ p, facing, e, ei }: { p: Vec3; facing: WallFacing; e: string; ei: number }) {
  return (
    <group position={p} rotation={[0, FACING_ROT[facing], 0]}>
      <B p={[0, 0, 0.015]} s={[0.16, 0.24, 0.03]} c={LAMP_METAL} metal={0.8} rough={0.3} />
      <B p={[0, 0.06, 0.1]} s={[0.04, 0.04, 0.16]} c={LAMP_METAL} metal={0.8} rough={0.3} />
      {/* 灯罩（上宽下窄的金属罩：两层盒近似） */}
      <B p={[0, 0.06, 0.2]} s={[0.32, 0.06, 0.24]} c="#4a3f30" metal={0.8} rough={0.3} />
      <B p={[0, 0.01, 0.2]} s={[0.24, 0.05, 0.18]} c="#4a3f30" metal={0.8} rough={0.3} />
      <Sp p={[0, -0.06, 0.2]} rad={0.06} c="#fff2d8" e={e} ei={ei} />
      {/* 护条 */}
      <B p={[0, -0.07, 0.31]} s={[0.012, 0.14, 0.012]} c={LAMP_METAL} metal={0.8} rough={0.3} />
      <B p={[0, -0.14, 0.2]} s={[0.012, 0.012, 0.22]} c={LAMP_METAL} metal={0.8} rough={0.3} />
    </group>
  );
}
