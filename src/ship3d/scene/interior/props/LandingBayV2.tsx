/* Landing bay v2 —— 登陆艇坞：艇体 / 甲板标记全部来自 Blender GLB（landing_bay.glb）。 */
import { Struct } from './common';
import { LandingBayGlb } from './LandingBayGlb';

export function LandingBayV2() {
  return (
    <group>
      <Struct>
        <LandingBayGlb />
      </Struct>
    </group>
  );
}
