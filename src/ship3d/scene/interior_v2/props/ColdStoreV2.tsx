/* Food cold store v2 — wall-spanning sealed refrigeration banks, status strips, insulated lockers. */
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { B } from '../../decks/primitives';
import { Label } from '../../decks/decor';
import { V2 } from '../materials';
import { FinishedCeiling, MatteDeck, SealedBank } from './SealedBank';
import { ColdStoreGlb } from './ColdStoreGlb';

const USE_GLB = true;

const AFT_LABELS = ['R-01', 'R-02', 'C-03', 'SEALED', 'A-01', 'A-02'] as const;
const SIDE_LABELS = ['SEED', 'ARCHIVE', 'LOCKED'] as const;

export function ColdStoreV2() {
  const port = furnLocal('cold_store', 'rack_port');
  const fwd = furnLocal('cold_store', 'rack_fwd');
  const crate = furnLocal('cold_store', 'crate');
  const f = roomFrame('cold_store');
  const wallZ = backLocal('cold_store', [f.x[0] + 0.2, f.x[1] - 0.2], [0.2, 2.6]);
  const x0 = f.x[0] + 0.08;
  const x1 = f.x[1] - 0.08;
  const frontZ = Math.max(port.pos[2] + port.size[2] / 2, fwd.pos[2] + fwd.size[2] / 2);
  const backZ = wallZ + 0.02;
  const bankZ = (frontZ + backZ) / 2;
  const bankD = Math.max(0.72, frontZ - backZ);
  const bankH = 2.35;
  const spanX = x1 - x0;
  const doorClear = f.z[1] - 0.2;
  const sideZ0 = frontZ + 0.08;
  const sideZ1 = doorClear;
  const sideZc = (sideZ0 + sideZ1) / 2;
  const sideZd = Math.max(0.8, sideZ1 - sideZ0);
  const sideD = 0.52;
  const zFloor0 = wallZ + 0.1;
  const zFloor1 = f.z[1] - 0.15;

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <ColdStoreGlb />
        </Struct>
      ) : (
        <>
      <Struct>
        <MatteDeck x0={x0} x1={x1} z0={zFloor0} z1={zFloor1} />
        <FinishedCeiling f={f} extendFront={1.8} extendBack={0.08} strips={2} ei={0.34} />
        {/* Thin side-wall liners so the long walls don't read as empty hull. */}
        <B p={[f.x[0] + 0.04, 1.45, (zFloor0 + zFloor1) / 2]} s={[0.08, 2.85, zFloor1 - zFloor0]} c={V2.metalLight} metal={0.1} rough={0.8} />
        <B p={[f.x[1] - 0.04, 1.45, (zFloor0 + zFloor1) / 2]} s={[0.08, 2.85, zFloor1 - zFloor0]} c={V2.metalLight} metal={0.1} rough={0.8} />
      </Struct>
      <SealedBank
        pos={[0, 0, bankZ]}
        size={[spanX, bankH, bankD]}
        cols={6}
        labels={AFT_LABELS}
        face="z+"
      />
      {sideZd > 0.6 && (
        <>
          <SealedBank
            pos={[f.x[0] + 0.04 + sideD / 2, 0, sideZc]}
            size={[sideD, 2.2, sideZd]}
            cols={3}
            labels={SIDE_LABELS}
            face="x+"
          />
          <SealedBank
            pos={[f.x[1] - 0.04 - sideD / 2, 0, sideZc]}
            size={[sideD, 2.2, sideZd]}
            cols={3}
            labels={['GENE', 'EMBRYO', 'SEALED']}
            face="x-"
          />
        </>
      )}
      <group>
        <Struct>
          <B p={[crate.pos[0], crate.size[1] / 2, crate.pos[2]]} s={[crate.size[0] + 0.06, crate.size[1], crate.size[2] + 0.06]} c={V2.metalLight} metal={0.12} rough={0.78} />
          {([-0.22, 0.22] as const).map((t) => (
            <group key={t}>
              <B p={[crate.pos[0] + t * crate.size[0] * 0.42, crate.size[1] * 0.52, crate.pos[2] + crate.size[2] / 2 + 0.02]} s={[crate.size[0] * 0.36, crate.size[1] - 0.16, 0.03]} c={V2.panel} metal={0.1} rough={0.8} />
              <B p={[crate.pos[0] + t * crate.size[0] * 0.42, crate.size[1] * 0.52, crate.pos[2] + crate.size[2] / 2 + 0.04]} s={[0.024, 0.12, 0.016]} c={V2.metalMid} metal={0.35} rough={0.45} />
            </group>
          ))}
          <B p={[crate.pos[0], crate.size[1] + 0.02, crate.pos[2]]} s={[crate.size[0] + 0.1, 0.04, crate.size[2] + 0.1]} c={V2.metalMid} metal={0.16} rough={0.72} />
          <B p={[crate.pos[0], crate.size[1] - 0.04, crate.pos[2]]} s={[crate.size[0] - 0.12, 0.014, crate.size[2] - 0.1]} c={V2.light} e={V2.light} ei={0.24} />
        </Struct>
        <Detail>
          <Label label="SEALED" h={0.07} p={[crate.pos[0], crate.size[1] * 0.62, crate.pos[2] + crate.size[2] / 2 + 0.05]} />
        </Detail>
      </group>
        </>
      )}
    </group>
  );
}
