/* Shared crew-cabin berth v2 - flush built-in sleep niche, vanity wall, ensuite alcove.
   Character diffs = accent trim + keepsake only (not residential furniture). */
import { useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { CREW_BY_ID } from '../../../crew.config';
import { CABIN_SPARE_DOOR, PALETTE, ROOMS, type RoomId } from '../../../ship.config';
import { CHEN_TAGS, Label, labelWidth } from '../../decks/decor';
import { B, Cy, Sp, mat, wallMat } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../layout';
import { Detail, Struct } from './common';
import { WRENCH_GEO } from './wrench';
import { V2 } from '../materials';
import { CrewCabinGlb } from './CabinGlb';
import { FinishedCeiling, ceilingY } from './SealedBank';



const STETHO_TUBE = (() => {
  const c = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.1, 0, 0.0),
    new THREE.Vector3(0.0, 0, 0.12),
    new THREE.Vector3(0.14, 0, 0.2),
    new THREE.Vector3(0.3, 0, 0.12),
  ]);
  return new THREE.TubeGeometry(c, 16, 0.012, 6, false);
})();

const FASCIA = '#b7bbb8';




function ZhouKeepsake({ bed, size }: { bed: [number, number, number]; size: [number, number, number] }) {
  const wallSide = Math.sign(bed[0] || 1);
  const wallX = bed[0] + wallSide * (size[0] / 2 - 0.16);
  const zHead = bed[2] - size[2] / 2 + 0.28;
  return (
    <group position={[wallX, 0.78, zHead]} rotation={[Math.PI / 2, 0, wallSide * 0.2]}>
      <mesh geometry={WRENCH_GEO} material={mat('#9aa3ad', undefined, 1, 0.9, 0.45)} scale={[0.4, 0.4, 0.55]} />
    </group>
  );
}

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
      <B p={[bed[0] + 0.35, 0.48, bed[2] + 0.15]} s={[0.42, 0.14, 0.55]} c="#3a4a3a" metal={0.15} rough={0.75} />
      <B p={[bed[0] + 0.35, 0.56, bed[2] + 0.15]} s={[0.43, 0.02, 0.56]} c="#2a3a2a" metal={0.2} rough={0.7} />
    </group>
  );
}

function LinKeepsake({
  locker,
  desk,
}: {
  locker: [number, number, number];
  desk: [number, number, number];
}) {
  const side = Math.sign(-locker[0] || 1);
  const shelf: [number, number, number] = [desk[0] - side * 0.02, 0.82, desk[2] + 0.42];
  return (
    <group>
      <group position={shelf}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mat('#8a8f98', undefined, 1, 0.6, 0.5)}>
          <torusGeometry args={[0.09, 0.011, 6, 16, Math.PI * 1.4]} />
        </mesh>
        <mesh geometry={STETHO_TUBE} material={mat('#3a4048', undefined, 1, 0.3, 0.7)} />
      </group>
      {[0, 1, 2].map((i) => (
        <B
          key={i}
          p={[shelf[0] + side * 0.02, shelf[1] + 0.02 + i * 0.04, shelf[2] - 0.18]}
          s={[0.2 - i * 0.02, 0.035, 0.16 - i * 0.02]}
          c={['#5a3030', '#2a4058', '#3a4a38'][i]}
          rough={0.85}
          metal={0.15}
          r={[0, i * 0.1, 0]}
        />
      ))}
      <MetalPlanter p={[locker[0] + side * 0.15, 0, locker[2] + 0.5]} s={0.9} leaf="#3d7a5a" />
    </group>
  );
}

function AliKeepsake({
  locker,
  wall,
}: {
  locker: [number, number, number];
  wall: number;
}) {
  return (
    <group>
      <B p={[0.15, 1.45, wall + 0.16]} s={[1.15, 0.04, 0.2]} c={V2.metalMid} metal={0.24} rough={0.6} />
      {([-0.38, 0, 0.38] as const).map((x) => (
        <MetalPlanter key={x} p={[0.15 + x, 1.47, wall + 0.16]} s={0.9} leaf="#5a9a3a" />
      ))}
      <B p={[0.15, 1.82, wall + 0.1]} s={[1.05, 0.025, 0.035]} c="#111" e="#7a9a40" ei={0.35} />
      <MetalPlanter p={[locker[0], 0, locker[2] + 0.55]} s={1.4} leaf="#4a8a3a" />
    </group>
  );
}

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

