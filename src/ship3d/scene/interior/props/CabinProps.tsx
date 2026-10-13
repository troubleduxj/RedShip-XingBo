/* ============================================================
   居住舱（6 间共用 CabinBase，舱内局部坐标）：床（船员色毯子）、小桌 + 个人终端 + 书桌凳（P4）、储物柜、
   后墙舷窗内侧框（星空屏）、床头钨丝灯、舱主小门牌（储物柜门上）；每人一份不同的个人信物
   （世界坐标与 ship.config 的 cabinKeepsake 一致，居住舱 detail 机位看向它）：
   - 老周：床头挂一把磨穿纹路的合金扳手，其余极简
   - 陆野：墙钩上的封锁闸物理钥匙、军营式方块叠被
   - 林知晚：褪色听诊器、一摞书、一盆小盆栽
   - 阿荔：满舱植物 + 补光灯条
   - 苏砚：墙上贴满手绘星图（程序化线稿贴片）、冷色台灯
   - 陈默：整齐的编号收纳箱 + 标签
   ============================================================ */
import { useMemo } from 'react';
import * as THREE from 'three';
import { CREW_BY_ID } from '../../../crew.config';
import { CABINS, PALETTE, type CrewId, type RoomId, type Vec3 } from '../../../ship.config';
import { CHEN_TAGS, Label, WallLamp, labelWidth } from '../../decks/decor';
import { B, Cy, Sp, mat } from '../../decks/primitives';
import { Screen } from '../../decks/Screen';
import { backLocal, furnLocal, roomFrame } from '../layout';
import { CHROME, Detail, STEEL, Struct, WARM } from './common';
import { Stool } from './parts';
import { WRENCH_GEO } from './shaders';

const STETHO_TUBE = (() => {
  const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.1, 0, 0.0), new THREE.Vector3(0.0, 0, 0.12), new THREE.Vector3(0.14, 0, 0.2), new THREE.Vector3(0.3, 0, 0.12)]);
  return new THREE.TubeGeometry(c, 16, 0.012, 6, false);
})();

/** 苏砚的手绘星图：每张 = 深蓝纸 + 星点 + 连线（确定性） */
function StarChart({ p, w, h, seed }: { p: Vec3; w: number; h: number; seed: number }) {
  const stars = useMemo(() => {
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 6 }, () => [(rnd() - 0.5) * w * 0.8, (rnd() - 0.5) * h * 0.8] as [number, number]);
  }, [seed, w, h]);
  return (
    <group position={p}>
      <B p={[0, 0, 0]} s={[w, h, 0.008]} c="#1b2a4a" e="#5a7ab8" ei={0.25} />
      {stars.map(([x, y], i) => (
        <B key={i} p={[x, y, 0.006]} s={[0.022, 0.022, 0.004]} c="#fff" e="#e8f6ff" ei={2} />
      ))}
      {stars.slice(1).map(([x, y], i) => {
        const [x0, y0] = stars[i];
        const len = Math.hypot(x - x0, y - y0);
        return <B key={`l${i}`} p={[(x + x0) / 2, (y + y0) / 2, 0.005]} s={[len, 0.006, 0.003]} c="#8fb0e8" e="#8fb0e8" ei={0.8} r={[0, 0, Math.atan2(y - y0, x - x0)]} />;
      })}
    </group>
  );
}

function Plant({ p, s = 1 }: { p: Vec3; s?: number }) {
  return (
    <group position={p} scale={s}>
      <Cy p={[0, 0.07, 0]} rad={0.07} h={0.14} c="#a0522d" metal={0.1} rough={0.9} />
      <Sp p={[0, 0.2, 0]} rad={0.1} c="#3d7a1f" e={PALETTE.hydroGreen} ei={0.4} />
      <Sp p={[0.06, 0.27, 0.02]} rad={0.07} c="#4a8a2a" e={PALETTE.hydroGreen} ei={0.4} />
    </group>
  );
}

