/* Shared crew-cabin berth v2 - flush built-in sleep niche, vanity wall, ensuite alcove.
   Character diffs = accent trim + keepsake only (not residential furniture). */
import { useEffect, useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { CREW_BY_ID } from '../../../crew.config';
import { CABIN_SPARE_DOOR, PALETTE, type RoomId } from '../../../ship.config';
import { CHEN_TAGS, Label, labelWidth } from '../../decks/decor';
import { B, Cy, Sp, mat } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { WRENCH_GEO } from '../../interior/props/shaders';
import { V2 } from '../materials';
import { CrewCabinGlb } from './CabinGlb';
import { FinishedCeiling, ceilingY } from './SealedBank';

const USE_GLB = true;

const STETHO_TUBE = (() => {
  const c = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.1, 0, 0.0),
    new THREE.Vector3(0.0, 0, 0.12),
    new THREE.Vector3(0.14, 0, 0.2),
    new THREE.Vector3(0.3, 0, 0.12),
  ]);
  return new THREE.TubeGeometry(c, 16, 0.012, 6, false);
})();

const SHELL = '#8e9498';
const FASCIA = '#b7bbb8';
const INNER = '#c6bfb4';
const LINER = '#b4ada4';
const MATTRESS = '#9a9690';
const LINEN = '#c8c3bb';
const PILLOW = '#ddd8d0';

function roundRectPath(target: THREE.Shape | THREE.Path, w: number, h: number, r: number, hole: boolean) {
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw - 0.001, hh - 0.001);
  if (!hole) {
    target.moveTo(-hw + rad, -hh);
    target.lineTo(hw - rad, -hh);
    target.absarc(hw - rad, -hh + rad, rad, -Math.PI / 2, 0, false);
    target.lineTo(hw, hh - rad);
    target.absarc(hw - rad, hh - rad, rad, 0, Math.PI / 2, false);
    target.lineTo(-hw + rad, hh);
    target.absarc(-hw + rad, hh - rad, rad, Math.PI / 2, Math.PI, false);
    target.lineTo(-hw, -hh + rad);
    target.absarc(-hw + rad, -hh + rad, rad, Math.PI, Math.PI * 1.5, false);
  } else {
    target.moveTo(-hw + rad, -hh);
    target.absarc(-hw + rad, -hh + rad, rad, -Math.PI / 2, -Math.PI, true);
    target.lineTo(-hw, hh - rad);
    target.absarc(-hw + rad, hh - rad, rad, Math.PI, Math.PI / 2, true);
    target.lineTo(hw - rad, hh);
    target.absarc(hw - rad, hh - rad, rad, Math.PI / 2, 0, true);
    target.lineTo(hw, -hh + rad);
    target.absarc(hw - rad, -hh + rad, rad, 0, -Math.PI / 2, true);
  }
}

/** Flush fascia plate with a rounded-rect opening. Outer plate can be the full cabinet face. */
function CapsulePortal({
  width,
  height,
  radius,
  lip,
  depth,
  color,
  position,
  rotation,
  outerW,
  outerH,
  outerR,
}: {
  width: number;
  height: number;
  radius: number;
  lip: number;
  depth: number;
  color: string;
  position: [number, number, number];
  rotation?: [number, number, number];
  outerW?: number;
  outerH?: number;
  outerR?: number;
}) {
  const geo = useMemo(() => {
    const ow = outerW ?? width + lip * 2;
    const oh = outerH ?? height + lip * 2;
    const orad = outerR ?? Math.min(0.04, lip * 0.4);
    const shape = new THREE.Shape();
    roundRectPath(shape, ow, oh, orad, false);
    const hole = new THREE.Path();
    roundRectPath(hole, width, height, radius, true);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
      curveSegments: 16,
    });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
    return g;
  }, [width, height, radius, lip, depth, outerW, outerH, outerR]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={mat(color, undefined, 1, 0.08, 0.76)} position={position} rotation={rotation} />;
}

