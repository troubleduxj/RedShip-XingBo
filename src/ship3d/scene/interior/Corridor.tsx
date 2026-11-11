/* ============================================================
   廊道（世界坐标）：齐平导向带（门线上）、顶灯、门号地面贴片、门槛警示条（只铺地面）、
   廊道端墙、A 层尽头俯瞰舰桥的挑台 + 栏杆、B 层尽头的舰桥门隔墙。
   A 层廊道顶是船壳：顶灯挂在前脸端头包边的廊道侧（细件，与包边同一 x 带）；
   B / C 层顶灯挂在上层楼板底面、门线外侧（舱室机位近裁面之前，不入镜）。
   ============================================================ */
import { CORRIDOR, DECKS, DOOR_LINE_Z, INTERIOR, PALETTE, ROOM_FRONT_Z, SLAB_T, VIEW_DECKS, deckFloorY, type Vec3, type ViewDeck } from '../../ship.config';
import { Hazard, Label, panelBoxGeometry, panelMaterial } from '../decks/decor';
import { B } from '../decks/primitives';
import { balconyRails, corridorEndWalls, corridorOuterZ, frontCaps, signDefs } from './layout';
import { Detail, FRAME_C, STEEL, Struct } from './props/common';

const SIGNS = signDefs();
const ENDS = corridorEndWalls();
const RAILS = balconyRails();
const CAPS = frontCaps();

function boxOf(min: Vec3, max: Vec3): { p: Vec3; s: Vec3 } {
  return { p: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** B / C 层顶灯位置：门线外侧、上层楼板底面下 */
function lampSpots(deck: ViewDeck): Vec3[] {
  const C = INTERIOR.corridor;
  const [x0, x1] = CORRIDOR[deck].x;
  const y = DECKS[deck].y[1] - SLAB_T - C.lamp[1] / 2 - 0.01;
  const out: Vec3[] = [];
  for (let x = x0 + C.lampEvery / 2; x < x1; x += C.lampEvery) {
    const z = Math.min(DOOR_LINE_Z[deck] + 0.35, corridorOuterZ(deck, x) - 0.12);
    if (z > ROOM_FRONT_Z + 0.3) out.push([x, y, z]);
  }
  return out;
}

export function Corridor() {
  const L = INTERIOR.corridor;
  const R = INTERIOR.railing;
  const bal = INTERIOR.balcony;
  const ya = deckFloorY('A');
  const balOut = corridorOuterZ('A', bal.x[1]);
  const aCaps = CAPS.filter((c) => c.id && c.min[1] >= ya - 1e-6);
  return (
    <group>
      <Struct>
        {VIEW_DECKS.map((deck) => {
          const [x0, x1] = CORRIDOR[deck].x;
          const y0 = deckFloorY(deck);
          return (
            <group key={deck}>
              {/* Flush navigation band follows the doorway line without exposed grate flooring. */}
              <B p={[(x0 + x1) / 2, y0 + 0.005, DOOR_LINE_Z[deck]]} s={[x1 - x0 - 0.3, 0.012, L.stripW]} c="#303b42" metal={0.08} rough={0.88} />
              <B p={[(x0 + x1) / 2, y0 + 0.013, DOOR_LINE_Z[deck]]} s={[x1 - x0 - 0.45, 0.008, 0.035]} c="#8298a1" metal={0.05} rough={0.6} />
              {deck !== 'A' &&
                lampSpots(deck).map((p) => (
                  <group key={p[0]}>
                    <B p={[p[0], p[1] + 0.035, p[2]]} s={[L.lamp[0] + 0.08, 0.02, L.lamp[2] + 0.06]} c={FRAME_C} metal={0.8} rough={0.3} />
                    <B p={p} s={L.lamp} c="#edf5f5" e="#d8eff2" ei={1.35} />
                  </group>
                ))}
            </group>
          );
        })}
        {/* A 层顶灯：挂在端头包边廊道侧 */}
        {aCaps.map((c) => (
          <B key={c.id} p={[(c.min[0] + c.max[0]) / 2, c.max[1] - 0.25, ROOM_FRONT_Z + 0.05]} s={[0.14, 0.06, 0.08]} c="#edf5f5" e="#d8eff2" ei={1.35} />
        ))}
        {/* 门槛警示条（地面） */}
        {SIGNS.filter((s) => s.kind === 'threshold').map((s) => (
          <Hazard key={s.id} w={s.w} h={s.h} p={s.pos} r={s.rot} />
        ))}
        {/* 廊道端墙 / 舰桥门隔墙 */}
        {ENDS.map((e) => {
          const b = boxOf(e.min, e.max);
          const deck: ViewDeck = e.min[1] >= ya - 1e-6 ? 'A' : e.min[1] >= deckFloorY('B') - 1e-6 ? 'B' : 'C';
          return <mesh key={e.id} geometry={panelBoxGeometry(b.s[0], b.s[1], b.s[2])} material={panelMaterial(DECKS[deck].zone)} position={b.p} />;
        })}
        {/* A 层挑台：楼板 + 栏杆（立柱 + 扶手 + 中横杆） */}
        <B p={[(bal.x[0] + bal.x[1]) / 2, ya - SLAB_T / 2, (bal.z[0] + balOut) / 2]} s={[bal.x[1] - bal.x[0], SLAB_T, balOut - bal.z[0]]} c="#1c222c" metal={0.6} rough={0.55} />
        {RAILS.map((rl) => {
          const b = boxOf(rl.min, rl.max);
          const alongZ = b.s[2] > b.s[0];
          const span = alongZ ? b.s[2] : b.s[0];
          const n = Math.max(2, Math.round(span / R.every) + 1);
          return (
            <group key={rl.id}>
              <B p={[b.p[0], ya + R.h, b.p[2]]} s={alongZ ? [R.post, R.post, span] : [span, R.post, R.post]} c={PALETTE.amber} e={PALETTE.amber} ei={0.25} metal={0.6} rough={0.4} />
              <B p={[b.p[0], ya + R.h * 0.5, b.p[2]]} s={alongZ ? [0.03, 0.03, span] : [span, 0.03, 0.03]} c={STEEL} metal={0.8} rough={0.3} />
              {Array.from({ length: n }, (_, i) => {
                const t = -span / 2 + (span * i) / (n - 1);
                return <B key={i} p={alongZ ? [b.p[0], ya + R.h / 2, b.p[2] + t] : [b.p[0] + t, ya + R.h / 2, b.p[2]]} s={[R.post, R.h, R.post]} c={STEEL} metal={0.8} rough={0.3} />;
              })}
            </group>
          );
        })}
      </Struct>
      <Detail>
        {/* 门号（廊道地面贴片） */}
        {SIGNS.filter((s) => s.kind === 'doorNo').map((s) => (
          <Label key={s.id} label={s.label!} h={s.h} p={s.pos} r={s.rot} />
        ))}
      </Detail>
    </group>
  );
}