/** 个人信物（局部坐标：bed / desk / locker 为家具底面中心，wall = 后墙 z） */
function Keepsakes({ who, bed, desk, locker, wall }: { who: CrewId; bed: Vec3; desk: Vec3; locker: Vec3; wall: number }) {
  const top = 0.6;
  switch (who) {
    case 'zhou_shenxing':
      return (
        <group position={[bed[0] - 0.75, 1.3, wall + 0.03]} rotation={[0, 0, 0.35]}>
          <mesh geometry={WRENCH_GEO} material={mat('#9aa3ad', undefined, 1, 0.9, 0.45)} scale={[0.75, 0.75, 1]} />
          <B p={[0, 0.42, 0.01]} s={[0.04, 0.04, 0.04]} c="#2a2f38" metal={0.8} rough={0.3} />
        </group>
      );
    case 'lu_ye':
      return (
        <group>
          {/* 墙钩 + 封锁闸物理钥匙（红挂牌） */}
          <group position={[locker[0] + 0.55 * Math.sign(-locker[0] || 1), 1.45, wall + 0.03]}>
            <B p={[0, 0.08, 0]} s={[0.03, 0.08, 0.05]} c={STEEL} metal={0.8} rough={0.3} />
            <mesh position={[0, -0.02, 0.02]} material={mat(PALETTE.amber, undefined, 1, 0.85, 0.3)}>
              <torusGeometry args={[0.035, 0.008, 6, 12]} />
            </mesh>
            <B p={[0, -0.12, 0.02]} s={[0.025, 0.14, 0.008]} c="#c9a24a" metal={0.85} rough={0.3} />
            <B p={[0.05, -0.08, 0.02]} s={[0.06, 0.09, 0.006]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.4} />
          </group>
          {/* 军营式方块叠被 */}
          <B p={[bed[0] + 0.65, top + 0.09, bed[2]]} s={[0.42, 0.16, 0.6]} c="#4a5a3a" rough={0.95} metal={0} />
          <B p={[bed[0] + 0.65, top + 0.175, bed[2]]} s={[0.43, 0.01, 0.61]} c="#3a4a2a" rough={0.95} metal={0} />
        </group>
      );
    case 'lin_zhiwan':
      return (
        <group>
          <group position={[desk[0], 0.77, desk[2] - 0.15]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mat('#8a8f98', undefined, 1, 0.6, 0.5)}>
              <torusGeometry args={[0.09, 0.011, 6, 16, Math.PI * 1.4]} />
            </mesh>
            <mesh geometry={STETHO_TUBE} material={mat('#3a4048', undefined, 1, 0.3, 0.7)} />
          </group>
          {[0, 1, 2, 3].map((i) => (
            <B key={i} p={[desk[0], 0.78 + i * 0.045, desk[2] + 0.2]} s={[0.24 - i * 0.02, 0.04, 0.32 - i * 0.02]} c={['#7a2a22', '#2a4a6a', '#6a5a2a', '#3a5a3a'][i]} rough={0.9} metal={0.05} r={[0, i * 0.12, 0]} />
          ))}
          <Plant p={[desk[0], 0.76, desk[2] - 0.4]} s={0.8} />
        </group>
      );
    case 'a_li':
      return (
        <group>
          {/* 满舱植物：后墙两层花架 + 地面大盆 + 补光灯条 */}
          {[0.9, 1.6].map((y) => (
            <group key={y}>
              <B p={[bed[0], y, wall + 0.14]} s={[2.2, 0.03, 0.24]} c={WARM} />
              {[-0.9, -0.45, 0, 0.45, 0.9].map((x) => (
                <Plant key={x} p={[bed[0] + x, y + 0.015, wall + 0.14]} s={0.75} />
              ))}
              <B p={[bed[0], y + 0.5, wall + 0.06]} s={[2.0, 0.03, 0.05]} c="#222" e="#ff5fd2" ei={2.0} />
            </group>
          ))}
          <Plant p={[locker[0], 0, locker[2] + 0.7]} s={2.2} />
          <Plant p={[desk[0], 0.76, desk[2] - 0.3]} s={1} />
          <Plant p={[desk[0], 0.76, desk[2] + 0.3]} s={0.8} />
        </group>
      );
    case 'su_yan':
      return (
        <group>
          {[
            [-1.05, 1.75, 0.5, 0.36],
            [-0.45, 1.85, 0.4, 0.3],
            [0.1, 1.7, 0.55, 0.4],
            [0.7, 1.82, 0.42, 0.32],
            [-0.8, 1.3, 0.44, 0.32],
            [-0.2, 1.35, 0.5, 0.34],
            [0.45, 1.28, 0.46, 0.3],
            [1.05, 1.4, 0.36, 0.28],
            [-0.5, 2.25, 0.5, 0.3],
            [0.35, 2.25, 0.52, 0.32],
          ].map(([x, y, w, h], i) => (
            <StarChart key={i} p={[bed[0] + x, y, wall + 0.012 + (i % 3) * 0.002]} w={w} h={h} seed={i + 3} />
          ))}
          {/* 冷色台灯 */}
          <group position={[desk[0], 0.76, desk[2] - 0.3]}>
            <Cy p={[0, 0.02, 0]} rad={0.08} h={0.03} c="#2b2f36" metal={0.8} rough={0.3} />
            <Cy p={[0, 0.2, 0]} rad={0.012} h={0.35} c={CHROME} metal={0.8} rough={0.3} />
            <Sp p={[0, 0.38, 0]} rad={0.06} c="#fff" e="#9fd8ff" ei={3} />
          </group>
        </group>
      );
    case 'chen_mo':
      return (
        <group>
          {CHEN_TAGS.map((t, i) => {
            const x = bed[0] - 0.75 + (i % 3) * 0.5;
            const y = 1.05 + Math.floor(i / 3) * 0.32;
            return (
              <group key={t} position={[x, y, wall + 0.17]}>
                <B p={[0, 0, 0]} s={[0.44, 0.27, 0.3]} c="#5a6578" metal={0.6} rough={0.5} />
                <B p={[0, 0.14, 0]} s={[0.46, 0.02, 0.32]} c="#3d4656" metal={0.8} rough={0.3} />
                <B p={[0, 0, 0.152]} s={[0.22, 0.09, 0.004]} c="#e8e4d8" rough={0.8} metal={0} />
                <Label label={t} h={0.07} p={[0, 0, 0.156]} />
              </group>
            );
          })}
          <B p={[bed[0] - 0.25, 0.96, wall + 0.17]} s={[1.5, 0.03, 0.34]} c={STEEL} metal={0.7} rough={0.4} />
        </group>
      );
  }
}

