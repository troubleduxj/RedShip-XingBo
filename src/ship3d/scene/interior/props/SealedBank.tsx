/* Wall-spanning sealed cabinet bank: repeating door modules, viewports, status strips.
   Labels must already exist in the text atlas (R-01, SEALED, C-03, …). */
import { Label } from '../../decks/decor';
import { B } from '../../decks/primitives';
import { Detail, Struct } from './common';
import { V2 } from '../materials';

export type BankFace = 'z+' | 'z-' | 'x+' | 'x-';

const FACE_ROT: Record<BankFace, [number, number, number]> = {
  'z+': [0, 0, 0],
  'z-': [0, Math.PI, 0],
  'x+': [0, Math.PI / 2, 0],
  'x-': [0, -Math.PI / 2, 0],
};

/** Axis-aligned sealed cabinet run. `size` is the visual carcass; keep collision AABBs separate. */
export function SealedBank({
  pos,
  size,
  cols,
  rows = 1,
  labels = [],
  face = 'z+',
  accent = V2.light,
}: {
  pos: [number, number, number];
  size: [number, number, number];
  cols: number;
  rows?: number;
  labels?: readonly string[];
  face?: BankFace;
  accent?: string;
}) {
  const [sx, sy, sz] = size;
  const along = face.startsWith('x') ? sz : sx;
  const depth = face.startsWith('x') ? sx : sz;
  const n = Math.max(1, cols);
  const rcount = Math.max(1, rows);
  const doors: Array<{ i: number; j: number; u: number; v: number; label?: string }> = [];
  for (let j = 0; j < rcount; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      doors.push({
        i,
        j,
        u: -along / 2 + (along / n) * (i + 0.5),
        v: (sy * (j + 0.5)) / rcount,
        label: labels[k],
      });
    }
  }
  const cellW = along / n - 0.05;
  const cellH = sy / rcount - 0.12;

  return (
    <group position={pos}>
      <Struct>
        <B p={[0, sy / 2, 0]} s={size} c={V2.metalLight} metal={0.14} rough={0.76} />
        <B p={[0, 0.06, 0]} s={[sx + 0.06, 0.12, sz + 0.06]} c={V2.metalMid} metal={0.18} rough={0.72} />
        <B p={[0, sy - 0.04, 0]} s={[sx + 0.02, 0.08, sz + 0.02]} c={V2.metalMid} metal={0.16} rough={0.7} />
        <group rotation={FACE_ROT[face]}>
          {doors.map((d) => (
            <group key={`${d.i}-${d.j}`} position={[d.u, d.v, depth / 2 + 0.01]}>
              <B p={[0, 0, 0]} s={[cellW, cellH, 0.03]} c={V2.panel} metal={0.12} rough={0.74} />
              <B p={[0, 0.02, 0.016]} s={[cellW * 0.58, cellH * 0.42, 0.02]} c={V2.glass} metal={0.1} rough={0.2} e="#3d7a8c" ei={0.14} />
              <B p={[0, cellH * 0.38, 0.018]} s={[cellW * 0.7, 0.05, 0.016]} c="#14181c" metal={0.4} rough={0.4} />
              <B p={[cellW * 0.38, -0.04, 0.024]} s={[0.028, 0.16, 0.022]} c={V2.metalMid} metal={0.35} rough={0.45} />
              <B p={[cellW * 0.38, -0.04, 0.036]} s={[0.016, 0.07, 0.014]} c={V2.metalLight} metal={0.3} rough={0.5} />
              <B p={[0, cellH * 0.32, 0.02]} s={[cellW * 0.62, 0.01, 0.01]} c={accent} e={accent} ei={0.28} />
            </group>
          ))}
          <B p={[0, 0.1, depth / 2 + 0.016]} s={[along - 0.16, 0.014, 0.014]} c={V2.light} e={V2.light} ei={0.16} />
          <B p={[0, sy - 0.1, depth / 2 + 0.016]} s={[along - 0.2, 0.014, 0.014]} c={V2.light} e={V2.light} ei={0.18} />
        </group>
      </Struct>
      <Detail>
        <group rotation={FACE_ROT[face]}>
          {doors.map((d) =>
            d.label ? (
              <Label key={`${d.i}-${d.j}`} label={d.label} h={0.07} p={[d.u, d.v + cellH * 0.38, depth / 2 + 0.036]} />
            ) : null,
          )}
        </group>
      </Detail>
    </group>
  );
}

