/* Escape bay v2 —— 救生舱坞：舱体 / 发射轨全部来自 Blender GLB（escape_bay.glb）。 */
import { Struct } from './common';
import { EscapeBayGlb } from './EscapeBayGlb';

export function EscapeBayV2() {
  return (
    <group>
      <Struct>
        <EscapeBayGlb />
      </Struct>
    </group>
  );
}
