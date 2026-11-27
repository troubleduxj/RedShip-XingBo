/* Mess v2 —— 圆桌 + 六把椅、厨区全部来自 Blender GLB（KF06），这里只补建筑灯带。 */
import { B } from '../../decks/primitives';
import { V2 } from '../materials';
import { Struct } from './common';
import { MessGlb } from './MessGlb';

export function MessV2() {
  return (
    <group>
      <Struct>
        <MessGlb />
        {/* 只留建筑性灯槽；家具与厨区都在 glb 里 */}
        <B p={[0, 2.9, 0]} s={[5.5, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[5.0, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
      </Struct>
    </group>
  );
}
