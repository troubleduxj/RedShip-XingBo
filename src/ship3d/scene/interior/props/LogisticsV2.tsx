/* Logistics v2 —— 后勤库 / 气闸：货架、EVA 服、终端全部来自 Blender GLB，这里补吊顶。 */
import { roomFrame } from '../layout';
import { Struct } from './common';
import { FinishedCeiling } from './SealedBank';
import { LogisticsGlb } from './LogisticsGlb';

export function LogisticsV2() {
  const f = roomFrame('logistics');
  return (
    <group>
      <Struct>
        <LogisticsGlb />
        <FinishedCeiling f={f} extendFront={1.8} extendBack={0.1} strips={2} ei={0.34} />
      </Struct>
    </group>
  );
}
