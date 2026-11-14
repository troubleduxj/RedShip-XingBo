/* Safety ladder — closed 0.8 m shaft on the bow side of the elevator well, door to the corridor, A–B–C only (vault stays locked). */
import { DECKS, INTERIOR, PALETTE, ROOM_FRONT_Z, VIEW_DECKS, deckFloorY } from '../../ship.config';
import { B, Cy } from '../decks/primitives';
import { Detail, FRAME_C, STEEL, Struct } from './props/common';

export function SafetyLadder() {
  const L = INTERIOR.safetyLadder;
  const [x0, x1] = L.x;
  const [z0, z1] = L.z;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  const yC = deckFloorY('C');
  const yATop = DECKS.A.y[1];
  const h = yATop - yC;
  const midY = (yC + yATop) / 2;
  const wall = 0.06;
  const rungs: number[] = [];
  for (let y = yC + 0.28; y < yATop - 0.2; y += 0.32) rungs.push(y);

  return (
    <group>
      <Struct>
        {/* Enclosure walls: port (inboard), aft (x=25.2), and a thin inner leaf at the corridor door wall. */}
        <B p={[cx, midY, z0 + wall / 2]} s={[w, h, wall]} c={FRAME_C} metal={0.7} rough={0.4} />
        <B p={[x0 + wall / 2, midY, cz]} s={[wall, h, d - wall * 2]} c={FRAME_C} metal={0.7} rough={0.4} />
        <B p={[x1 - wall / 2, midY, cz]} s={[wall, h, d - wall * 2]} c={FRAME_C} metal={0.7} rough={0.4} />
        {VIEW_DECKS.map((deck) => {
          const y = deckFloorY(deck);
          const doorH = 2.05;
          const doorW = Math.min(0.72, w - 0.16);
          const cy = y + doorH / 2;
          return (
            <group key={deck}>
              {/* Corridor door wall with opening */}
              <B p={[cx - doorW / 2 - (w - doorW) / 4, cy, z1 - wall / 2]} s={[(w - doorW) / 2, doorH, wall]} c={FRAME_C} metal={0.7} rough={0.4} />
              <B p={[cx + doorW / 2 + (w - doorW) / 4, cy, z1 - wall / 2]} s={[(w - doorW) / 2, doorH, wall]} c={FRAME_C} metal={0.7} rough={0.4} />
              <B p={[cx, y + doorH + (DECKS[deck].y[1] - y - doorH) / 2, z1 - wall / 2]} s={[w, DECKS[deck].y[1] - y - doorH, wall]} c={FRAME_C} metal={0.7} rough={0.4} />
              <B p={[cx, y + 0.04, z1 + 0.01]} s={[doorW, 0.02, 0.08]} c={PALETTE.amber} e={PALETTE.amber} ei={0.45} />
            </group>
          );
        })}
        {/* Rails + rungs, hugging the aft partition */}
        {[-0.18, 0.18].map((dx) => (
          <Cy key={dx} p={[cx + dx, midY, z0 + 0.16]} rad={0.025} h={h - 0.1} c={STEEL} metal={0.85} rough={0.3} />
        ))}
        {rungs.map((y) => (
          <B key={y} p={[cx, y, z0 + 0.16]} s={[0.36, 0.03, 0.04]} c={STEEL} metal={0.85} rough={0.3} />
        ))}
      </Struct>
      <Detail>
        {VIEW_DECKS.map((deck) => (
          <B key={deck} p={[cx, deckFloorY(deck) + 1.7, ROOM_FRONT_Z + 0.04]} s={[0.28, 0.08, 0.03]} c={PALETTE.amber} e={PALETTE.amber} ei={0.8} />
        ))}
      </Detail>
    </group>
  );
}
