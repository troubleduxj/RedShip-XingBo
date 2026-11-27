/* Core v2 - fusion pit chamber: static reactor torus, catwalk, twin consoles, mess-tier cove. */
import { deckFloorY, INTERIOR, PALETTE } from '../../../ship.config';
import { Hazard } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Gauge, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';
import { CoreGlb } from './CoreGlb';

const USE_GLB = true;

const CORE = { R: 1.45, tube: 0.07, y: 2.7, ringOffset: 0.7 };

/** Static reactor - glowing torus + metal coils, no animated instances. */
function ReactorStatic() {
  return (
    <group position={[0, CORE.y, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[CORE.R, 0.34, 16, 48]} />
        <meshStandardMaterial color="#0a1820" metalness={0.2} roughness={0.35} emissive={PALETTE.thrusterBlue} emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[CORE.R * 0.62, 0.05, 8, 32]} />
        <meshStandardMaterial color="#111" metalness={0.5} roughness={0.4} emissive={PALETTE.thrusterBlue} emissiveIntensity={2.8} toneMapped={false} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i * Math.PI) / 3;
        return <B key={`n${i}`} p={[Math.sin(a) * CORE.R * 0.62, 0, Math.cos(a) * CORE.R * 0.62]} s={[0.16, 0.16, 0.16]} c="#111" e={PALETTE.thrusterBlue} ei={3.5} />;
      })}
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <mesh key={`c${i}`} position={[CORE.R * Math.sin(a), 0, CORE.R * Math.cos(a)]} rotation={[0, a + Math.PI / 2, 0]}>
            <torusGeometry args={[0.42, 0.08, 6, 12]} />
            <meshStandardMaterial color={V2.metalLight} metalness={0.85} roughness={0.28} />
          </mesh>
        );
      })}
      {([-CORE.ringOffset, CORE.ringOffset] as const).map((dy) => (
        <mesh key={dy} position={[0, dy, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[CORE.R, CORE.tube, 6, 48]} />
          <meshStandardMaterial color={V2.metalMid} metalness={0.85} roughness={0.3} />
        </mesh>
      ))}
      <Sp p={[0, 0, 0]} rad={0.35} c="#fff" e={PALETTE.thrusterBlue} ei={4.0} />
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[CORE.R * 0.35, CORE.R * 0.48, 24]} />
        <meshBasicMaterial color={V2.amber} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function CoreV2() {
  const f = roomFrame('core');
  const reactor = furnLocal('core', 'reactor');
  const bLocal = deckFloorY('B') - f.o[1];
  const cwZ = INTERIOR.coreCatwalkZ - f.o[2];
  const rail = INTERIOR.railing;
  const spanX = f.x[1] - f.x[0] - 0.4;

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <CoreGlb />
        </Struct>
      ) : (
        <>
      <Struct>
        {/* Pit deck ring + bolted catwalk plates on B level strip */}
        <group position={[reactor.pos[0], 0, reactor.pos[2]]}>
          <ReactorStatic />
          <Cy p={[0, 0.2, 0]} rad={1.9} h={0.4} c={V2.metalDark} metal={0.8} rough={0.35} seg8 />
          <Cy p={[0, 0.9, 0]} rad={0.48} h={1.0} c={V2.metalMid} metal={0.85} rough={0.3} />
          {[1, 3, 5, 7].map((i) => {
            const a = (i * Math.PI) / 4;
            return <B key={i} p={[Math.sin(a) * CORE.R, CORE.y + 1.6, Math.cos(a) * CORE.R]} s={[0.12, 2.2, 0.12]} c={V2.metalLight} metal={0.85} rough={0.28} />;
          })}
        </group>
        <mesh position={[reactor.pos[0], 0.02, reactor.pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.25, 2.4, 48]} />
          <meshBasicMaterial color={V2.amber} toneMapped={false} />
        </mesh>

        {/* Catwalk bolted plates along B walk */}
        {Array.from({ length: 8 }, (_, i) => {
          const x = -3.5 + i * 1.0;
          return (
            <group key={i} position={[x, bLocal + 0.01, cwZ - 0.35]}>
              <B p={[0, 0, 0]} s={[0.92, 0.02, 1.1]} c={V2.floor} metal={0.75} rough={0.42} />
              {([-0.35, 0.35] as const).flatMap((dx) =>
                ([-0.4, 0.4] as const).map((dz) => (
                  <Cy key={`${dx}${dz}`} p={[dx, 0.015, dz]} rad={0.028} h={0.016} c={V2.bolt} metal={0.9} rough={0.25} />
                )),
              )}
            </group>
          );
        })}

        {/* Amber safety rail */}
        <B p={[0, bLocal + rail.h, cwZ + 0.05]} s={[7.8, rail.post, rail.post]} c={V2.amber} e={V2.amberWarm} ei={1.8} metal={0.6} rough={0.4} />
        {Array.from({ length: 12 }, (_, i) => (
          <B key={i} p={[-3.85 + i * 0.7, bLocal + rail.h / 2, cwZ + 0.05]} s={[rail.post, rail.h, rail.post]} c={V2.metalMid} metal={0.85} rough={0.3} />
        ))}
        <B p={[0, bLocal + rail.h * 0.5, cwZ + 0.05]} s={[7.8, 0.03, 0.03]} c={V2.metalLight} metal={0.85} rough={0.28} />

        {/* Twin consoles on catwalk */}
        {(['console_l', 'console_r'] as const).map((id, k) => {
          const c = furnLocal('core', id);
          return (
            <group key={id} position={c.pos}>
              <B p={[0, c.size[1] / 2, 0]} s={c.size} c={V2.metalDark} metal={0.75} rough={0.35} />
              <B p={[0, c.size[1] + 0.02, 0]} s={[c.size[0] + 0.06, 0.04, c.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
              <Crt p={[0, 1.25, -0.05]} size={[c.size[0] - 0.35, 0.4]} rot={[-0.35, 0, 0]} color={k === 0 ? PALETTE.amber : PALETTE.crtGreen} intensity={1.4} />
              <B p={[0, c.size[1] + 0.05, c.size[2] / 2 - 0.08]} s={[c.size[0] - 0.25, 0.02, 0.05]} c="#111" e={V2.amberWarm} ei={2.6} />
            </group>
          );
        })}

        {/* Overhead conduit across pit */}
        <Cy p={[0, Math.min(f.h - 0.5, bLocal + 2.4), cwZ - 1.2]} rad={0.06} h={spanX - 1} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        <Cy p={[0, Math.min(f.h - 0.58, bLocal + 2.32), cwZ - 1.0]} rad={0.04} h={spanX - 1.2} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />

        {/* Mess-tier cove along catwalk / ceiling */}
        <B p={[0, Math.min(f.h - 0.15, bLocal + 2.85), cwZ]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, bLocal + 0.06, cwZ - 0.2]} s={[spanX - 0.5, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, bLocal + 0.06, cwZ + 0.35]} s={[spanX - 1, 0.03, 0.05]} c={PALETTE.thrusterBlue} e={PALETTE.thrusterBlue} ei={2.0} />
        {[-2.2, 2.2].map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.25, bLocal + 2.75), cwZ - 0.3]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.32, bLocal + 2.68), cwZ - 0.3]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        {(['console_l', 'console_r'] as const).map((id, k) => {
          const c = furnLocal('core', id);
          const front = c.size[2] / 2;
          return (
            <group key={id} position={c.pos}>
              <Toggles p={[0, c.size[1] + 0.02, front - 0.12]} n={6} step={0.18} lamp={V2.amber} />
              {([-0.4, 0.4] as const).map((x, j) => (
                <Gauge key={x} k={20 + k * 2 + j} r={0.14} p={[x, 0.6, front + 0.006]} />
              ))}
              <Hazard w={c.size[0]} h={0.06} p={[0, c.size[1] - 0.05, front + 0.003]} />
            </group>
          );
        })}
        <Sp p={[reactor.pos[0], CORE.y + 0.5, reactor.pos[2]]} rad={0.05} c="#fff" e={PALETTE.thrusterBlue} ei={3.5} />
      </Detail>
        </>
      )}
    </group>
  );
}
