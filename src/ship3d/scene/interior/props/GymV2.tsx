/* Gym v2 —— 锻炼舱：器材全部来自 Blender GLB（gym.glb），这里只补建筑灯带。 */
import { B } from '../../decks/primitives';
import { roomFrame } from '../layout';
import { V2 } from '../materials';
import { Struct } from './common';
import { GymGlb } from './GymGlb';

export function GymV2() {
  const f = roomFrame('gym');
  const spanX = f.x[1] - f.x[0] - 0.35;
  return (
    <group>
      <Struct>
        <GymGlb />
        <B p={[0, Math.min(f.h - 0.1, 2.9), 0]} s={[spanX, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={2.6} />
      </Struct>
    </group>
  );
}