export function CabinProps({ id }: { id: RoomId }) {
  const cab = CABINS.find((c) => c.id === id)!;
  const crew = CREW_BY_ID[cab.who];
  const bed = furnLocal(id, 'bed');
  const desk = furnLocal(id, 'desk');
  const locker = furnLocal(id, 'locker');
  const stool = furnLocal(id, 'stool');
  const f = roomFrame(id);
  const wall = backLocal(id, [f.x[0] + 0.2, f.x[1] - 0.2], [0.2, 2.6]);
  const [bx, , bz] = bed.pos;
  const military = cab.who === 'lu_ye';
  return (
    <group>
      <Struct>
        {/* 床：床架 + 床垫 + 船员色毯子（陆野：毯子拉平压角） */}
        <B p={[bx, 0.2, bz]} s={[bed.size[0], 0.4, bed.size[2]]} c="#3a3a40" />
        <B p={[bx, 0.47, bz]} s={[bed.size[0] - 0.06, 0.14, bed.size[2] - 0.06]} c="#d8d0c0" rough={0.9} metal={0} />
        <B p={[bx + (military ? -0.25 : 0.2), 0.555, bz]} s={[military ? 1.4 : 1.4, 0.04, bed.size[2] - 0.02]} c={crew.color} rough={0.9} metal={0} />
        <B p={[desk.pos[0], desk.size[1] / 2, desk.pos[2]]} s={desk.size} c="#4a4038" />
        {/* 书桌凳（P4：seat 锚点的座具） */}
        <Stool p={stool.pos} h={stool.seatH!} w={stool.size[0]} />
        <B p={[locker.pos[0], locker.size[1] / 2, locker.pos[2]]} s={locker.size} c="#4a5262" metal={0.5} rough={0.5} />
        {/* 后墙舷窗内侧框（星空屏） */}
        <group position={[bx + 0.9, 1.7, wall + 0.03]}>
          <mesh material={mat('#5a6578', undefined, 1, 0.8, 0.3)}>
            <torusGeometry args={[0.28, 0.05, 8, 20]} />
          </mesh>
          <Screen p={[0, 0, -0.01]} size={[0.44, 0.44]} color="#203a6a" intensity={0.8} frame={false} />
        </group>
        <WallLamp p={[bx - 0.95, 1.25, wall]} facing="z+" e={PALETTE.tungsten} ei={3} />
        {/* 个人终端 */}
        <Screen p={[desk.pos[0], 1.0, desk.pos[2]]} size={[0.32, 0.22]} r={[0, desk.pos[0] > 0 ? -Math.PI / 2 : Math.PI / 2, 0]} color={PALETTE.amber} />
      </Struct>
      <Detail>
        <B p={[bx - 0.75, 0.58, bz]} s={[0.36, 0.08, 0.55]} c="#efeae0" rough={0.9} metal={0} />
        <B p={[locker.pos[0], 1.55, locker.pos[2] + locker.size[2] / 2 + 0.005]} s={[0.04, 0.2, 0.02]} c={CHROME} metal={0.8} rough={0.3} />
        {/* 舱主小门牌：贴储物柜朝 +z 的门面（P4：不再悬在床头墙上） */}
        <group position={[locker.pos[0], 1.8, locker.pos[2] + locker.size[2] / 2 + 0.008]}>
          <B p={[0, 0, 0]} s={[labelWidth(crew.name, 0.09) + 0.06, 0.13, 0.016]} c="#14171c" metal={0.8} rough={0.3} />
          <Label label={crew.name} h={0.09} p={[0, 0, 0.009]} />
        </group>
        <Keepsakes who={cab.who} bed={bed.pos} desk={desk.pos} locker={locker.pos} wall={wall} />
      </Detail>
    </group>
  );
}
