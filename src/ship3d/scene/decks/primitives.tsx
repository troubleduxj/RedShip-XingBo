/* ============================================================
   灰盒道具基元：共享单位几何体 + 按参数缓存材质，减少 GPU 资源与程序切换。
   复古未来风道具全部由这些基元拼合（粗边框、方正面板、外露管线）。
   ============================================================ */
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Vec3 } from '../../ship.config';
import { wallFinish } from '../interior/surfaceFinish';

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 16);
export const UNIT_CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8);
export const UNIT_SPHERE = new THREE.SphereGeometry(1, 16, 12);

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** 取缓存材质；有 emissive 时不参与色调映射，便于 Bloom 拾取 */
export function mat(color: string, emissive?: string, ei = 1, metal = 0.5, rough = 0.6): THREE.MeshStandardMaterial {
  const key = `${color}|${emissive ?? ''}|${ei}|${metal}|${rough}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough });
    if (emissive) {
      m.emissive = new THREE.Color(emissive);
      m.emissiveIntensity = ei;
      m.toneMapped = false;
    }
    cache.set(key, m);
  }
  return m;
}

/** 同参数的墙面饰面材质（世界坐标面板分缝，见 interior/surfaceFinish.ts）；与 mat() 分开缓存 */
const wallCache = new Map<string, THREE.MeshStandardMaterial>();
export function wallMat(color: string, emissive?: string, ei = 1, metal = 0.5, rough = 0.6): THREE.MeshStandardMaterial {
  const key = `${color}|${emissive ?? ''}|${ei}|${metal}|${rough}`;
  let m = wallCache.get(key);
  if (!m) {
    m = wallFinish(mat(color, emissive, ei, metal, rough).clone());
    wallCache.set(key, m);
  }
  return m;
}

interface Common {
  p: Vec3;
  c: string;
  /** 自发光颜色 */
  e?: string;
  /** 自发光强度 */
  ei?: number;
  r?: Vec3;
  metal?: number;
  rough?: number;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}

/** 盒子：s = [宽, 高, 深]；wall = 房间硬装（墙板 / 天花），画世界坐标面板分缝 */
export function B({ p, s, c, e, ei, r, metal, rough, onClick, wall }: Common & { s: Vec3; wall?: boolean }) {
  const m = wall ? wallMat(c, e, ei, metal, rough) : mat(c, e, ei, metal, rough);
  return <mesh geometry={UNIT_BOX} material={m} position={p} scale={s} rotation={r} onClick={onClick} />;
}

/** 圆柱：rad 半径，h 高；seg8 = 8 边（更工业感） */
export function Cy({ p, rad, h, c, e, ei, r, metal, rough, seg8 }: Common & { rad: number; h: number; seg8?: boolean }) {
  return <mesh geometry={seg8 ? UNIT_CYL8 : UNIT_CYL} material={mat(c, e, ei, metal, rough)} position={p} scale={[rad, h, rad]} rotation={r} />;
}

export function Sp({ p, rad, c, e, ei }: Common & { rad: number }) {
  return <mesh geometry={UNIT_SPHERE} material={mat(c, e, ei)} position={p} scale={rad} />;
}
