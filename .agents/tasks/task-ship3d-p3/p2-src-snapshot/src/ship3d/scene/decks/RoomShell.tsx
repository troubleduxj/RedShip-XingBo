/* ============================================================
   舱室「娃娃屋」外壳：后墙 + 外侧墙 + 分舱隔墙（门洞中心在 DOOR_Z），无前墙。
   地板 / 天花由甲板楼板（Slabs）提供。
   - RoomShell（P2 复古版，FEAT-004 C1）：0.25 厚面板贴图墙（内表面与 P1 对齐、向外加厚）、
     顶部 2 根外露管道 + 每 1.5 m 线缆托架、2–3 盏钨丝壁灯（灯色 = ZONE_STYLE.strip）、
     地板格栅贴片、分舱门洞粗门框 + 警示条 + 门顶门牌、后墙舱号。全部静态，随舱室 StaticBatch 合批。
   - LegacyRoomShell：P1 原样保留，D8（cryo）冻结期间使用。
   ============================================================ */
import type { ThreeEvent } from '@react-three/fiber';
import { DECKS, DOORWAY, DOOR_Z, HULL, ROOMS, ROOM_EXTENT, SHAFT, WALL_T, ZONE_STYLE, type RoomId, type Vec3 } from '../../ship.config';
import { Hazard, Label, WallLamp, labelWidth, panelBoxGeometry, panelMaterial, gratingGeometry, gratingMaterial, roomCode, roomSign, type WallFacing } from './decor';
import { B, Cy } from './primitives';

type Pick = ((e: ThreeEvent<MouseEvent>) => void) | undefined;

