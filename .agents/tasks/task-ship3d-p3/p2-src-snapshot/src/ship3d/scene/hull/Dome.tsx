/* D1 玻璃观星穹顶 + 经线肋条 + 顶端誓约信标（见 OathBeacon.tsx） */
import * as THREE from 'three';
import { DECKS, HULL, HULL_TOP_Y, PALETTE, SHIP_HEIGHT } from '../../ship.config';
import { StaticBatch } from '../batch/StaticBatch';
import { OathBeacon } from './OathBeacon';

export function Dome() {
  const r = HULL.radius * Math.cos(Math.PI / 8);
  const sy = DECKS.D1.height / r;

  return (
    <group position={[0, HULL_TOP_Y, 0]}>
      <group scale={[1, sy, 1]}>
        <mesh>
          <sphereGeometry args={[r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#9fc4e8" metalness={0.1} roughness={0.05} transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        {/* 肋条 + 底圈合批（透明罩不在其中） */}
        <StaticBatch>
          {/* 8 根经线肋条 = 4 道半圆 */}
          {[0, 1, 2, 3].map((k) => (
            <mesh key={k} rotation={[0, (k * Math.PI) / 4, 0]}>
              <torusGeometry args={[r, 0.12, 4, 24, Math.PI]} />
              <meshStandardMaterial color={PALETTE.steelLight} metalness={0.8} roughness={0.4} />
            </mesh>
          ))}
          {/* 底圈 */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[r, 0.22, 6, 8]} />
            <meshStandardMaterial color={HULL.bandColor} metalness={0.7} roughness={0.45} />
          </mesh>
        </StaticBatch>
      </group>
      {/* 誓约信标：原点 = 穹顶顶点 */}
      <group position={[0, SHIP_HEIGHT - HULL_TOP_Y, 0]}>
        <OathBeacon />
      </group>
    </group>
  );
}
