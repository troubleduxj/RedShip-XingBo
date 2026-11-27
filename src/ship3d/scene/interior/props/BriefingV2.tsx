/* Briefing v2 —— 值更休息 / 简报前厅：桌椅全部来自 Blender GLB（briefing.glb），这里补两条灯带。 */
import { B } from '../../decks/primitives';
import { roomFrame } from '../layout';
import { V2 } from '../materials';
import { Struct } from './common';
import { BriefingGlb } from './BriefingGlb';

export function BriefingV2() {
  const f = roomFrame('briefing');
  const spanX = f.x[1] - f.x[0] - 0.35;
  return (
    <group>
      <Struct>
        <BriefingGlb />
        <B p={[0, Math.min(f.h - 0.1, 2.9), 0]} s={[spanX, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={2.8} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
      </Struct>
    </group>
  );
}
