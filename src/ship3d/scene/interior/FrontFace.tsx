/* ============================================================
   舱室前脸（z = 4.9，朝剖面镜头一侧）：横隔墙端头包边单独一个 StaticBatch 根放在 LAYERS.FRONT。
   前脸门门框改由 pressure_door.glb 提供（齐平内嵌），不再画 INTERIOR.doorFrame 栅格门框。
   全景 / 楼层 / 跟随镜头（layers 含 FRONT）照常显示；舱室镜头（SHOT_LAYERS.room）不画。
   前脸门扇在 Doors.tsx（同一层）；舰桥门（x = 35，不朝镜头）留在 RoomShell / 栅格门扇。
   ============================================================ */
import { LAYERS, type Vec3 } from '../../ship.config';
import { StaticBatch } from '../batch/StaticBatch';
import { B } from '../decks/primitives';
import { frontCaps } from './layout';
import { FRAME_C } from './props/common';

const BOXES = [...frontCaps()];

function center(min: Vec3, max: Vec3): { p: Vec3; s: Vec3 } {
  return { p: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

export function FrontFace() {
  return (
    <StaticBatch layer={LAYERS.FRONT}>
      {BOXES.map((b) => {
        const c = center(b.min, b.max);
        return <B key={b.id} p={c.p} s={c.s} c={FRAME_C} metal={0.8} rough={0.3} />;
      })}
    </StaticBatch>
  );
}