function CapsuleBerth({
  p,
  size,
  accent,
  sideWall,
  zBack,
  zFront,
  soffitY,
}: {
  p: [number, number, number];
  size: [number, number, number];
  accent: string;
  sideWall: number;
  zBack: number;
  zFront: number;
  soffitY: number;
}) {
  const [bx, , bz] = p;
  const [sx, , sz] = size;
  const wallSide = Math.sign(bx || 1);
  const wallX = bx + wallSide * (sx / 2 - 0.03);
  const aisleX = bx - wallSide * (sx / 2 - 0.015);
  const zHead = Math.min(bz - sz / 2, zBack + 0.06);
  const zFoot = bz + sz / 2 - 0.04;
  const fillX = (wallX + sideWall) / 2;
  const fillW = Math.max(0.08, Math.abs(sideWall - wallX) + 0.08);
  const cabinetZ0 = zBack + 0.02;
  const cabinetZ1 = zFoot + 0.02;
  const cabZc = (cabinetZ0 + cabinetZ1) / 2;
  const cabZd = cabinetZ1 - cabinetZ0;
  const nicheY0 = 0.15;
  const nicheH = 1.08;
  const nicheY1 = nicheY0 + nicheH;
  const openY = nicheY0 + nicheH / 2;
  const topY = Math.max(2.36, soffitY - 0.01);
  const closetY0 = nicheY1 + 0.03;
  const aisleOpenW = Math.min(sz - 0.28, cabZd - 0.22);
  const rad = 0.34;
  const fasciaDepth = 0.08;
  const fasciaRot: [number, number, number] = [0, wallSide > 0 ? -Math.PI / 2 : Math.PI / 2, 0];
  const fasciaH = topY - 0.04;
  const fasciaY = fasciaH / 2;
  // Continue a shallow flush cabinet from the foot of the berth toward the door, leaving the doorway clear.
  const fwdZ0 = cabinetZ1 + 0.01;
  const fwdZ1 = Math.min(zFront - 0.18, fwdZ0 + 1.55);
  const fwdZc = (fwdZ0 + fwdZ1) / 2;
  const fwdZd = Math.max(0, fwdZ1 - fwdZ0);
  const fwdDepth = 0.32;
  const fwdX = sideWall - wallSide * (fwdDepth / 2);

  return (
    <group>
      {/* Solid mass flush to the side and back walls, full height to the soffit. */}
      <B p={[fillX, topY / 2, cabZc]} s={[fillW, topY, cabZd]} c={SHELL} metal={0.1} rough={0.82} />
      <B p={[bx, topY / 2, (cabinetZ0 + zHead) / 2]} s={[sx + 0.02, topY, Math.max(0.12, zHead - cabinetZ0 + 0.08)]} c={SHELL} metal={0.1} rough={0.82} />
      <B p={[bx, (closetY0 + topY) / 2, cabZc]} s={[sx, topY - closetY0, cabZd]} c={SHELL} metal={0.1} rough={0.82} />
      <B p={[bx, nicheY0 / 2, cabZc]} s={[sx, nicheY0, cabZd]} c={V2.metalMid} metal={0.16} rough={0.74} />
      {/* Dark padded inner niche, set back from the aisle lip. */}
      <B p={[wallX - wallSide * 0.03, openY, bz]} s={[0.08, nicheH - 0.02, sz - 0.12]} c={INNER} metal={0.04} rough={0.9} />
      <B p={[bx + wallSide * 0.04, closetY0 + 0.02, bz]} s={[sx - 0.2, 0.06, sz - 0.22]} c={INNER} metal={0.04} rough={0.9} />
      <B p={[bx, openY, zHead + 0.05]} s={[sx - 0.14, nicheH, 0.14]} c={INNER} metal={0.04} rough={0.9} />
      <Cy p={[bx + wallSide * 0.02, 0.62, zHead + 0.16]} rad={0.1} h={sx - 0.34} c={INNER} metal={0.04} rough={0.9} r={[0, 0, Math.PI / 2]} />
      <Cy p={[wallX - wallSide * 0.1, openY, bz]} rad={0.08} h={sz - 0.28} c={INNER} metal={0.04} rough={0.9} r={[Math.PI / 2, 0, 0]} />

      {/* Full aisle fascia with a single rounded sleep opening — not a chunky frame on a box. */}
      <CapsulePortal
        width={aisleOpenW}
        height={nicheH}
        radius={rad}
        lip={0.07}
        depth={Math.max(fasciaDepth, 0.08)}
        color="#ddd9d3"
        outerW={aisleOpenW + 0.16}
        outerH={nicheH + 0.16}
        outerR={0.04}
        position={[aisleX, openY, cabZc]}
        rotation={fasciaRot}
      />
      <CapsulePortal
        width={sx - 0.22}
        height={nicheH}
        radius={rad}
        lip={0.06}
        depth={0.07}
        color="#ddd9d3"
        outerW={sx - 0.08}
        outerH={nicheH + 0.14}
        outerR={0.04}
        position={[bx, openY, zFoot]}
      />

      {/* Closet doors on the upper fascia, plus a slim drawer under the mattress lip. */}
      {([-0.33, 0, 0.33] as const).map((t) => (
        <group key={t}>
          <B
            p={[aisleX - wallSide * 0.03, (closetY0 + topY) / 2, cabZc + t * (cabZd * 0.3)]}
            s={[0.03, topY - closetY0 - 0.08, cabZd * 0.28]}
            c={V2.metalLight}
            metal={0.1}
            rough={0.8}
          />
          <B
            p={[aisleX - wallSide * 0.055, (closetY0 + topY) / 2, cabZc + t * (cabZd * 0.3)]}
            s={[0.018, 0.13, 0.026]}
            c={V2.metalMid}
            metal={0.38}
            rough={0.48}
          />
        </group>
      ))}
      {([-0.22, 0.22] as const).map((t) => (
        <group key={`foot-${t}`}>
          <B
            p={[bx + t * (sx * 0.36), (closetY0 + topY) / 2, zFoot + 0.02]}
            s={[sx * 0.3, topY - closetY0 - 0.08, 0.03]}
            c={V2.metalLight}
            metal={0.1}
            rough={0.8}
          />
          <B
            p={[bx + t * (sx * 0.36), (closetY0 + topY) / 2, zFoot + 0.04]}
            s={[0.026, 0.13, 0.018]}
            c={V2.metalMid}
            metal={0.38}
            rough={0.48}
          />
        </group>
      ))}
      <B p={[aisleX - wallSide * 0.03, (closetY0 + topY) / 2, cabZc]} s={[0.014, topY - closetY0 - 0.1, 0.012]} c={V2.panel} metal={0.12} rough={0.76} />
      {([-0.22, 0.22] as const).map((t) => (
        <B
          key={`d${t}`}
          p={[aisleX - wallSide * 0.03, 0.09, cabZc + t * (cabZd * 0.22)]}
          s={[0.03, 0.1, cabZd * 0.28]}
          c={V2.metalLight}
          metal={0.1}
          rough={0.8}
        />
      ))}

      {/* Single thicker mattress set back in the niche, plus a warm reading cove. */}
      <B p={[bx + wallSide * 0.08, 0.2, bz - 0.04]} s={[sx - 0.28, 0.1, sz - 0.32]} c={V2.metalMid} metal={0.08} rough={0.84} />
      <B p={[bx + wallSide * 0.08, 0.36, bz - 0.02]} s={[sx - 0.4, 0.16, sz - 0.42]} c={MATTRESS} metal={0.02} rough={0.94} />
      <B p={[bx + wallSide * 0.08, 0.46, bz - 0.02]} s={[sx - 0.46, 0.05, sz - 0.48]} c={LINEN} metal={0.02} rough={0.95} />
      <B p={[bx + wallSide * 0.08, 0.58, zHead + 0.34]} s={[sx * 0.48, 0.14, 0.34]} c={PILLOW} metal={0.02} rough={0.96} />
      <B p={[bx + wallSide * 0.08, 0.62, zHead + 0.32]} s={[sx * 0.36, 0.08, 0.2]} c={PILLOW} metal={0.02} rough={0.96} />
      <B p={[bx + wallSide * 0.04, closetY0 + 0.01, bz]} s={[sx - 0.42, 0.012, sz - 0.46]} c="#f3e4c8" e="#f3e4c8" ei={0.3} />
      <B p={[aisleX + wallSide * 0.08, nicheY1 - 0.03, bz]} s={[0.03, 0.014, aisleOpenW - 0.12]} c="#f3e4c8" e="#f3e4c8" ei={0.38} />
      <B p={[wallX, 0.17, bz]} s={[0.025, 0.016, sz - 0.28]} c={accent} metal={0.08} rough={0.62} />

      {/* Forward wall run: flush cabinet continuation, not leftover bare hull. */}
      {fwdZd > 0.2 && (
        <group>
          <B p={[fwdX, topY / 2, fwdZc]} s={[fwdDepth, topY, fwdZd]} c={SHELL} metal={0.1} rough={0.82} />
          {([-0.22, 0.22] as const).map((t) => (
            <B
              key={t}
              p={[fwdX - wallSide * (fwdDepth / 2 - 0.02), topY * 0.52, fwdZc + t * (fwdZd * 0.32)]}
              s={[0.03, topY * 0.82, fwdZd * 0.4]}
              c={V2.metalLight}
              metal={0.1}
              rough={0.8}
            />
          ))}
          <B
            p={[fwdX - wallSide * (fwdDepth / 2 - 0.035), topY * 0.52, fwdZc]}
            s={[0.02, 0.12, 0.028]}
            c={V2.metalMid}
            metal={0.38}
            rough={0.48}
          />
        </group>
      )}
    </group>
  );
}