/** P1 外壳（D8 冻结：cryo 使用，代码保持 P1 原样） */
export function LegacyRoomShell({ id, onPick }: { id: RoomId; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const r = ROOMS[id];
  if (r.open) return null;
  const style = ZONE_STYLE[r.zone];
  const h = DECKS[r.deck].height - HULL.slabThickness;
  const [x0, , z0] = r.bounds.min;
  const [x1, , z1] = r.bounds.max;
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const walls: JSX.Element[] = [];

  // 后墙
  walls.push(<B key="back" p={[cx, h / 2, z0 + WALL_T / 2]} s={[w, h, WALL_T]} c={style.wall} onClick={onPick} />);

  // 外侧墙（贴船壳一侧）
  const outer = (x: number, k: string) => <B key={k} p={[x, h / 2, (z0 + z1) / 2]} s={[WALL_T, h, z1 - z0]} c={style.wall} onClick={onPick} />;
  if (r.side === 'left' || r.side === 'full') walls.push(outer(-ROOM_EXTENT.x + WALL_T / 2, 'ol'));
  if (r.side === 'right' || r.side === 'full') walls.push(outer(ROOM_EXTENT.x - WALL_T / 2, 'or'));

  // 分舱隔墙（靠电梯井一侧），门洞位于门线
  if (r.side !== 'full') {
    const x = r.side === 'left' ? -SHAFT.halfX - WALL_T / 2 : SHAFT.halfX + WALL_T / 2;
    const dz0 = DOOR_Z - DOORWAY.width / 2;
    const dz1 = DOOR_Z + DOORWAY.width / 2;
    walls.push(<B key="p1" p={[x, h / 2, (z0 + dz0) / 2]} s={[WALL_T, h, dz0 - z0]} c={style.wall} onClick={onPick} />);
    walls.push(<B key="p2" p={[x, h / 2, (dz1 + z1) / 2]} s={[WALL_T, h, z1 - dz1]} c={style.wall} onClick={onPick} />);
    walls.push(<B key="p3" p={[x, (DOORWAY.height + h) / 2, DOOR_Z]} s={[WALL_T, h - DOORWAY.height, DOORWAY.width]} c={style.wall} />);
    // 门框（琥珀警示边）
    walls.push(<B key="df1" p={[x, DOORWAY.height / 2, dz0]} s={[WALL_T * 1.6, DOORWAY.height, 0.08]} c="#2b2f36" e="#F0B429" ei={0.6} />);
    walls.push(<B key="df2" p={[x, DOORWAY.height / 2, dz1]} s={[WALL_T * 1.6, DOORWAY.height, 0.08]} c="#2b2f36" e="#F0B429" ei={0.6} />);
  }

  // 墙脚踢脚线 + 顶部灯带
  walls.push(<B key="kick" p={[cx, 0.06, z0 + WALL_T + 0.02]} s={[w, 0.12, 0.04]} c="#0c0f14" />);
  walls.push(<B key="strip" p={[cx, h - 0.1, z0 + 0.5]} s={[w - 0.6, 0.06, 0.18]} c="#111" e={style.strip} ei={style.stripIntensity} />);
  // 后墙面板分格（复古工业感）
  const panels = Math.max(2, Math.round(w / 2));
  for (let i = 1; i < panels; i++) {
    walls.push(<B key={`rib${i}`} p={[x0 + (w / panels) * i, h / 2, z0 + WALL_T + 0.03]} s={[0.12, h, 0.06]} c="#14181f" metal={0.7} rough={0.4} />);
  }
  return <group>{walls}</group>;
}

/** P2 墙厚：内表面与 P1 一致（舱内道具不动），向船壳 / 电梯井方向加厚 */
const T = 0.25;
const FRAME_C = '#262a31';
const PIPE_A = '#7a5a3a';
const PIPE_B = '#5a6578';
/** 门框立柱 / 门楣比墙面多出的厚度 */
const FRAME_OVER = 0.08;
/** 门牌 / 舱号字高 */
const SIGN_H = 0.22;
const CODE_H = 0.24;

/** 外侧墙壁灯的 z（相对本层地板）；垂直农场两侧被种植架占满，灯挂在门线前方 */
const LAMP_Z: Partial<Record<RoomId, number[]>> = { hydro: [2.2] };
/** 后墙舱号高度覆写（轮机控制室后墙上部被管线占满） */
const CODE_Y: Partial<Record<RoomId, number>> = { engine_control: 1.3 };

/** 带面板贴图的墙段 */
function Wall({ p, s, zone, onPick }: { p: Vec3; s: Vec3; zone: keyof typeof ZONE_STYLE; onPick?: Pick }) {
  return <mesh geometry={panelBoxGeometry(s[0], s[1], s[2])} material={panelMaterial(zone)} position={p} onClick={onPick} />;
}

export function RoomShell({ id, onPick }: { id: RoomId; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  // D8 冻结：休眠墓园外壳与 P1 完全一致
  if (id === 'cryo') return <LegacyRoomShell id={id} onPick={onPick} />;
  const r = ROOMS[id];
  if (r.open) return null;
  const zone = r.zone;
  const style = ZONE_STYLE[zone];
  const h = DECKS[r.deck].height - HULL.slabThickness;
  const [x0, , z0] = r.bounds.min;
  const [x1, , z1] = r.bounds.max;
  const full = r.side === 'full';
  const hasL = r.side === 'left' || full;
  const hasR = r.side === 'right' || full;
  /** 内表面 */
  const zb = z0 + WALL_T;
  const xl = hasL ? -ROOM_EXTENT.x + WALL_T : x0;
  const xr = hasR ? ROOM_EXTENT.x - WALL_T : x1;
  /** 分舱隔墙中心 x 与朝舱内一侧的表面 x、朝舱内的法向 */
  const px = r.side === 'left' ? -SHAFT.halfX - WALL_T / 2 : SHAFT.halfX + WALL_T / 2;
  const inward = r.side === 'left' ? -1 : 1;
  const pFace = px + inward * (T / 2);
  const innerL = full ? xl : r.side === 'left' ? xl : pFace;
  const innerR = full ? xr : r.side === 'left' ? pFace : xr;
  const iw = innerR - innerL;
  const icx = (innerL + innerR) / 2;
  const out: JSX.Element[] = [];

  // 后墙：从外侧墙外表面到隔墙外表面（或另一侧外侧墙外表面）
  const backL = hasL ? xl - T : px - T / 2;
  const backR = hasR ? xr + T : px + T / 2;
  out.push(<Wall key="back" p={[(backL + backR) / 2, h / 2, zb - T / 2]} s={[backR - backL, h, T]} zone={zone} onPick={onPick} />);

  // 外侧墙（贴船壳一侧）
  const wallZ0 = zb - T;
  const outer = (xFace: number, s: number, k: string) => (
    <Wall key={k} p={[xFace + (s * T) / 2, h / 2, (wallZ0 + z1) / 2]} s={[T, h, z1 - wallZ0]} zone={zone} onPick={onPick} />
  );
  if (hasL) out.push(outer(xl, -1, 'ol'));
  if (hasR) out.push(outer(xr, 1, 'or'));

  // 墙体敞口端的粗包边（娃娃屋切面）
  const cap = (x: number, k: string) => <B key={k} p={[x, h / 2, z1 - 0.06]} s={[T + 0.06, h, 0.12]} c={FRAME_C} metal={0.8} rough={0.3} />;
  if (hasL) out.push(cap(xl - T / 2, 'capL'));
  if (hasR) out.push(cap(xr + T / 2, 'capR'));

  // 分舱隔墙 + 门洞
  if (!full) {
    const dz0 = DOOR_Z - DOORWAY.width / 2;
    const dz1 = DOOR_Z + DOORWAY.width / 2;
    out.push(<Wall key="p1" p={[px, h / 2, (wallZ0 + dz0) / 2]} s={[T, h, dz0 - wallZ0]} zone={zone} onPick={onPick} />);
    out.push(<Wall key="p2" p={[px, h / 2, (dz1 + z1) / 2]} s={[T, h, z1 - dz1]} zone={zone} onPick={onPick} />);
    out.push(<Wall key="p3" p={[px, (DOORWAY.height + h) / 2, DOOR_Z]} s={[T, h - DOORWAY.height, DOORWAY.width]} zone={zone} />);
    out.push(cap(px, 'capP'));
    // 粗门框：两根立柱 + 门楣（比墙面两侧各凸出 FRAME_OVER / 2）
    const ft = T + FRAME_OVER;
    out.push(<B key="dfa" p={[px, (DOORWAY.height + 0.14) / 2, dz0 - 0.07]} s={[ft, DOORWAY.height + 0.14, 0.14]} c={FRAME_C} metal={0.8} rough={0.3} />);
    out.push(<B key="dfb" p={[px, (DOORWAY.height + 0.14) / 2, dz1 + 0.07]} s={[ft, DOORWAY.height + 0.14, 0.14]} c={FRAME_C} metal={0.8} rough={0.3} />);
    out.push(<B key="dfl" p={[px, DOORWAY.height + 0.07, DOOR_Z]} s={[ft, 0.14, DOORWAY.width + 0.28]} c={FRAME_C} metal={0.8} rough={0.3} />);
    // 警示条：门楣两面 + 舱内侧立柱面 + 门槛地贴
    for (const sd of [1, -1]) {
      const fx = px + sd * (ft / 2 + 0.004);
      const ry = sd > 0 ? Math.PI / 2 : -Math.PI / 2;
      out.push(<Hazard key={`hzl${sd}`} w={DOORWAY.width + 0.28} h={0.12} p={[fx, DOORWAY.height + 0.07, DOOR_Z]} r={[0, ry, 0]} />);
    }
    {
      const fx = px + inward * (ft / 2 + 0.004);
      const ry = inward > 0 ? Math.PI / 2 : -Math.PI / 2;
      for (const z of [dz0 - 0.07, dz1 + 0.07]) out.push(<Hazard key={`hzp${z}`} w={0.1} h={DOORWAY.height} p={[fx, DOORWAY.height / 2, z]} r={[0, ry, 0]} />);
    }
    out.push(<Hazard key="hzf" w={T + 0.5} h={DOORWAY.width} p={[px, 0.016, DOOR_Z]} r={[-Math.PI / 2, 0, 0]} />);
    // 门顶门牌（舱内一侧）：底板 + 文字
    const sign = roomSign(id);
    const sw = labelWidth(sign, SIGN_H);
    const ry = inward > 0 ? Math.PI / 2 : -Math.PI / 2;
    const signY = DOORWAY.height + 0.42;
    out.push(<B key="sgb" p={[pFace + inward * 0.015, signY, DOOR_Z]} s={[0.03, SIGN_H + 0.1, sw + 0.12]} c="#14171c" metal={0.8} rough={0.3} />);
    out.push(<Label key="sgt" label={sign} h={SIGN_H} p={[pFace + inward * 0.034, signY, DOOR_Z]} r={[0, ry, 0]} />);
  }

  // 墙脚踢脚线 + 顶部灯带（P1 保留）
  out.push(<B key="kick" p={[icx, 0.06, zb + 0.02]} s={[iw, 0.12, 0.04]} c="#0c0f14" />);
  out.push(<B key="strip" p={[icx, h - 0.1, z0 + 0.5]} s={[iw - 0.6, 0.06, 0.18]} c="#111" e={style.strip} ei={style.stripIntensity} />);
  // P1 的后墙竖向压条不再保留：面板贴图已有分割线，压条会挡住后墙上的屏幕（如医疗舱监护屏）

  // 顶部外露管道（2 根）+ 每 1.5 m 一个线缆托架
  const pipeY = h - 0.16;
  const pz1 = zb + 0.6;
  const pz2 = zb + 0.82;
  out.push(<Cy key="pipe1" p={[icx, pipeY, pz1]} rad={0.07} h={iw} c={PIPE_A} r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />);
  out.push(<Cy key="pipe2" p={[icx, pipeY + 0.02, pz2]} rad={0.05} h={iw} c={PIPE_B} r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />);
  const nBrk = Math.max(1, Math.floor(iw / 1.5));
  for (let i = 0; i < nBrk; i++) {
    const x = innerL + (iw - (nBrk - 1) * 1.5) / 2 + i * 1.5;
    out.push(<B key={`brc${i}`} p={[x, pipeY - 0.09, (pz1 + pz2) / 2]} s={[0.06, 0.035, 0.5]} c={FRAME_C} metal={0.8} rough={0.3} />);
    out.push(<B key={`brh${i}a`} p={[x, (pipeY - 0.09 + h) / 2, pz1 - 0.2]} s={[0.03, h - pipeY + 0.09, 0.03]} c={FRAME_C} metal={0.8} rough={0.3} />);
    out.push(<B key={`brh${i}b`} p={[x, (pipeY - 0.09 + h) / 2, pz2 + 0.18]} s={[0.03, h - pipeY + 0.09, 0.03]} c={FRAME_C} metal={0.8} rough={0.3} />);
    // 管箍
    out.push(<B key={`brk${i}`} p={[x, pipeY, pz1]} s={[0.05, 0.17, 0.17]} c={FRAME_C} metal={0.8} rough={0.3} />);
  }

  // 钨丝壁灯：分舱 = 外侧墙 2 + 隔墙 1；整层 = 两侧外墙各 1 + 后墙 1
  const lampY = h - 0.55;
  const lamp = (p: Vec3, facing: WallFacing, k: string) => <WallLamp key={k} p={p} facing={facing} e={style.strip} ei={style.stripIntensity} />;
  if (full) {
    const z = LAMP_Z[id]?.[0] ?? -2.6;
    out.push(lamp([xl, lampY, z], 'x+', 'lampL'));
    out.push(lamp([xr, lampY, z], 'x-', 'lampR'));
    out.push(lamp([0, lampY, zb + 0.06], 'z+', 'lampB'));
  } else {
    const xo = r.side === 'left' ? xl : xr;
    const fo: WallFacing = r.side === 'left' ? 'x+' : 'x-';
    for (const z of LAMP_Z[id] ?? [-2.6, 1.8]) out.push(lamp([xo, lampY, z], fo, `lampO${z}`));
    out.push(lamp([pFace, lampY, -1.6], inward > 0 ? 'x+' : 'x-', 'lampP'));
  }

  // 地板格栅贴片
  out.push(<mesh key="grate" geometry={gratingGeometry(id)} material={gratingMaterial(zone)} />);

  // 后墙舱号：分舱贴外侧端，整层居中（整层显示「D2 舰桥」）
  {
    const label = full ? roomSign(id) : roomCode(id);
    const lw = labelWidth(label, CODE_H);
    const x = full ? 0 : r.side === 'left' ? xl + 0.75 : xr - 0.75;
    const y = CODE_Y[id] ?? (full ? h - 0.25 : h - 0.28);
    out.push(<B key="codeb" p={[x, y, zb + 0.075]} s={[lw + 0.12, CODE_H + 0.1, 0.03]} c="#14171c" metal={0.8} rough={0.3} />);
    out.push(<Label key="codet" label={label} h={CODE_H} p={[x, y, zb + 0.094]} />);
  }

  return <group>{out}</group>;
}