function SuKeepsake({ wall }: { wall: number }) {
  const charts: Array<[number, number, number, number]> = [
    [-0.15, 1.72, 0.42, 0.3],
    [0.4, 1.78, 0.38, 0.28],
    [0.85, 1.68, 0.44, 0.32],
    [0.2, 1.28, 0.36, 0.28],
    [0.7, 1.25, 0.4, 0.28],
  ];
  return (
    <group>
      {charts.map(([x, y, w, h], i) => (
        <StarChart key={i} p={[x, y, wall + 0.12]} w={w} h={h} seed={i + 11} />
      ))}
    </group>
  );
}

function ChenKeepsake({ wall }: { wall: number }) {
  return (
    <group>
      {CHEN_TAGS.map((tag, i) => {
        const x = -0.15 + (i % 3) * 0.46;
        const y = 1.15 + Math.floor(i / 3) * 0.32;
        return (
          <group key={tag} position={[x, y, wall + 0.16]}>
            <B p={[0, 0, 0]} s={[0.4, 0.27, 0.22]} c={V2.metalMid} metal={0.7} rough={0.4} />
            <B p={[0, 0.14, 0]} s={[0.42, 0.02, 0.24]} c={V2.metalLight} metal={0.85} rough={0.28} />
            <B p={[0, 0, 0.115]} s={[0.22, 0.09, 0.004]} c="#e8e4d8" rough={0.8} metal={0} />
            <Label label={tag} h={0.07} p={[0, 0, 0.12]} />
          </group>
        );
      })}
      <B p={[0.31, 0.96, wall + 0.16]} s={[1.35, 0.03, 0.26]} c={V2.metalLight} metal={0.85} rough={0.3} />
    </group>
  );
}

