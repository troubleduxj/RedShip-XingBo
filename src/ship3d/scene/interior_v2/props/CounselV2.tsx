/* Counsel v2 - briefing / talk bay: metal table + metal chairs (not wood office), rack, mess-tier cove. */
import { useMemo } from 'react';
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt } from '../../interior/props/parts';
import { V2 } from '../materials';

const SLOT_COLORS = ['#4a5560', '#3a4a5a', '#5a4a3a', '#3a5058', '#4a3a4a', '#455060'];

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.5; x <= x1 - 0.5; x += 1.0) {
    for (let z = z0 + 0.5; z <= z1 - 0.4; z += 1.0) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[0.92, 0.02, 0.92]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.36, 0.36] as const).flatMap((dx) =>
            ([-0.36, 0.36] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.028} h={0.016} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

export function CounselV2() {
  const tea = furnLocal('counsel', 'tea_table');
  const shelf = furnLocal('counsel', 'bookshelf');
  const chairs = [furnLocal('counsel', 'armchair_1'), furnLocal('counsel', 'armchair_2')];
  const f = roomFrame('counsel');
  const wallZ = backLocal('counsel', [-1.0, 1.0], [0.2, 2.4]);
  const spanX = f.x[1] - f.x[0] - 0.3;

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
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.5)} />
        <B p={[0, 1.3, wallZ + 0.03]} s={[spanX, 2.4, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.15, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {[-spanX / 2 + 0.15, 0, spanX / 2 - 0.15].map((x) => (
          <B key={x} p={[x, 1.35, wallZ + 0.06]} s={[0.06, 2.45, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.35, 2.55), wallZ + 0.16]} rad={0.04} h={spanX - 0.3} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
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
        <group position={[spanX / 2 - 0.4, 1.65, wallZ + 0.08]}>
          <B p={[0, 0, 0]} s={[0.55, 0.4, 0.05]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <Crt p={[0, 0, 0.04]} size={[0.4, 0.26]} color={PALETTE.medCyan} intensity={1.2} />
        </group>
        <group position={[-spanX / 2 + 0.4, 1.55, wallZ + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.26} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.18} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.2} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
        </group>
        <B p={[0, Math.min(f.h - 0.08, 2.85), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.2, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.2, 2.68), wallZ + 0.03]} s={[spanX - 0.3, 0.03, 0.04]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.0} />
        {([-0.6, 0.6] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.78), tea.pos[2]]} rad={0.11} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.7), tea.pos[2]]} rad={0.038} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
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