/** Light matte ceiling finish — must read as a solid plane even without real lights. */
const CEIL = '#b7bbb8';

export function ceilingY(h: number) {
  return Math.min(h - 0.12, 2.84);
}

/**
 * Full-room finished ceiling that extends PAST the door wall (`extendFront`)
 * so doorway cameras looking up hit a plate, not the cutaway hull void.
 */
export function FinishedCeiling({
  f,
  x0,
  x1,
  z0,
  z1,
  y,
  extendFront = 1.7,
  extendBack = 0.08,
  extendSide = 0.06,
  strips = 2,
  ei = 0.36,
}: {
  f?: { x: [number, number]; z: [number, number]; h: number };
  x0?: number;
  x1?: number;
  z0?: number;
  z1?: number;
  y?: number;
  extendFront?: number;
  extendBack?: number;
  extendSide?: number;
  strips?: number;
  ei?: number;
}) {
  const X0 = x0 ?? (f!.x[0] - extendSide);
  const X1 = x1 ?? (f!.x[1] + extendSide);
  const Z0 = z0 ?? (f!.z[0] - extendBack);
  const Z1 = z1 ?? (f!.z[1] + extendFront);
  const Y = y ?? ceilingY(f!.h);
  const cx = (X0 + X1) / 2;
  const cz = (Z0 + Z1) / 2;
  const sx = X1 - X0;
  const sz = Z1 - Z0;
  const coveY = Y - 0.072;
  const pad = 0.45;
  const coveLen = Math.max(1.2, sz - pad * 2);
  const xs =
    strips === 3
      ? ([-sx * 0.3, 0, sx * 0.3] as const)
      : strips === 1
        ? ([0] as const)
        : ([-sx * 0.22, sx * 0.22] as const);
  return (
    <group>
      <B p={[cx, Y, cz]} s={[sx, 0.16, sz]} c={CEIL} metal={0.04} rough={0.92} e={V2.light} ei={0.11} wall />
      {xs.map((x) => (
        <group key={x}>
          {/* 灯槽底板：与天花同色同自发光，只留灯带本身一条亮线。原先用 V2.panel 中灰，斜看时成了两条深色斜带 */}
          <B p={[cx + x, Y - 0.078, cz]} s={[0.18, 0.02, coveLen]} c={CEIL} metal={0.04} rough={0.92} e={V2.light} ei={0.11} />
          <B p={[cx + x, coveY, cz]} s={[0.09, 0.02, coveLen - 0.12]} c={V2.light} e={V2.light} ei={ei} />
        </group>
      ))}
      <B p={[cx, coveY, Z0 + pad + 0.15]} s={[Math.max(0.8, sx - pad * 2), 0.02, 0.07]} c={V2.light} e={V2.light} ei={ei * 0.85} />
      <B p={[cx, coveY, Z1 - pad - 0.15]} s={[Math.max(0.8, sx - pad * 2), 0.02, 0.07]} c={V2.light} e={V2.light} ei={ei * 0.85} />
    </group>
  );
}

/** @deprecated prefer FinishedCeiling — kept as a thin wrapper for older call sites. */
export function RoomCoves({
  spanX,
  spanZ,
  h,
  zc = 0,
}: {
  spanX: number;
  spanZ: number;
  h: number;
  zc?: number;
}) {
  return (
    <FinishedCeiling
      x0={-spanX / 2}
      x1={spanX / 2}
      z0={zc - spanZ / 2}
      z1={zc + spanZ / 2 + 1.6}
      y={ceilingY(h)}
      extendFront={0}
      extendBack={0}
      extendSide={0}
    />
  );
}

export function MatteDeck({
  x0,
  x1,
  z0,
  z1,
  inlay = true,
}: {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  inlay?: boolean;
}) {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const sx = x1 - x0;
  const sz = z1 - z0;
  return (
    <group>
      <B p={[cx, 0.012, cz]} s={[sx, 0.02, sz]} c={V2.floor} metal={0.04} rough={0.94} />
      {inlay && <B p={[cx, 0.023, cz]} s={[0.05, 0.006, Math.max(0.8, sz - 0.5)]} c={V2.whiteSoft} metal={0.05} rough={0.72} />}
    </group>
  );
}
