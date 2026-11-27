/* Food cold store v2 —— 冷藏货架 / 货箱全部来自 Blender GLB（cold_store.glb）。 */
import { Struct } from './common';
import { ColdStoreGlb } from './ColdStoreGlb';

export function ColdStoreV2() {
  return (
    <group>
      <Struct>
        <ColdStoreGlb />
      </Struct>
    </group>
  );
}
