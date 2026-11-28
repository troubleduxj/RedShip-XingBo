/* Bridge v2 —— 驾驶席 / 战术岛 / 观星台全部来自 Blender GLB（bridge.glb），这里补吊顶与仪表灯。 */
import { INTERIOR, SLAB_T, deckFloorY } from '../../../ship.config';
import { Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../layout';
import { Detail, Struct } from './common';
import { V2 } from '../materials';
import { BridgeGlb } from './BridgeGlb';
import { FinishedCeiling } from './SealedBank';



export function BridgeV2() {
  const helm = furnLocal('bridge', 'helm_console');
  const helmAft = furnLocal('bridge', 'helm_console_aft');
  const f = roomFrame('bridge');
  const gal = INTERIOR.balcony;
  const o = f.o;
  const gy = deckFloorY('A') - o[1];

  return (
    <group>
      <Struct>
        <BridgeGlb />

        {/* Finished ceiling over the command floor, stopping short of the A-deck gallery and stair. */}
        <FinishedCeiling
          x0={f.x[0] - 0.1}
          x1={f.x[1] + 0.1}
          z0={f.z[0] - 0.2}
          z1={(gal.z[0] - o[2]) - 0.06}
          y={Math.min(gy - 0.24, 2.96)}
          extendFront={0}
          extendBack={0}
          extendSide={0}
          strips={3}
          ei={0.34}
        />
        {/* 回廊底面吊顶：回廊地板（bridge.glb 的 Floor，双面）底面与 A 层楼板底面同在 y 1.55，
            从舰桥仰视时两者抢深度，天花上一片撕裂状黑块。贴着楼板底面下 4 mm 封一块浅色吊顶。 */}
        <FinishedCeiling
          x0={gal.x[0] - o[0]}
          x1={gal.x[1] - o[0]}
          z0={(gal.z[0] - o[2]) - 0.06}
          z1={(gal.z[1] - o[2]) + 0.1}
          y={gy - SLAB_T - 0.084}
          extendFront={0}
          extendBack={0}
          extendSide={0}
          strips={1}
          ei={0.3}
        />
        {/* Upper plate over the gallery and toward the doorway camera, occluding the cutaway void. */}
        <FinishedCeiling
          x0={f.x[0] - 0.1}
          x1={f.x[1] + 0.1}
          z0={(gal.z[0] - o[2]) - 0.2}
          z1={(gal.z[1] - o[2]) + 1.6}
          y={gy + 2.55}
          extendFront={0}
          extendBack={0}
          extendSide={0}
          strips={2}
          ei={0.3}
        />
      </Struct>
      <Detail>
        {[-3.35, 3.35].flatMap((z) => [helmAft.pos[0], helm.pos[0]].map((x) => (
          <Sp key={`${x}-${z}`} p={[x + 0.22, 1.38, z]} rad={0.014} c={V2.light} e={V2.light} ei={0.2} />
        )))}
      </Detail>
    </group>
  );
}