function SideBuiltIn({
  desk,
  locker,
  wet,
  accent,
  soffitY,
  xWall,
  zBack,
  zFront,
}: {
  desk: { pos: [number, number, number]; size: [number, number, number] };
  locker: { pos: [number, number, number]; size: [number, number, number] };
  wet: { pos: [number, number, number]; size: [number, number, number] };
  accent: string;
  soffitY: number;
  xWall: number;
  zBack: number;
  zFront: number;
}) {
  const wall = Math.sign(xWall || desk.pos[0] || 1);
  const [dx, , dz] = desk.pos;
  const [sx, sy, sz] = desk.size;
  const [lx, , lz] = locker.pos;
  const [lsx, , lsz] = locker.size;
  const [wx, , wz] = wet.pos;
  const [, , wsz] = wet.size;

  const WALL = '#b3b7b5';
  const DOOR = '#d0d3d0';
  const H = soffitY;
  const runZ0 = zBack + 0.02;
  const runZ1 = zFront - 0.02;
  const runZc = (runZ0 + runZ1) / 2;
  const runZd = runZ1 - runZ0;

  // One aisle plane, pulled toward the hull so it never grows into the path.
  // Aligns with the locker face; wet AABB stays proud but is hidden behind this plane.
  const lockerAisle = lx - wall * (lsx / 2);
  const planeX = lockerAisle + wall * 0.02;
  const wallT = 0.14;
  const wallC = planeX + wall * (wallT / 2);
  const inner = planeX + wall * wallT;

  const alcoveZ0 = wz - wsz / 2 - 0.02;
  const alcoveZ1 = runZ1;
  const alcoveZc = (alcoveZ0 + alcoveZ1) / 2;
  const alcoveZd = alcoveZ1 - alcoveZ0;
  const innerX = (xWall - wall * 0.06 + inner) / 2;
  const innerW = Math.max(0.22, Math.abs(xWall - wall * 0.06 - inner));

  const workZ0 = lz + lsz / 2 - 0.02;
  const workZ1 = alcoveZ0;
  const workZc = (workZ0 + workZ1) / 2;
  const workZd = Math.max(0.8, workZ1 - workZ0);
  const topY = sy + 0.02;
  const nicheY0 = topY;
  const nicheY1 = Math.min(H - 0.7, 1.64);
  const deskAisle = dx - wall * (sx / 2);
  const lipX = deskAisle + wall * 0.01;
  const topBack = xWall - wall * 0.08;
  const topW = Math.max(0.36, Math.abs(lipX - topBack));
  const topXc = (lipX + topBack) / 2;
  const basinZ = workZc + workZd * 0.1;
  const basinX = lipX + wall * 0.12;

  const doorW = Math.min(0.62, alcoveZd * 0.44);
  const doorH = Math.min(2.04, H - 0.34);
  const thresh = 0.04;
  const doorZc = alcoveZc + 0.04;
  const doorYc = thresh + doorH / 2;
  const hingeZ = doorZc - doorW / 2;
  const ajar = -wall * ((32 * Math.PI) / 180);
  const jambL = (alcoveZ0 + (doorZc - doorW / 2)) / 2;
  const jambR = (doorZc + doorW / 2 + alcoveZ1) / 2;

  return (
    <group>
      {/* Hull-side backer, floor to soffit, back wall to door bulkhead. */}
      <B p={[xWall - wall * 0.05, H / 2, runZc]} s={[0.12, H, runZd]} c={WALL} metal={0.06} rough={0.88} />
      {/* Solid fill behind the locker + vanity so the fascia is one volume, not a thin slab. */}
      <B p={[innerX, H / 2, (runZ0 + alcoveZ0) / 2]} s={[innerW, H, alcoveZ0 - runZ0]} c={WALL} metal={0.06} rough={0.88} />
      {/* Bathroom enclosure stays behind the fascia. AABB unchanged. */}
      <B p={[innerX, 0.03, alcoveZc]} s={[innerW, 0.06, alcoveZd]} c={V2.metalMid} metal={0.18} rough={0.7} />
      <B p={[innerX, 0.05, alcoveZc]} s={[innerW - 0.08, 0.016, alcoveZd - 0.1]} c={V2.panel} metal={0.12} rough={0.7} />
      <B p={[innerX, H / 2, alcoveZ0 + 0.04]} s={[innerW, H, 0.08]} c={WALL} metal={0.06} rough={0.88} />
      <B p={[innerX, H / 2, alcoveZ1 - 0.04]} s={[innerW, H, 0.1]} c={WALL} metal={0.06} rough={0.88} />
      <B p={[innerX, H - 0.04, alcoveZc]} s={[innerW, 0.08, alcoveZd]} c={WALL} metal={0.06} rough={0.88} />
      <B p={[innerX, H - 0.09, alcoveZc]} s={[innerW - 0.16, 0.012, alcoveZd - 0.16]} c={V2.light} e={V2.light} ei={0.3} />

      {/* ===== ONE continuous aisle fascia: locker → vanity → door bulkhead ===== */}
      {/* Locker segment, full height. */}
      <B p={[wallC, H / 2, (runZ0 + workZ0) / 2]} s={[wallT, H, Math.max(0.2, workZ0 - runZ0)]} c={WALL} metal={0.05} rough={0.9} />
      {/* Vanity: wall below the worktop (drawer bank) and wall above the niche (upper cabinets). */}
      <B p={[wallC, nicheY0 / 2, workZc]} s={[wallT, nicheY0, workZd]} c={WALL} metal={0.05} rough={0.9} />
      <B p={[wallC, (nicheY1 + H) / 2, workZc]} s={[wallT, H - nicheY1, workZd]} c={WALL} metal={0.05} rough={0.9} />
      {/* Bathroom wall with a door opening — same material, no chrome frame. */}
      <B p={[wallC, thresh / 2, alcoveZc]} s={[wallT, thresh, alcoveZd]} c={WALL} metal={0.05} rough={0.9} />
      <B p={[wallC, (thresh + doorH + H) / 2, alcoveZc]} s={[wallT, Math.max(0.22, H - thresh - doorH), alcoveZd]} c={WALL} metal={0.05} rough={0.9} />
      <B p={[wallC, doorYc, jambL]} s={[wallT, doorH, Math.max(0.18, doorZc - doorW / 2 - alcoveZ0)]} c={WALL} metal={0.05} rough={0.9} />
      <B p={[wallC, doorYc, jambR]} s={[wallT, doorH, Math.max(0.18, alcoveZ1 - (doorZc + doorW / 2))]} c={WALL} metal={0.05} rough={0.9} />

      {/* Faint warm lip around the door reveal — not a metal frame. */}
      <B p={[planeX, thresh + 0.01, doorZc]} s={[0.016, 0.016, doorW + 0.04]} c={V2.light} e={V2.light} ei={0.2} />
      <B p={[planeX, thresh + doorH - 0.01, doorZc]} s={[0.016, 0.016, doorW + 0.04]} c={V2.light} e={V2.light} ei={0.2} />
      <B p={[planeX, doorYc, doorZc - doorW / 2]} s={[0.016, doorH, 0.016]} c={V2.light} e={V2.light} ei={0.18} />
      <B p={[planeX, doorYc, doorZc + doorW / 2]} s={[0.016, doorH, 0.016]} c={V2.light} e={V2.light} ei={0.18} />

      {/* Solid light-grey paneled leaf, ajar enough to glimpse toilet/shower. */}
      <group position={[planeX + wall * 0.025, doorYc, hingeZ]} rotation={[0, ajar, 0]}>
        <B p={[0, 0, doorW * 0.48]} s={[0.05, doorH - 0.03, doorW - 0.04]} c={DOOR} metal={0.03} rough={0.9} />
        <B p={[wall * 0.028, 0.04, doorW * 0.48]} s={[0.012, doorH * 0.72, doorW * 0.58]} c={V2.panel} metal={0.05} rough={0.88} />
        <B p={[wall * 0.034, 0.04, doorW * 0.48]} s={[0.01, doorH * 0.52, doorW * 0.38]} c={DOOR} metal={0.03} rough={0.9} />
        <B p={[wall * 0.04, 0.06, doorW * 0.8]} s={[0.02, 0.04, 0.02]} c={V2.metalMid} metal={0.4} rough={0.4} />
        <B p={[wall * 0.07, 0.06, doorW * 0.8]} s={[0.08, 0.018, 0.018]} c={V2.metalLight} metal={0.45} rough={0.35} />
      </group>

      {/* Wardrobe doors flush in the locker segment of the same wall. */}
      {([-0.22, 0.22] as const).map((t) => (
        <group key={`lk-${t}`}>
          <B
            p={[planeX, H * 0.52, lz + t * (lsz * 0.32)]}
            s={[0.03, H * 0.78, lsz * 0.4]}
            c={V2.panel}
            metal={0.06}
            rough={0.86}
          />
          <B
            p={[planeX - wall * 0.02, 1.22, lz + t * (lsz * 0.32)]}
            s={[0.018, 0.13, 0.024]}
            c={V2.metalMid}
            metal={0.35}
            rough={0.48}
          />
        </group>
      ))}
      <B p={[lx, H - 0.1, lz]} s={[lsx - 0.12, 0.01, lsz - 0.18]} c={accent} metal={0.08} rough={0.6} />
      <Cy p={[planeX - wall * 0.04, 1.72, lz]} rad={0.012} h={0.07} c={V2.metalMid} metal={0.4} rough={0.45} r={[0, 0, Math.PI / 2]} />
      <Cy p={[planeX - wall * 0.08, 1.72, lz]} rad={0.016} h={0.03} c={V2.metalMid} metal={0.4} rough={0.45} r={[0, 0, Math.PI / 2]} />

      {/* Substantial vanity cabinet: deep worktop cut into the wall, drawers, basin at the lip. */}
      <B p={[topXc, (topY - 0.035) / 2, workZc]} s={[topW - 0.04, topY - 0.035, workZd - 0.02]} c={WALL} metal={0.05} rough={0.9} />
      <B p={[topXc, topY + 0.01, workZc]} s={[topW, 0.07, workZd + 0.04]} c={V2.whiteSoft} metal={0.03} rough={0.9} />
      <B p={[lipX + wall * 0.01, topY - 0.03, workZc]} s={[0.04, 0.04, workZd + 0.02]} c={V2.whiteSoft} metal={0.03} rough={0.9} />
      {/* Stacked under-counter drawers with handles, two bays. */}
      {([-0.22, 0.22] as const).flatMap((col) =>
        ([0.16, 0.38, 0.6] as const).map((row) => (
          <group key={`dr-${col}-${row}`}>
            <B
              p={[planeX - wall * 0.015, row, workZc + col * workZd]}
              s={[0.04, 0.18, workZd * 0.38]}
              c={V2.panel}
              metal={0.06}
              rough={0.86}
            />
            <B
              p={[planeX - wall * 0.04, row, workZc + col * workZd]}
              s={[0.02, 0.026, 0.09]}
              c={V2.metalMid}
              metal={0.35}
              rough={0.45}
            />
          </group>
        )),
      )}
      {/* Basin, gooseneck and cup at the aisle lip — dark rim so they read on the white top. */}
      <Cy p={[basinX, topY + 0.028, basinZ]} rad={0.155} h={0.02} c={V2.metalMid} metal={0.35} rough={0.38} />
      <Cy p={[basinX, topY + 0.008, basinZ]} rad={0.12} h={0.045} c={V2.metalDark} metal={0.3} rough={0.4} />
      <Cy p={[basinX + wall * 0.1, topY + 0.2, basinZ]} rad={0.016} h={0.36} c={V2.metalMid} metal={0.45} rough={0.28} />
      <Cy p={[basinX + wall * 0.02, topY + 0.37, basinZ]} rad={0.014} h={0.18} c={V2.metalMid} metal={0.45} rough={0.28} r={[0, 0, Math.PI / 2]} />
      <Sp p={[basinX - wall * 0.01, topY + 0.37, basinZ]} rad={0.026} c={V2.metalLight} metal={0.5} rough={0.28} />
      <Cy p={[basinX, topY + 0.08, basinZ + 0.2]} rad={0.032} h={0.11} c={V2.metalLight} metal={0.28} rough={0.42} />
      {/* Lit splash + recessed cup shelf; upper cabinets hang on the same fascia. */}
      <B p={[inner - wall * 0.01, (topY + nicheY1) / 2, workZc]} s={[0.05, nicheY1 - topY - 0.04, workZd - 0.06]} c="#c5c2bc" metal={0.06} rough={0.86} />
      <B p={[inner - wall * 0.03, (topY + nicheY1) / 2 + 0.06, basinZ + 0.14]} s={[0.02, 0.38, 0.3]} c={V2.metalLight} metal={0.5} rough={0.18} e={V2.whiteSoft} ei={0.09} />
      <B p={[inner - wall * 0.06, nicheY1 - 0.16, basinZ - 0.2]} s={[0.1, 0.18, 0.18]} c={V2.panel} metal={0.1} rough={0.8} />
      <Cy p={[inner - wall * 0.1, nicheY1 - 0.2, basinZ - 0.2]} rad={0.032} h={0.09} c={V2.metalLight} metal={0.3} rough={0.4} />
      <B p={[(planeX + inner) / 2, (nicheY1 + H) / 2, workZc]} s={[Math.abs(planeX - inner) + 0.08, H - nicheY1, workZd - 0.04]} c={WALL} metal={0.05} rough={0.9} />
      {([-0.2, 0.2] as const).map((t) => (
        <group key={`up-${t}`}>
          <B
            p={[planeX - wall * 0.02, (nicheY1 + H) / 2, workZc + t * (workZd * 0.26)]}
            s={[0.05, H - nicheY1 - 0.08, workZd * 0.4]}
            c={V2.panel}
            metal={0.06}
            rough={0.86}
          />
          <B
            p={[planeX - wall * 0.05, (nicheY1 + H) / 2 - 0.1, workZc + t * (workZd * 0.26)]}
            s={[0.018, 0.1, 0.022]}
            c={V2.metalMid}
            metal={0.35}
            rough={0.48}
          />
        </group>
      ))}
      <B p={[planeX - wall * 0.02, nicheY1 + 0.015, workZc]} s={[0.06, 0.016, workZd * 0.86]} c="#f3e4c8" e="#f3e4c8" ei={0.4} />
      <B p={[lipX, topY + 0.02, workZ1 - 0.03]} s={[0.06, 0.01, 0.02]} c={accent} metal={0.08} rough={0.6} />

      {/* Toilet and shower stay inside the ensuite, glimpsed through the ajar door. */}
      <Cy p={[wx + wall * 0.04, 0.2, wz - wsz * 0.28]} rad={0.16} h={0.16} c={V2.whiteSoft} metal={0.05} rough={0.86} />
      <Cy p={[wx + wall * 0.04, 0.4, wz - wsz * 0.28]} rad={0.18} h={0.06} c={V2.whiteSoft} metal={0.05} rough={0.86} />
      <B p={[wx + wall * 0.14, 0.55, wz - wsz * 0.28]} s={[0.14, 0.38, 0.28]} c={V2.whiteSoft} metal={0.05} rough={0.84} />
      <B p={[wx + wall * 0.14, 0.78, wz - wsz * 0.28]} s={[0.1, 0.04, 0.2]} c={V2.metalMid} metal={0.3} rough={0.45} />
      <Cy p={[wx + wall * 0.2, 1.2, wz + wsz * 0.2]} rad={0.014} h={Math.max(1.6, H - 0.55)} c={V2.metalLight} metal={0.45} rough={0.32} />
      <Cy p={[wx + wall * 0.08, H - 0.28, wz + wsz * 0.2]} rad={0.08} h={0.04} c={V2.metalLight} metal={0.45} rough={0.32} r={[0, 0, Math.PI / 2]} />
      <Cy p={[wx + wall * 0.02, H - 0.3, wz + wsz * 0.2]} rad={0.07} h={0.03} c={V2.metalMid} metal={0.4} rough={0.35} />

      {/* Modest plate on the jamb, not a stall sign hanging in the aisle. */}
      <group position={[planeX - wall * 0.02, 1.58, doorZc - doorW / 2 - 0.12]} rotation={[0, wall > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
        <B p={[0, 0, 0]} s={[labelWidth('SHOWER', 0.055) + 0.04, 0.085, 0.012]} c="#14171c" metal={0.8} rough={0.3} />
        <Label label="SHOWER" h={0.055} p={[0, 0, 0.008]} />
      </group>
    </group>
  );
}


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
}: {
  spanX: number;
  zBack: number;
  zFront: number;
  ceilY: number;
  accent: string;
  aftX0?: number;
  aftX1?: number;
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
  const stool = furnLocal(id, 'stool');
  const wet = furnLocal(id, 'wetcell');
  const f = roomFrame(id);
  const wall = backLocal(id, [f.x[0] + 0.2, f.x[1] - 0.2], [0.2, 2.6]);
  const [bx] = bed.pos;
  const spanX = f.x[1] - f.x[0] - 0.16;
  const dx = stool.pos[0] - desk.pos[0];
  const dz = stool.pos[2] - desk.pos[2];
  const stoolYaw = Math.atan2(dx, dz);
  const wallSideCabin = Math.sign(bx || 1) > 0 ? f.x[1] - 0.04 : f.x[0] + 0.04;
  const xWall = Math.sign(desk.pos[0] || 1) > 0 ? f.x[1] - 0.04 : f.x[0] + 0.04;
  const zBack = Math.min(wall, f.z[0] + 0.04);
  const zFront = f.z[1] - 0.04;
  const ceilY = f.h - 0.04;
  const soffitY = ceilingY(ceilY);

  return (
    <group>
      <Struct>
        <CabinFinish
          spanX={spanX}
          zBack={zBack}
          zFront={zFront}
          ceilY={ceilY}
          accent={accent}
          aftX0={USE_GLB ? undefined : Math.min(bx - Math.sign(bx || 1) * (bed.size[0] / 2 - 0.02), locker.pos[0] - Math.sign(xWall || 1) * (locker.size[0] / 2)) + 0.08}
          aftX1={USE_GLB ? undefined : Math.max(bx - Math.sign(bx || 1) * (bed.size[0] / 2 - 0.02), locker.pos[0] - Math.sign(xWall || 1) * (locker.size[0] / 2)) - 0.08}
        />
        {USE_GLB ? (
          <CrewCabinGlb id={id} accent={accent} />
        ) : (
          <>
            <CapsuleBerth p={bed.pos} size={bed.size} accent={accent} sideWall={wallSideCabin} zBack={zBack} zFront={zFront} soffitY={soffitY} />
            <SideBuiltIn desk={desk} locker={locker} wet={wet} accent={accent} soffitY={soffitY} xWall={xWall} zBack={zBack} zFront={zFront} />
            <group position={stool.pos} rotation={[0, stoolYaw, 0]}>
              <Cy p={[0, (stool.seatH! - 0.05) / 2, 0]} rad={0.04} h={stool.seatH! - 0.05} c={V2.metalMid} metal={0.55} rough={0.42} />
              <Cy p={[0, 0.015, 0]} rad={stool.size[0] * 0.4} h={0.03} c={V2.metalDark} metal={0.5} rough={0.45} />
              <Cy p={[0, stool.seatH! - 0.015, 0]} rad={stool.size[0] * 0.48} h={0.05} c={V2.chairGrey} metal={0.08} rough={0.82} />
            </group>
          </>
        )}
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
