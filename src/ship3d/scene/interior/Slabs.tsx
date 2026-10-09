/* 楼板：每层按 hullInner(x, 地板 y) 的平面轮廓挤出 0.25（顶面 = 本层地板）；廊道段外沿取 corridorOuterZ；
   升降井、应急爬梯开洞，B 层核心坑只留右舷检修走道，A 层止于 x 35（舰桥挑高） */
import { useMemo } from 'react';
import { mat } from '../decks/primitives';
import { slabGeometry } from './geometry';
import { slabDefs } from './layout';
import { Struct } from './props/common';

export function Slabs() {
  const slabs = useMemo(() => slabDefs().map((d) => ({ id: d.id, g: slabGeometry(d) })), []);
  const m = mat('#1c222c', undefined, 1, 0.6, 0.55);
  return <Struct>{slabs.map((s) => s.g && <mesh key={s.id} geometry={s.g} material={m} />)}</Struct>;
}
