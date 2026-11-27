/* Workshop v2 —— 工坊：工作台 / 车床 / 零件墙全部来自 Blender GLB，这里补吊顶与灯带。 */
import { B } from '../../decks/primitives';
import { backLocal, roomFrame } from '../layout';
import { V2 } from '../materials';
import { Struct } from './common';
import { FinishedCeiling } from './SealedBank';
import { WorkshopGlb } from './WorkshopGlb';

export function WorkshopV2() {
  const f = roomFrame('workshop');
  const spanX = f.x[1] - f.x[0] - 0.35;
  const wallZ = backLocal('workshop', [-1.6, 1.6], [1.0, 2.8]);
  return (
    <group>
      <Struct>
        <WorkshopGlb />
        <FinishedCeiling f={f} extendFront={1.8} extendBack={0.08} strips={2} ei={0.34} />
        <B p={[0, Math.min(f.h - 0.22, 2.72), wallZ + 0.03]} s={[spanX - 0.4, 0.016, 0.03]} c={V2.light} e={V2.light} ei={0.18} />
      </Struct>
    </group>
  );
}
