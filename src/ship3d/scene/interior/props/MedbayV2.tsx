/* Medbay v2 —— 两张诊疗床 / 疏导角 / 医护台全部来自 Blender GLB（medbay.glb），这里补房间硬装。 */
import { B } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../layout';
import { V2 } from '../materials';
import { Struct } from './common';
import { MedbayGlb } from './MedbayGlb';
import { FinishedCeiling, MatteDeck } from './SealedBank';

/** 诊疗床的地面标线（床体在 glb 里，这是画在地上的框） */
function BayMark({ p, size }: { p: [number, number, number]; size: [number, number, number] }) {
  const w = size[0] + 0.7;
  const d = size[2] + 0.55;
  const y = 0.016;
  return (
    <group position={[p[0], 0, p[2]]}>
      <B p={[0, y, d / 2]} s={[w, 0.01, 0.03]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      <B p={[0, y, -d / 2]} s={[w, 0.01, 0.03]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      <B p={[-w / 2, y, 0]} s={[0.03, 0.01, d]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      <B p={[w / 2, y, 0]} s={[0.03, 0.01, d]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
    </group>
  );
}

export function MedbayV2() {
  const bed = furnLocal('medbay', 'bed');
  const bedAux = furnLocal('medbay', 'bed_aux');
  const f = roomFrame('medbay');
  const wallZ = backLocal('medbay', [-2.55, 2.55], [0.2, 2.6]);
  const spanX = f.x[1] - f.x[0] - 0.35;
  const tea = furnLocal('medbay', 'tea_table');
  const dividerX = 19.25 - f.o[0];

  return (
    <group>
      <Struct>
        <MatteDeck x0={f.x[0] + 0.1} x1={f.x[1] - 0.1} z0={f.z[0] + 0.15} z1={f.z[1] - 0.1} />
        <FinishedCeiling f={f} extendFront={1.8} extendBack={0.1} strips={2} ei={0.32} />
        {/* Two long linear coves, matching the medbay still. */}
        {([-spanX * 0.18, spanX * 0.18] as const).map((x) => (
          <B key={x} p={[x, Math.min(f.h - 0.2, 2.76), (f.z[0] + f.z[1]) / 2]} s={[0.12, 0.02, Math.max(6.5, f.z[1] - f.z[0] - 0.6)]} c={V2.light} e={V2.light} ei={0.36} />
        ))}
        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX, 2.5, 0.08]} c={V2.metalLight} metal={0.08} rough={0.84} wall />
        <B p={[f.x[0] + 0.06, 1.4, (f.z[0] + f.z[1]) / 2]} s={[0.14, 2.75, f.z[1] - f.z[0] - 0.15]} c="#b8bbb8" metal={0.06} rough={0.88} wall />
        <B p={[f.x[1] - 0.06, 1.4, (f.z[0] + f.z[1]) / 2]} s={[0.14, 2.75, f.z[1] - f.z[0] - 0.15]} c="#b8bbb8" metal={0.06} rough={0.88} wall />
        {[-1.4, 0.4, 2.2].map((z) => (
          <group key={z}>
            <B p={[f.x[0] + 0.12, 1.5, z]} s={[0.06, 1.15, 1.05]} c={V2.panel} metal={0.08} rough={0.82} />
            <B p={[f.x[0] + 0.15, 1.5, z]} s={[0.02, 0.9, 0.82]} c="#c5cac8" e={V2.light} ei={0.07} metal={0.05} rough={0.4} />
          </group>
        ))}
        {/* Recessed equipment niches along the back wall. */}
        {[-1.6, 0, 1.6].map((x) => (
          <group key={x} position={[x, 1.35, wallZ + 0.06]}>
            <B p={[0, 0, 0]} s={[1.15, 1.15, 0.08]} c={V2.panel} metal={0.1} rough={0.76} />
            <B p={[0, 0, 0.03]} s={[0.92, 0.9, 0.02]} c="#b8bec2" e={V2.light} ei={0.08} metal={0.05} rough={0.35} />
          </group>
        ))}
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.2, 0.08, 0.05]} c={V2.panel} metal={0.12} rough={0.76} />

        {/* A clear two-person aisle from the entry, with painted deck marks. */}
        <B p={[-0.72, 0.014, 0]} s={[0.03, 0.01, 9.5]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
        <B p={[0.72, 0.014, 0]} s={[0.03, 0.01, 9.5]} c={V2.whiteSoft} metal={0.02} rough={0.7} />

        <MedbayGlb />
        <BayMark p={bed.pos} size={bed.size} />
        <BayMark p={bedAux.pos} size={bedAux.size} />
        {/* Divider only — chairs / tea table / bookshelf are already in the glb. */}
        <B p={[dividerX, 0.58, tea.pos[2]]} s={[0.08, 1.12, 1.05]} c={V2.metalMid} metal={0.2} rough={0.72} />
        <B p={[dividerX, 1.02, tea.pos[2]]} s={[0.035, 0.025, 0.88]} c={V2.light} e={V2.light} ei={0.22} />
      </Struct>
    </group>
  );
}