function CabinFinish({
  spanX,
  zBack,
  zFront,
  ceilY,
  accent,
  aftX0,
  aftX1,
  doorX,
}: {
  spanX: number;
  zBack: number;
  zFront: number;
  ceilY: number;
  accent: string;
  aftX0?: number;
  aftX1?: number;
  /** 舱门中心的局部 x（门墙内侧画一扇关着的门） */
  doorX?: number;
}) {
  const zc = (zBack + zFront) / 2;
  const zd = zFront - zBack;
  const soffitY = ceilingY(ceilY);
  return (
    <group>
      {/* Back-wall liner with a niche aligned to the cinematic spare door. */}
      {(() => {
        const x0 = -spanX / 2;
        const x1 = spanX / 2;
        const dx0 = CABIN_SPARE_DOOR.localX[0];
        const dx1 = CABIN_SPARE_DOOR.localX[1];
        const dy1 = CABIN_SPARE_DOOR.localY[1];
        const leftW = dx0 - x0;
        const rightW = x1 - dx1;
        const lintelH = Math.max(0.08, soffitY - dy1);
        const ribs = [-spanX / 2 + 0.22, -0.4, 0.4, spanX / 2 - 0.22].filter((x) => x < dx0 - 0.02 || x > dx1 + 0.02);
        return (
          <group>
            <B p={[(x0 + dx0) / 2, soffitY / 2, zBack + 0.05]} s={[leftW, soffitY, 0.1]} c={V2.metalLight} metal={0.1} rough={0.8} />
            <B p={[(dx1 + x1) / 2, soffitY / 2, zBack + 0.05]} s={[rightW, soffitY, 0.1]} c={V2.metalLight} metal={0.1} rough={0.8} />
            <B p={[(dx0 + dx1) / 2, dy1 + lintelH / 2, zBack + 0.05]} s={[dx1 - dx0, lintelH, 0.1]} c={V2.metalLight} metal={0.1} rough={0.8} />
            <B p={[(x0 + dx0) / 2, 0.08, zBack + 0.1]} s={[Math.max(0.05, leftW - 0.1), 0.1, 0.04]} c={V2.panel} metal={0.12} rough={0.76} />
            <B p={[(dx1 + x1) / 2, 0.08, zBack + 0.1]} s={[Math.max(0.05, rightW - 0.1), 0.1, 0.04]} c={V2.panel} metal={0.12} rough={0.76} />
            {ribs.map((x) => (
              <B key={x} p={[x, soffitY * 0.5, zBack + 0.1]} s={[0.018, soffitY - 0.16, 0.02]} c={V2.panel} metal={0.12} rough={0.76} />
            ))}
            <B p={[0, soffitY - 0.28, zBack + 0.11]} s={[spanX - 0.55, 0.012, 0.016]} c={V2.light} e={V2.light} ei={0.26} />
            <B p={[(x0 + dx0) / 2, 0.08, zBack + 0.11]} s={[Math.max(0.05, leftW - 0.25), 0.016, 0.016]} c={accent} metal={0.08} rough={0.65} />
            <B p={[(dx1 + x1) / 2, 0.08, zBack + 0.11]} s={[Math.max(0.05, rightW - 0.25), 0.016, 0.016]} c={accent} metal={0.08} rough={0.65} />
          </group>
        );
      })()}

      {aftX0 != null && aftX1 != null && aftX1 - aftX0 > 0.45 && (
        <group>
          <B p={[(aftX0 + aftX1) / 2, soffitY / 2, zBack + 0.1]} s={[aftX1 - aftX0, soffitY, 0.16]} c={FASCIA} metal={0.06} rough={0.88} />
          {([-0.28, 0.08, 0.4] as const).map((t) => {
            const x = (aftX0 + aftX1) / 2 + t * (aftX1 - aftX0);
            return (
              <group key={t}>
                <B p={[x, soffitY * 0.62, zBack + 0.18]} s={[(aftX1 - aftX0) * 0.28, soffitY * 0.58, 0.03]} c={V2.panel} metal={0.06} rough={0.86} />
                <B p={[x, soffitY * 0.62, zBack + 0.2]} s={[0.022, 0.12, 0.018]} c={V2.metalMid} metal={0.35} rough={0.48} />
              </group>
            );
          })}
          {([-0.22, 0.22] as const).flatMap((col) =>
            ([0.16, 0.38, 0.6] as const).map((row) => (
              <group key={`aftd-${col}-${row}`}>
                <B p={[(aftX0 + aftX1) / 2 + col * (aftX1 - aftX0) * 0.42, row, zBack + 0.18]} s={[(aftX1 - aftX0) * 0.36, 0.18, 0.03]} c={V2.panel} metal={0.06} rough={0.86} />
                <B p={[(aftX0 + aftX1) / 2 + col * (aftX1 - aftX0) * 0.42, row, zBack + 0.2]} s={[0.09, 0.024, 0.016]} c={V2.metalMid} metal={0.35} rough={0.45} />
              </group>
            )),
          )}
        </group>
      )}

      {/* Smooth matte floor over the industrial grate, plus a thin service inlay. */}
      <B p={[0, 0.012, zc]} s={[spanX - 0.08, 0.02, zd - 0.08]} c={V2.floor} metal={0.04} rough={0.94} />
      <B p={[0, 0.023, zc]} s={[0.045, 0.006, zd - 0.35]} c={V2.whiteSoft} metal={0.05} rough={0.72} />

      {/* 门墙内侧：单面墙板（朝舱内 −z，FrontSide），廊道一侧的镜头看到的是背面、被剔除，不挡剖面与跟随镜头。
          舱室镜头不画前脸门（LAYERS.FRONT），舱内机位回看门口时原来是一片舱外黑空。 */}
      <mesh position={[0, soffitY / 2, zFront + 0.02]} rotation={[0, Math.PI, 0]} material={wallMat(V2.whiteSoft, undefined, 1, 0.06, 0.86)}>
        <planeGeometry args={[spanX + 0.2, soffitY]} />
      </mesh>
      {doorX !== undefined && (
        <group position={[doorX, 0, zFront + 0.012]} rotation={[0, Math.PI, 0]}>
          <mesh position={[0, 1.02, 0]} material={mat(V2.metalMid, undefined, 1, 0.3, 0.55)}>
            <planeGeometry args={[1.0, 2.04]} />
          </mesh>
          <mesh position={[0, 1.45, -0.002]} material={mat(V2.glass, V2.glassEmissive, 0.35, 0.1, 0.2)}>
            <planeGeometry args={[0.34, 0.46]} />
          </mesh>
        </group>
      )}
      {/* Full finished ceiling extending past the door so doorway cameras hit a plate, not the cutaway void. */}
      <FinishedCeiling
        x0={-spanX / 2 - 0.1}
        x1={spanX / 2 + 0.1}
        z0={zBack - 0.08}
        z1={zFront + 1.75}
        y={soffitY}
        extendFront={0}
        extendBack={0}
        extendSide={0}
        strips={2}
        ei={0.38}
      />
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
    bedSize: [number, number, number];
    desk: [number, number, number];
    locker: [number, number, number];
    wall: number;
  }) => ReactNode;
}) {
  const cabWho =
    id === 'cabin_zhou'
      ? 'zhou_shenxing'
      : id === 'cabin_lu'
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
  const f = roomFrame(id);
  const wall = backLocal(id, [f.x[0] + 0.2, f.x[1] - 0.2], [0.2, 2.6]);
  const spanX = f.x[1] - f.x[0] - 0.16;
  const zBack = Math.min(wall, f.z[0] + 0.04);
  const zFront = f.z[1] - 0.04;
  const ceilY = f.h - 0.04;

  return (
    <group>
      <Struct>
        <CabinFinish
          spanX={spanX}
          zBack={zBack}
          zFront={zFront}
          ceilY={ceilY}
          accent={accent}
          aftX0={undefined}
          aftX1={undefined}
          doorX={ROOMS[id].door ? ROOMS[id].door.x - f.o[0] : undefined}
        />
        {<CrewCabinGlb id={id} accent={accent} />}
      </Struct>
      <Detail>
        {keepsake({ bed: bed.pos, bedSize: bed.size, desk: desk.pos, locker: locker.pos, wall })}
        <group position={[locker.pos[0], 1.85, locker.pos[2] + locker.size[2] / 2 + 0.02]}>
          <B p={[0, 0, 0]} s={[labelWidth(crew.name, 0.09) + 0.06, 0.13, 0.016]} c="#14171c" metal={0.85} rough={0.28} />
          <Label label={crew.name} h={0.09} p={[0, 0, 0.009]} />
        </group>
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
      keepsake={({ locker, desk }) => <LinKeepsake locker={locker} desk={desk} />}
    />
  );
}

export function CabinAliV2() {
  return (
    <CrewCabinBerth
      id="cabin_ali"
      accent={CREW_BY_ID.a_li.color}
      keepsake={({ locker, wall }) => <AliKeepsake locker={locker} wall={wall} />}
    />
  );
}

export function CabinSuV2() {
  return (
    <CrewCabinBerth
      id="cabin_su"
      accent={CREW_BY_ID.su_yan.color}
      keepsake={({ wall }) => <SuKeepsake wall={wall} />}
    />
  );
}

export function CabinChenV2() {
  return (
    <CrewCabinBerth
      id="cabin_chen"
      accent={CREW_BY_ID.chen_mo.color}
      keepsake={({ wall }) => <ChenKeepsake wall={wall} />}
    />
  );
}

export function CabinZhouV2() {
  return (
    <CrewCabinBerth
      id="cabin_zhou"
      accent={CREW_BY_ID.zhou_shenxing.color}
      keepsake={({ bed, bedSize }) => <ZhouKeepsake bed={bed} size={bedSize} />}
    />
  );
}
