/* ============================================================
   舱室前脸（z = 4.9，朝剖面镜头一侧）：横隔墙端头包边 + 前脸门门框，单独一个 StaticBatch 根放在 LAYERS.FRONT。
   全景 / 楼层 / 跟随镜头（layers 含 FRONT）照常显示；舱室镜头（SHOT_LAYERS.room）不画——
   机位离前脸只有 3–4 m，门框门扇会横在画面中央（p3-review 第 1–3 条，用户选 1A）。
   门扇与武器库双锁灯在 Doors.tsx（同一层）；舰桥门（x = 35，不朝镜头）留在 RoomShell。
   ============================================================ */
import { LAYERS, type Vec3 } from '../../ship.config';
import { StaticBatch } from '../batch/StaticBatch';
import { B } from '../decks/primitives';
import { doorFrames, frontCaps, isFrontDoor } from './layout';
import { FRAME_C } from './props/common';

const BOXES = [...frontCaps(), ...doorFrames().filter(isFrontDoor).flatMap((f) => f.parts)];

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
