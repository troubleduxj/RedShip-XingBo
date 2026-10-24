/* Counsel nook - talk bay nested inside medbay (not a standalone room). Metal chairs + table + rack; clinic body stays MedbayV2. */
import { useMemo } from 'react';
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

const SLOT_COLORS = ['#4a5560', '#3a4a5a', '#5a4a3a', '#3a5058', '#4a3a4a', '#455060'];

/** Compact facing-chairs corner for medbay starboard half. */
export function CounselNook() {
  const tea = furnLocal('medbay', 'tea_table');
  const shelf = furnLocal('medbay', 'bookshelf');
  const chairs = [furnLocal('medbay', 'armchair_1'), furnLocal('medbay', 'armchair_2')];
  // World x ≈ 21.05 soft bulkhead between clinic and talk bay → local
  const dividerX = 21.05 - roomFrame('medbay').o[0];

  const slots = useMemo(() => {
    const out: { x: number; y: number; w: number; h: number; c: string }[] = [];
    const len = shelf.size[0] - 0.2;
    [0.42, 1.12, 1.82].forEach((y, row) => {
      let x = -len / 2;
      let i = row * 7;
      while (x < len / 2 - 0.12) {
        const w = 0.05 + ((i * 37) % 7) * 0.012;
        const h = 0.2 + ((i * 53) % 5) * 0.03;
        if ((i * 13) % 11 !== 0) out.push({ x: x + w / 2, y: y + h / 2, w, h, c: SLOT_COLORS[(i * 5) % SLOT_COLORS.length] });
        x += w + 0.008;
        i++;
      }
    });
    return out;
  }, [shelf.size]);

  return (
    <group>
      <Struct>
        <Cy p={[tea.pos[0], 0.015, tea.pos[2]]} rad={1.05} h={0.02} c={V2.metalDark} metal={0.8} rough={0.4} />
        <group position={tea.pos}>
          <Cy p={[0, 0.02, 0]} rad={0.55} h={0.04} c={V2.metalDark} metal={0.8} rough={0.35} />
          <Cy p={[0, tea.size[1] / 2, 0]} rad={0.06} h={tea.size[1]} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, tea.size[1], 0]} rad={tea.size[0] / 2 + 0.08} h={0.05} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0, tea.size[1] + 0.04, 0]} s={[0.35, 0.02, 0.08]} c="#111" e={V2.amberWarm} ei={2.4} />
        </group>
        {chairs.map((c, k) => {
          const yaw = Math.atan2(c.pos[0] - tea.pos[0], c.pos[2] - tea.pos[2]);
          return (
            <group key={c.id} position={c.pos} rotation={[0, yaw, 0]}>
              <Cy p={[0, 0.22, 0]} rad={0.05} h={0.4} c={V2.metalMid} metal={0.85} rough={0.3} />
              <B p={[0, 0.48, 0]} s={[0.55, 0.08, 0.5]} c={V2.chairGrey} metal={0.3} rough={0.55} />
              <B p={[0, 0.85, -0.2]} s={[0.55, 0.55, 0.08]} c={V2.metalDark} metal={0.7} rough={0.4} />
              <B p={[-0.28, 0.65, 0]} s={[0.06, 0.35, 0.45]} c={V2.metalMid} metal={0.75} rough={0.35} />
              <B p={[0.28, 0.65, 0]} s={[0.06, 0.35, 0.45]} c={V2.metalMid} metal={0.75} rough={0.35} />
              <B p={[0, 0.52, 0]} s={[0.5, 0.02, 0.45]} c={k ? PALETTE.medCyan : V2.amber} e={k ? PALETTE.medCyan : V2.amberWarm} ei={0.5} />
            </group>
          );
        })}
        <group position={shelf.pos}>
          <B p={[0, shelf.size[1] / 2, 0]} s={shelf.size} c={V2.metalDark} metal={0.7} rough={0.35} />
          {[0.4, 1.1, 1.8].map((y) => (
            <B key={y} p={[0, y, shelf.size[2] / 2 + 0.01]} s={[shelf.size[0] - 0.08, 0.03, 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          ))}
          <B p={[0, shelf.size[1] - 0.1, shelf.size[2] / 2 + 0.02]} s={[shelf.size[0] - 0.2, 0.03, 0.03]} c="#111" e={PALETTE.medCyan} ei={2.2} />
        </group>
        <B p={[dividerX, 0.55, tea.pos[2]]} s={[0.06, 1.05, 1.4]} c={V2.metalMid} metal={0.75} rough={0.35} />
        <B p={[dividerX, 1.05, tea.pos[2]]} s={[0.04, 0.04, 1.2]} c={V2.amber} e={V2.amberWarm} ei={1.8} />
      </Struct>
      <Detail>
        {slots.map((b, i) => (
          <B key={i} p={[shelf.pos[0] + b.x, b.y, shelf.pos[2] + 0.12]} s={[b.w, b.h, 0.14]} c={b.c} rough={0.7} metal={0.35} />
        ))}
        <Cy p={[tea.pos[0], tea.size[1] + 0.1, tea.pos[2]]} rad={0.025} h={0.18} c={V2.metalLight} metal={0.85} rough={0.28} />
        <Sp p={[tea.pos[0], tea.size[1] + 0.22, tea.pos[2]]} rad={0.05} c="#fff" e={V2.amberWarm} ei={2.8} />
      </Detail>
    </group>
  );
}
