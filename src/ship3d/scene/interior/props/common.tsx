/* ============================================================
   舱内道具共用：structure / detail 两遍渲染开关 + 常用配色。
   Interior 把每个舱段渲染三遍：structure 根（layer 0：墙、楼板、大家具、屏幕、灯）、
   detail 根（layer 2：工具、书、瓶、叶片、线缆、小仪表、铭牌）与 name 根（LAYERS.NAME：舱名牌）。
   道具组件把小件包在 <Detail> 里、其余包在 <Struct> 里；带 useFrame / InstancedMesh 的动态件只放进 <Struct>（只挂载一次）。
   ============================================================ */
import { createContext, useContext, type ReactNode } from 'react';
import type { RoomId } from '../../../ship.config';
import { roomFrame } from '../layout';

/** structure（layer 0）· detail（layer 2）· name（LAYERS.NAME：舱名牌，只在全景 / 楼层显示，P4） */
export type Part = 'structure' | 'detail' | 'name';

export const PartCtx = createContext<Part>('structure');

export function Struct({ children }: { children?: ReactNode }) {
  return useContext(PartCtx) === 'structure' ? <>{children}</> : null;
}

export function Detail({ children }: { children?: ReactNode }) {
  return useContext(PartCtx) === 'detail' ? <>{children}</> : null;
}

export function NamePart({ children }: { children?: ReactNode }) {
  return useContext(PartCtx) === 'name' ? <>{children}</> : null;
}

/** 舱内局部坐标组：原点在舱地板中心，+x 船首，+z 廊道侧 */
export function RoomLocal({ id, children }: { id: RoomId; children?: ReactNode }) {
  return <group position={roomFrame(id).o}>{children}</group>;
}

export const STEEL = '#3d4656';
export const DARK = '#1a1f28';
export const CHROME = '#c9cdd3';
export const WARM = '#5a4532';
export const FRAME_C = '#262a31';
export const BRASS = '#b08a3e';
export const PIPE_A = '#7a5a3a';
export const PIPE_B = '#5a6578';
