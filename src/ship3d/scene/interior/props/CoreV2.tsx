/* Core v2 —— 聚变核心舱：反应堆 / 走道 / 双控制台全部来自 Blender GLB（core.glb）。 */
import { Struct } from './common';
import { CoreGlb } from './CoreGlb';

export function CoreV2() {
  return (
    <group>
      <Struct>
        <CoreGlb />
      </Struct>
    </group>
  );
}
