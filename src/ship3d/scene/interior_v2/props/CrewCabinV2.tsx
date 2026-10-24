/* Shared crew-cabin berth v2 - CabinZhouV2 bar: bolted deck, metal bunk/desk, bulkhead, conduit, mess-tier cove.
   Character diffs = accent trim + keepsake only (not residential furniture). */
import { useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { CREW_BY_ID } from '../../../crew.config';
import { PALETTE, type RoomId } from '../../../ship.config';
import { CHEN_TAGS, Label, labelWidth } from '../../decks/decor';
import { B, Cy, Sp, mat } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';

const STETHO_TUBE = (() => {
  const c = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.1, 0, 0.0),
    new THREE.Vector3(0.0, 0, 0.12),
    new THREE.Vector3(0.14, 0, 0.2),
    new THREE.Vector3(0.3, 0, 0.12),
  ]);
  return new THREE.TubeGeometry(c, 16, 0.012, 6, false);
})();

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.55; x <= x1 - 0.55; x += 1.05) {
    for (let z = z0 + 0.55; z <= z1 - 0.4; z += 1.05) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[0.98, 0.02, 0.98]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.4, 0.4] as const).flatMap((dx) =>
            ([-0.4, 0.4] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.03} h={0.018} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

function MetalBunk({
  p,
  size,
  accent,
}: {
  p: [number, number, number];
  size: [number, number, number];
  accent: string;
}) {
  const [bx, , bz] = p;
  return (
    <group>
      <B p={[bx, 0.18, bz]} s={[size[0], 0.36, size[2]]} c={V2.metalDark} metal={0.8} rough={0.32} />
      <B p={[bx, 0.38, bz]} s={[size[0] + 0.04, 0.04, size[2] + 0.04]} c={V2.metalMid} metal={0.85} rough={0.28} />
      <B p={[bx, 0.48, bz]} s={[size[0] - 0.1, 0.1, size[2] - 0.1]} c={V2.chairGrey} metal={0.15} rough={0.7} />
      <B p={[bx + 0.15, 0.54, bz]} s={[1.35, 0.03, size[2] - 0.12]} c={accent} e={accent} ei={0.45} rough={0.7} metal={0.1} />
      <B p={[bx - size[0] / 2 + 0.04, 0.7, bz]} s={[0.06, 0.7, size[2] - 0.08]} c={V2.metalMid} metal={0.8} rough={0.3} />
      <B p={[bx - size[0] / 2 + 0.06, 0.95, bz]} s={[0.03, 0.08, size[2] - 0.2]} c="#111" e={V2.amberWarm} ei={2.6} />
      <B p={[bx + size[0] / 2 - 0.04, 0.55, bz]} s={[0.05, 0.35, size[2] - 0.1]} c={V2.metalLight} metal={0.85} rough={0.28} />
      {([-0.55, 0.55] as const).map((ox) => (
        <B key={ox} p={[bx + ox, 0.12, bz + size[2] / 2 + 0.01]} s={[0.7, 0.18, 0.04]} c={V2.metalDark} metal={0.75} rough={0.35} />
      ))}
      <B p={[bx - 0.7, 0.55, bz]} s={[0.28, 0.06, 0.42]} c={V2.panel} metal={0.4} rough={0.55} />
    </group>
  );
}

/** Small metal planter - hydro language, not ceramic residential pot. */
function MetalPlanter({ p, s = 1, leaf = '#4a8a3a' }: { p: [number, number, number]; s?: number; leaf?: string }) {
  return (
    <group position={p} scale={s}>
      <Cy p={[0, 0.06, 0]} rad={0.06} h={0.12} c={V2.metalMid} metal={0.75} rough={0.4} />
      <Cy p={[0, 0.13, 0]} rad={0.055} h={0.02} c={V2.metalDark} metal={0.7} rough={0.45} />
      <Sp p={[0, 0.2, 0]} rad={0.07} c={leaf} rough={0.85} metal={0.05} />
      <Sp p={[0.04, 0.24, 0.02]} rad={0.045} c={leaf} rough={0.85} metal={0.05} />
    </group>
  );
}

function LuKeepsake({
  bed,
  locker,
  wall,
}: {
  bed: [number, number, number];
  locker: [number, number, number];
  wall: number;
}) {
  const side = Math.sign(-locker[0] || 1);
  return (
    <group>
      <group position={[locker[0] + 0.55 * side, 1.45, wall + 0.08]}>
        <B p={[0, 0.08, 0]} s={[0.03, 0.08, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        <mesh position={[0, -0.02, 0.02]} material={mat(PALETTE.amber, undefined, 1, 0.85, 0.3)}>
          <torusGeometry args={[0.035, 0.008, 6, 12]} />
        </mesh>
        <B p={[0, -0.12, 0.02]} s={[0.025, 0.14, 0.008]} c="#c9a24a" metal={0.85} rough={0.3} />
        <B p={[0.05, -0.08, 0.02]} s={[0.06, 0.09, 0.006]} c={V2.emergencyRed} e={V2.emergencyRed} ei={0.5} />
      </group>
      {/* Military fold on metal bunk */}
      <B p={[bed[0] + 0.65, 0.6, bed[2]]} s={[0.42, 0.14, 0.55]} c="#3a4a3a" metal={0.15} rough={0.75} />
      <B p={[bed[0] + 0.65, 0.68, bed[2]]} s={[0.43, 0.02, 0.56]} c="#2a3a2a" metal={0.2} rough={0.7} />
    </group>
  );
}

function LinKeepsake({ desk }: { desk: [number, number, number] }) {
  return (
    <group>
      <group position={[desk[0], 0.8, desk[2] - 0.15]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mat('#8a8f98', undefined, 1, 0.6, 0.5)}>
          <torusGeometry args={[0.09, 0.011, 6, 16, Math.PI * 1.4]} />
        </mesh>
        <mesh geometry={STETHO_TUBE} material={mat('#3a4048', undefined, 1, 0.3, 0.7)} />
      </group>
      {[0, 1, 2].map((i) => (
        <B
          key={i}
          p={[desk[0], 0.8 + i * 0.04, desk[2] + 0.22]}
          s={[0.22 - i * 0.02, 0.035, 0.28 - i * 0.02]}
          c={['#5a3030', '#2a4058', '#3a4a38'][i]}
          rough={0.85}
          metal={0.15}
          r={[0, i * 0.1, 0]}
        />
      ))}
      <MetalPlanter p={[desk[0], 0.78, desk[2] - 0.38]} s={0.85} leaf="#3d7a5a" />
    </group>
  );
}

function AliKeepsake({
  bed,
  desk,
  locker,
  wall,
}: {
  bed: [number, number, number];
  desk: [number, number, number];
  locker: [number, number, number];
  wall: number;
}) {
  return (
    <group>
      {/* Single industrial grow shelf (not residential plant wall) */}
      <B p={[bed[0], 1.35, wall + 0.12]} s={[1.6, 0.04, 0.2]} c={V2.metalMid} metal={0.8} rough={0.3} />
      {([-0.55, 0, 0.55] as const).map((x) => (
        <MetalPlanter key={x} p={[bed[0] + x, 1.37, wall + 0.12]} s={0.9} leaf="#5a9a3a" />
      ))}
      <B p={[bed[0], 1.72, wall + 0.06]} s={[1.5, 0.03, 0.04]} c="#111" e="#a3e635" ei={2.2} />
      <MetalPlanter p={[locker[0], 0, locker[2] + 0.55]} s={1.4} leaf="#4a8a3a" />
      <MetalPlanter p={[desk[0], 0.78, desk[2] - 0.28]} s={0.9} leaf="#6aaa40" />
    </group>
  );
}


/** Compact nav charts - accent, not wallpaper. */
function StarChart({ p, w, h, seed }: { p: [number, number, number]; w: number; h: number; seed: number }) {
  const stars = useMemo(() => {
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 5 }, () => [(rnd() - 0.5) * w * 0.75, (rnd() - 0.5) * h * 0.75] as [number, number]);
  }, [seed, w, h]);
  return (
    <group position={p}>
      <B p={[0, 0, 0]} s={[w, h, 0.01]} c={V2.panel} metal={0.55} rough={0.4} e="#3a5080" ei={0.35} />
      {stars.map(([x, y], i) => (
        <B key={i} p={[x, y, 0.008]} s={[0.018, 0.018, 0.004]} c="#fff" e="#e8f6ff" ei={2} />
      ))}
      {stars.slice(1).map(([x, y], i) => {
        const [x0, y0] = stars[i];
        const len = Math.hypot(x - x0, y - y0);
        return (
          <B
            key={`l${i}`}
            p={[(x + x0) / 2, (y + y0) / 2, 0.006]}
            s={[len, 0.005, 0.003]}
            c="#8fb0e8"
            e="#8fb0e8"
            ei={0.9}
            r={[0, 0, Math.atan2(y - y0, x - x0)]}
          />
        );
      })}
    </group>
  );
}

function SuKeepsake({
  bed,
  desk,
  wall,
}: {
  bed: [number, number, number];
  desk: [number, number, number];
  wall: number;
}) {
  const charts: Array<[number, number, number, number]> = [
    [-0.85, 1.7, 0.42, 0.3],
    [-0.25, 1.78, 0.38, 0.28],
    [0.35, 1.68, 0.44, 0.32],
    [0.9, 1.75, 0.36, 0.28],
    [-0.55, 1.25, 0.4, 0.28],
  ];
  return (
    <group>
      {charts.map(([x, y, w, h], i) => (
        <StarChart key={i} p={[bed[0] + x, y, wall + 0.09]} w={w} h={h} seed={i + 11} />
      ))}
      {/* Cool metal desk lamp */}
      <group position={[desk[0], 0.78, desk[2] - 0.28]}>
        <Cy p={[0, 0.02, 0]} rad={0.07} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
        <Cy p={[0, 0.18, 0]} rad={0.012} h={0.32} c={V2.metalLight} metal={0.9} rough={0.25} />
        <Sp p={[0, 0.36, 0]} rad={0.055} c="#fff" e="#9fd8ff" ei={3.2} />
      </group>
    </group>
  );
}

function ChenKeepsake({ bed, wall }: { bed: [number, number, number]; wall: number }) {
  return (
    <group>
      {CHEN_TAGS.map((tag, i) => {
        const x = bed[0] - 0.75 + (i % 3) * 0.5;
        const y = 1.05 + Math.floor(i / 3) * 0.32;
        return (
          <group key={tag} position={[x, y, wall + 0.14]}>
            <B p={[0, 0, 0]} s={[0.44, 0.27, 0.28]} c={V2.metalMid} metal={0.7} rough={0.4} />
            <B p={[0, 0.14, 0]} s={[0.46, 0.02, 0.3]} c={V2.metalLight} metal={0.85} rough={0.28} />
            <B p={[0, 0, 0.145]} s={[0.22, 0.09, 0.004]} c="#e8e4d8" rough={0.8} metal={0} />
            <Label label={tag} h={0.07} p={[0, 0, 0.15]} />
          </group>
        );
      })}
      <B p={[bed[0] - 0.25, 0.96, wall + 0.14]} s={[1.5, 0.03, 0.32]} c={V2.metalLight} metal={0.85} rough={0.3} />
    </group>
  );
}

function CrewCabinBerth({
  id,
  accent,
  keepsake,
}: {
  id: RoomId;
  accent: string;
  keepsake: (ctx: {
    bed: [number, number, number];
    desk: [number, number, number];
    locker: [number, number, number];
    wall: number;
  }) => ReactNode;
}) {
  const cabWho =
    id === 'cabin_lu'
      ? 'lu_ye'
      : id === 'cabin_lin'
        ? 'lin_zhiwan'
        : id === 'cabin_ali'
          ? 'a_li'
          : id === 'cabin_su'
            ? 'su_yan'
            : id === 'cabin_chen'
              ? 'chen_mo'
              : null;
  if (!cabWho) throw new Error(`CrewCabinBerth: unsupported ${id}`);
  const crew = CREW_BY_ID[cabWho];
  const bed = furnLocal(id, 'bed');
  const desk = furnLocal(id, 'desk');
  const locker = furnLocal(id, 'locker');
  const stool = furnLocal(id, 'stool');
  const f = roomFrame(id);
  const wall = backLocal(id, [f.x[0] + 0.2, f.x[1] - 0.2], [0.2, 2.6]);
  const [bx, , bz] = bed.pos;
  const spanX = f.x[1] - f.x[0] - 0.35;
  const dx = stool.pos[0] - desk.pos[0];
  const dz = stool.pos[2] - desk.pos[2];
  const stoolYaw = Math.atan2(dx, dz);

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.6)} />

        <B p={[0, 1.35, wall + 0.04]} s={[spanX, 2.4, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wall + 0.05]} s={[spanX - 0.2, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {/* Accent kick strip - character color, thin */}
        <B p={[0, 0.18, wall + 0.06]} s={[spanX - 0.4, 0.03, 0.03]} c={accent} e={accent} ei={1.2} />
        {[-spanX / 2 + 0.15, -0.55, 0.55, spanX / 2 - 0.15].map((x) => (
          <B key={x} p={[x, 1.4, wall + 0.07]} s={[0.06, 2.5, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.35, 2.55), wall + 0.18]} rad={0.045} h={spanX - 0.4} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        <Cy p={[0, Math.min(f.h - 0.42, 2.48), wall + 0.28]} rad={0.03} h={spanX - 0.6} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        {[-1.0, 0, 1.0].map((x) => (
          <B key={`c${x}`} p={[x, Math.min(f.h - 0.38, 2.52), wall + 0.22]} s={[0.08, 0.1, 0.14]} c={V2.metalDark} metal={0.8} rough={0.3} />
        ))}

        <MetalBunk p={bed.pos} size={bed.size} accent={accent} />

        <group position={desk.pos}>
          <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, desk.size[1] + 0.02, 0]} s={[desk.size[0] + 0.06, 0.04, desk.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0, desk.size[1] / 2, desk.size[2] / 2 + 0.01]} s={[desk.size[0] - 0.1, desk.size[1] - 0.15, 0.02]} c={V2.panel} metal={0.5} rough={0.4} />
          <Crt
            p={[0, desk.size[1] + 0.24, 0]}
            size={[0.3, 0.2]}
            rot={[0, desk.pos[0] > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}
            color={accent}
            intensity={1.5}
          />
          <Toggles p={[0.02, desk.size[1] + 0.05, 0.28]} n={3} step={0.1} lamp={accent} />
          <B p={[0, desk.size[1] + 0.05, -0.28]} s={[desk.size[0] - 0.12, 0.02, 0.05]} c="#111" e={V2.amberWarm} ei={2.8} />
        </group>

        <group position={stool.pos} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, (stool.seatH! - 0.05) / 2, 0]} rad={0.045} h={stool.seatH! - 0.05} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.015, 0]} rad={stool.size[0] * 0.42} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
          <B p={[0, stool.seatH! - 0.02, 0]} s={[stool.size[0], 0.05, stool.size[0]]} c={V2.chairGrey} metal={0.25} rough={0.6} />
          <B p={[0, stool.seatH!, 0]} s={[stool.size[0] + 0.02, 0.02, stool.size[0] + 0.02]} c={V2.chairOrange} metal={0.2} rough={0.55} />
        </group>

        <group position={locker.pos}>
          <B p={[0, locker.size[1] / 2, 0]} s={locker.size} c={V2.metalMid} metal={0.7} rough={0.35} />
          <B p={[0, locker.size[1] / 2, locker.size[2] / 2 + 0.01]} s={[locker.size[0] - 0.08, locker.size[1] - 0.2, 0.02]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, locker.size[1] - 0.12, locker.size[2] / 2 + 0.02]} s={[locker.size[0] - 0.15, 0.04, 0.03]} c={accent} e={accent} ei={2.6} />
          <B p={[0, 1.55, locker.size[2] / 2 + 0.02]} s={[0.05, 0.22, 0.03]} c={V2.bolt} metal={0.9} rough={0.25} />
        </group>

        <group position={[bx + 0.85, 1.75, wall + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.36} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.28} h={0.035} c={V2.glass} e={V2.glassEmissive} ei={1.5} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i * Math.PI) / 4;
            return <Cy key={i} p={[Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.04]} rad={0.025} h={0.035} c={V2.bolt} metal={0.9} rough={0.25} r={[Math.PI / 2, 0, 0]} />;
          })}
        </group>

        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.2, 2.7), wall + 0.03]} s={[spanX - 0.4, 0.03, 0.04]} c={accent} e={accent} ei={2.4} />
        <B p={[0, 0.08, wall + 0.1]} s={[spanX - 0.5, 0.03, 0.05]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={1.8} />
        {[-0.7, 0.7].map((dxLamp) => (
          <group key={dxLamp} position={[bx + dxLamp, 0, bz]}>
            <Cy p={[0, Math.min(f.h - 0.15, 2.82), 0]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[0, Math.min(f.h - 0.22, 2.75), 0]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        {keepsake({ bed: bed.pos, desk: desk.pos, locker: locker.pos, wall })}
        <group position={[locker.pos[0], 1.85, locker.pos[2] + locker.size[2] / 2 + 0.01]}>
          <B p={[0, 0, 0]} s={[labelWidth(crew.name, 0.09) + 0.06, 0.13, 0.016]} c="#14171c" metal={0.85} rough={0.28} />
          <Label label={crew.name} h={0.09} p={[0, 0, 0.009]} />
        </group>
        <Sp p={[bx - 0.9, 1.0, wall + 0.12]} rad={0.028} c="#fff" e={V2.amberWarm} ei={3.2} />
      </Detail>
    </group>
  );
}

export function CabinLuV2() {
  return (
    <CrewCabinBerth
      id="cabin_lu"
      accent={CREW_BY_ID.lu_ye.color}
      keepsake={({ bed, locker, wall }) => <LuKeepsake bed={bed} locker={locker} wall={wall} />}
    />
  );
}

export function CabinLinV2() {
  return (
    <CrewCabinBerth
      id="cabin_lin"
      accent={CREW_BY_ID.lin_zhiwan.color}
      keepsake={({ desk }) => <LinKeepsake desk={desk} />}
    />
  );
}

export function CabinAliV2() {
  return (
    <CrewCabinBerth
      id="cabin_ali"
      accent={CREW_BY_ID.a_li.color}
      keepsake={({ bed, desk, locker, wall }) => <AliKeepsake bed={bed} desk={desk} locker={locker} wall={wall} />}
    />
  );
}

export function CabinSuV2() {
  return (
    <CrewCabinBerth
      id="cabin_su"
      accent={CREW_BY_ID.su_yan.color}
      keepsake={({ bed, desk, wall }) => <SuKeepsake bed={bed} desk={desk} wall={wall} />}
    />
  );
}

export function CabinChenV2() {
  return (
    <CrewCabinBerth
      id="cabin_chen"
      accent={CREW_BY_ID.chen_mo.color}
      keepsake={({ bed, wall }) => <ChenKeepsake bed={bed} wall={wall} />}
    />
  );
}
