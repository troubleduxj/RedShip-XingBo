/* Cabin Zhou v2 - personal cabin for Zhou: bed/desk/locker lived-in, wrench keepsake, no screen walls. */
import { CREW_BY_ID } from '../../../crew.config';
import { PALETTE } from '../../../ship.config';
import { Label, labelWidth } from '../../decks/decor';
import { B, Cy, Sp, mat } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt } from '../../interior/props/parts';
import { WRENCH_GEO } from '../../interior/props/shaders';
import { V2 } from '../materials';

const ZHOU = 'cabin_zhou' as const;
const ZHOU_COLOR = '#F0B429';

export function CabinZhouV2() {
  const crew = CREW_BY_ID.zhou_shenxing;
  const bed = furnLocal(ZHOU, 'bed');
  const desk = furnLocal(ZHOU, 'desk');
  const locker = furnLocal(ZHOU, 'locker');
  const stool = furnLocal(ZHOU, 'stool');
  const f = roomFrame(ZHOU);
  const wall = backLocal(ZHOU, [f.x[0] + 0.2, f.x[1] - 0.2], [0.2, 2.6]);
  const [bx, , bz] = bed.pos;

  // Stool faces desk work center (mess atan2 pattern)
  const dx = stool.pos[0] - desk.pos[0];
  const dz = stool.pos[2] - desk.pos[2];
  const stoolYaw = Math.atan2(dx, dz);

  return (
    <group>
      <Struct>
        {/* Bed frame + mattress + amber crew trim */}
        <B p={[bx, 0.2, bz]} s={[bed.size[0], 0.4, bed.size[2]]} c={V2.metalDark} metal={0.55} rough={0.45} />
        <B p={[bx, 0.47, bz]} s={[bed.size[0] - 0.06, 0.14, bed.size[2] - 0.06]} c="#d8d0c0" rough={0.9} metal={0} />
        <B p={[bx + 0.2, 0.555, bz]} s={[1.4, 0.04, bed.size[2] - 0.02]} c={ZHOU_COLOR} e={ZHOU_COLOR} ei={0.35} rough={0.85} metal={0} />
        <B p={[bx - 0.75, 0.58, bz]} s={[0.36, 0.08, 0.55]} c="#efeae0" rough={0.9} metal={0} />

        {/* Desk */}
        <B p={[desk.pos[0], desk.size[1] / 2, desk.pos[2]]} s={desk.size} c={V2.woodAccent} metal={0.25} rough={0.55} />
        <B p={[desk.pos[0], desk.size[1] + 0.02, desk.pos[2]]} s={[desk.size[0] + 0.05, 0.03, desk.size[2] + 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        <Crt
          p={[desk.pos[0], desk.size[1] + 0.22, desk.pos[2]]}
          size={[0.28, 0.18]}
          rot={[0, desk.pos[0] > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}
          color={PALETTE.amber}
          intensity={1.2}
        />

        {/* Stool facing desk */}
        <group position={stool.pos} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, (stool.seatH! - 0.05) / 2, 0]} rad={0.04} h={stool.seatH! - 0.05} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.015, 0]} rad={stool.size[0] * 0.4} h={0.03} c={V2.metalDark} metal={0.8} rough={0.35} />
          <Cy p={[0, stool.seatH! - 0.03, 0]} rad={stool.size[0] / 2} h={0.06} c={V2.woodAccent} metal={0.2} rough={0.75} />
        </group>

        {/* Locker */}
        <B p={[locker.pos[0], locker.size[1] / 2, locker.pos[2]]} s={locker.size} c={V2.metalMid} metal={0.55} rough={0.45} />
        <B p={[locker.pos[0], 1.55, locker.pos[2] + locker.size[2] / 2 + 0.005]} s={[0.04, 0.2, 0.02]} c={V2.bolt} metal={0.9} rough={0.25} />

        {/* Flush porthole ring (no Screen viewport wall) */}
        <group position={[bx + 0.9, 1.7, wall + 0.03]}>
          <mesh material={mat(V2.metalLight, undefined, 1, 0.85, 0.28)}>
            <torusGeometry args={[0.26, 0.045, 8, 20]} />
          </mesh>
          <Cy p={[0, 0, -0.01]} rad={0.22} h={0.02} c={V2.glass} e={V2.glassEmissive} ei={0.7} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.15} />
        </group>

        {/* Wall amber strip lamp */}
        <B p={[bx - 0.95, 1.25, wall + 0.02]} s={[0.08, 0.28, 0.04]} c={V2.metalDark} metal={0.7} rough={0.4} />
        <B p={[bx - 0.95, 1.25, wall + 0.05]} s={[0.05, 0.2, 0.02]} c="#111" e={V2.amberWarm} ei={3.2} />

        {/* Cove strips — match bridge/mess brightness */}
        <B p={[0, Math.min(f.h - 0.12, 2.85), 0]} s={[3.0, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={3.0} />
        <B p={[0, 0.08, 0]} s={[2.6, 0.03, 0.05]} c={V2.amber} e={V2.amberWarm} ei={2.2} />
      </Struct>
      <Detail>
        {/* Zhou wrench keepsake on back wall */}
        <group position={[bx - 0.75, 1.3, wall + 0.03]} rotation={[0, 0, 0.35]}>
          <mesh geometry={WRENCH_GEO} material={mat('#9aa3ad', undefined, 1, 0.9, 0.45)} scale={[0.75, 0.75, 1]} />
          <B p={[0, 0.42, 0.01]} s={[0.04, 0.04, 0.04]} c={V2.metalDark} metal={0.8} rough={0.3} />
        </group>

        {/* Name plate on locker */}
        <group position={[locker.pos[0], 1.8, locker.pos[2] + locker.size[2] / 2 + 0.008]}>
          <B p={[0, 0, 0]} s={[labelWidth(crew.name, 0.09) + 0.06, 0.13, 0.016]} c="#14171c" metal={0.8} rough={0.3} />
          <Label label={crew.name} h={0.09} p={[0, 0, 0.009]} />
        </group>

        {/* Lived-in desk clutter */}
        <Cy p={[desk.pos[0], desk.size[1] + 0.05, desk.pos[2] + 0.25]} rad={0.035} h={0.08} c={V2.metalLight} metal={0.8} rough={0.3} />
        <B p={[desk.pos[0], desk.size[1] + 0.03, desk.pos[2] - 0.2]} s={[0.12, 0.02, 0.16]} c="#2a2f38" metal={0.4} rough={0.5} />
        <Sp p={[bx - 0.95, 1.25, wall + 0.08]} rad={0.03} c="#fff" e={V2.amberWarm} ei={3.5} />
      </Detail>
    </group>
  );
}
