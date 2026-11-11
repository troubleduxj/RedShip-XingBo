/* ============================================================
   舱室外壳（P3，取代 P2 的 decks/RoomShell）：世界坐标，全部从 ship.config + layout 生成。
   - 贴船壳内衬：左舷后墙 + 天花 / 地角（roomSection 左舷与顶部边界沿 x 放样），panelMaterial(zone) 按弧长铺 uv
   - 横隔墙：舱室两端截面形状挤出（每舱各 0.1，相邻两舱合计 0.2）
   - 前脸 z = 4.9 只做门框与横隔墙端头包边；前脸门框在 FrontFace.tsx（LAYERS.FRONT，舱室镜头不画）
   - 地板贴片贴船壳收窄；顶角与踢脚采用齐平灯槽，舱室维护设备不再外露
   - 舱名牌挂在左舷后墙（按内衬倾角贴合，P4 起只在 part = 'name'，即 LAYERS.NAME：全景 / 楼层）；
     舱号牌贴横隔墙舱内侧面（detail 层，舱室 / 跟随镜头）；门号 / 门槛警示条是廊道地面贴片（Corridor）
   调试拾取：点内衬 → onPick（原 mesh 合批后隐藏但仍可被射线命中）。
   ============================================================ */
import type { ThreeEvent } from '@react-three/fiber';
import { useMemo } from 'react';
import { INTERIOR, ROOMS, SLAB_T, ZONE_STYLE, type RoomId, type Vec3 } from '../../ship.config';
import { Label, gratingGeometry, gratingMaterial, labelWidth, panelMaterial } from '../decks/decor';
import { B } from '../decks/primitives';
import { bulkheadGeometry, shellGeometry } from './geometry';
import { backWallZ, backWallZMax, bulkheads, doorFrames, isFrontDoor, shellOfRoom, signDefs } from './layout';
import { Detail, FRAME_C, NamePart, Struct } from './props/common';

type Pick = ((e: ThreeEvent<MouseEvent>) => void) | undefined;

const BULKHEADS = bulkheads();
const FRAMES = doorFrames();
const SIGNS = signDefs();

function boxCenter(min: Vec3, max: Vec3): { p: Vec3; s: Vec3 } {
  return { p: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

export function RoomShell({ id, onPick }: { id: RoomId; onPick?: Pick }) {
  const r = ROOMS[id];
  const zone = r.zone;
  const style = ZONE_STYLE[zone];
  const s = useMemo(() => shellOfRoom(r), [r]);
  const lining = shellGeometry(s, true);
  const walls = useMemo(() => BULKHEADS.filter((b) => b.room === id).map((b) => ({ b, g: bulkheadGeometry(b) })), [id]);
  const frames = FRAMES.filter((f) => f.room === id && !isFrontDoor(f));
  const code = SIGNS.find((x) => x.id === `code:${id}`)!;
  const [x0, x1] = s.x;
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const ceil = s.y[1];
  const ceilingBack = backWallZMax(s, [x0 + 0.1, x1 - 0.1], [ceil - 0.25, ceil - 0.05]);
  const coveZ = ceilingBack + 0.4;
  const vault = r.deck === 'V';
  const kickZ = backWallZ(s, cx, r.y[0] + 0.06);
  const codeW = labelWidth(code.label!, code.h);
  const plate = SIGNS.find((x) => x.id === `plate:${id}`)!;
  const PL = INTERIOR.plate;
  const plateW = labelWidth(plate.label!, PL.h);

  return (
    <group>
      <Struct>
        {/* 贴船壳内衬（拾取目标） */}
        <mesh geometry={lining} material={panelMaterial(zone)} onClick={onPick} />
        {walls.map(({ b, g }) => g && <mesh key={`${b.x}${b.dir}`} geometry={g} material={panelMaterial(zone)} onClick={onPick} />)}
        {/* 火种库地板（腹部装甲内，无楼板） */}
        {vault && <B p={[cx, r.y[0] - SLAB_T / 2, (s.z[0] + s.z[1]) / 2]} s={[w, SLAB_T, s.z[1] - s.z[0]]} c="#1c222c" metal={0.6} rough={0.55} />}
        {/* 舰桥门（x = 35 横隔壁，不朝镜头）门框；前脸端头包边 / 门框在 FrontFace（LAYERS.FRONT） */}
        {frames.flatMap((f) =>
          f.parts.map((pt) => {
            const b = boxCenter(pt.min, pt.max);
            return <B key={pt.id} p={b.p} s={b.s} c={FRAME_C} metal={0.8} rough={0.3} />;
          }),
        )}
        {/* 地板格栅 */}
        <mesh geometry={gratingGeometry(id)} material={gratingMaterial(zone)} />
        {/* Flush cove lighting and a narrow service reveal replace exposed pipework and cage lamps. */}
        <B p={[cx, r.y[0] + 0.06, kickZ + 0.03]} s={[w - 0.3, 0.1, 0.04]} c="#30393f" metal={0.2} rough={0.8} />
        <B p={[cx, ceil - 0.12, coveZ]} s={[Math.max(0.4, w - 0.6), 0.1, 0.34]} c="#465158" metal={0.18} rough={0.72} />
        <B p={[cx, ceil - 0.11, coveZ + 0.01]} s={[Math.max(0.4, w - 0.85), 0.035, 0.035]} c={style.strip} e={style.strip} ei={style.stripIntensity} metal={0.05} rough={0.5} />
        <B p={[cx, r.y[0] + 0.16, kickZ + 0.055]} s={[Math.max(0.4, w - 0.6), 0.025, 0.035]} c={style.strip} e={style.strip} ei={0.55} metal={0.05} rough={0.55} />
      </Struct>
      <Detail>
        {/* 舱号牌（「B·06」）：贴离 cams[0] 较远那片横隔墙的舱内侧面，底板 + 文字 */}
        <group position={plate.pos} rotation={plate.rot}>
          <B p={[0, 0, -0.012]} s={[plateW + 2 * PL.border, PL.h + 2 * PL.border, 0.02]} c="#14171c" metal={0.8} rough={0.3} />
          <Label label={plate.label!} h={PL.h} p={[0, 0, 0.002]} />
        </group>
      </Detail>
      <NamePart>
        {/* 舱名牌（「B·餐厅」）：左舷后墙，底板 + 文字（按内衬倾角）；LAYERS.NAME，只在全景 / 楼层显示 */}
        <group position={code.pos} rotation={code.rot}>
          <B p={[0, 0, -0.012]} s={[codeW + code.h * 0.5, code.h * 1.4, 0.02]} c="#14171c" metal={0.8} rough={0.3} />
          <Label label={code.label!} h={code.h} p={[0, 0, 0.002]} />
        </group>
      </NamePart>
    </group>
  );
}
