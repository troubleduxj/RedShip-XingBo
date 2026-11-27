/* Engine control v2 —— 轮机控制舱：仪表台 / 管线全部来自 Blender GLB，这里补两条灯带。 */
import { B } from '../../decks/primitives';
import { roomFrame } from '../layout';
import { V2 } from '../materials';
import { Struct } from './common';
import { EngineControlGlb } from './EngineControlGlb';

export function EngineControlV2() {
  const f = roomFrame('engine_control');
  const spanX = f.x[1] - f.x[0] - 0.35;
  return (
    <group>
      <Struct>
        <EngineControlGlb />
        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
      </Struct>
    </group>
  );
}
