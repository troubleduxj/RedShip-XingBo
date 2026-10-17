/* ============================================================
   船员名牌（P4 FEAT-003，p4-plan §4.3）：Html DOM 名牌 = SVG 压力环（轨道 + 弧长 = 压力 / 100，颜色按档位）
   + 中心船员色点 + 姓名；critical 档压力环呼吸脉冲（prefers-reduced-motion 下关闭）。
   - 位置：每帧取 headWorld()（head 骨世界坐标）+ CREW_ANIM.tag.headGap，坐 / 卧时随头部下降；
   - 显示：camera.userData.tagMode（hide 不显示、small 缩小到 CAMERAS.room.tagScale.small、
     self 只显示 camera.userData.followCrew 的名牌——走廊 / 电梯跟随时其他人的 DOM 名牌不透墙），
     并保留 P3 规则：舱室镜头里跨门淡出中 / 不在本舱范围内的人（layout.crewTagVisibleInRoom）不显示；
   - 压力环与 aria-label 以 CREW_ANIM.tag.hz 用 ref 改 DOM，不触发 React 重渲染。
   ============================================================ */
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { CREW_ANIM, type CrewDef } from '../../crew.config';
import { CAMERAS, type RoomId, type TagMode } from '../../ship.config';
import { stressTier } from '../../stage/crewPerf';
import { useShipStage } from '../../stage/ShipStageContext';
import { useShipWorld } from '../../stage/WorldContext';
import { crewTagVisibleInRoom } from '../interior/layout';

const VB = 18;
const R = (VB - CREW_ANIM.tag.ringStroke) / 2;
const CIRC = 2 * Math.PI * R;
const tmp = new THREE.Vector3();

function label(def: CrewDef, v: number): string {
  return `${def.name} · 压力 ${v} · ${CREW_ANIM.stressZh[stressTier(v)]}`;
}

export function CrewTag({ def, uiScale, headWorld }: { def: CrewDef; uiScale: number; headWorld: (out: THREE.Vector3) => boolean }) {
  const { world } = useShipWorld();
  const { perf } = useShipStage();
  const camera = useThree((s) => s.camera);
  const g = useRef<THREE.Group>(null);
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const arc = useRef<SVGCircleElement>(null);
  const acc = useRef(Infinity);
  const shown = useRef(-1);

  useFrame((_, dt) => {
    if (g.current && headWorld(tmp)) g.current.position.set(tmp.x, tmp.y + CREW_ANIM.tag.headGap, tmp.z);
    const el = root.current;
    if (!el) return;
    const a = world.byId[def.id];
    const room = camera.userData.roomCut as RoomId | null | undefined;
    const mode = (camera.userData.tagMode as TagMode | undefined) ?? 'full';
    const show = mode === 'self' ? camera.userData.followCrew === def.id : mode !== 'hide' && (!room || crewTagVisibleInRoom(room, a.pos));
    el.style.visibility = show ? 'visible' : 'hidden';
    el.style.transform = mode === 'small' ? `scale(${CAMERAS.room.tagScale.small})` : '';

    acc.current += dt;
    if (acc.current < 1 / CREW_ANIM.tag.hz) return;
    acc.current = 0;
    const v = Math.round(perf.stressOf(def.id));
    if (v === shown.current) return;
    shown.current = v;
    const tier = stressTier(v);
    arc.current?.setAttribute('stroke-dasharray', `${(CIRC * v) / 100} ${CIRC}`);
    arc.current?.setAttribute('stroke', CREW_ANIM.stressColors[tier]);
    svg.current?.classList.toggle('animate-pulse', tier === 'critical');
    el.setAttribute('aria-label', label(def, v));
    el.dataset.stress = String(v);
    el.dataset.tier = tier;
  });

  const px = CREW_ANIM.tag.ringPx * uiScale;
  const v0 = Math.round(perf.stressOf(def.id));
  return (
    <group ref={g}>
      <Html center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
        <div
          ref={root}
          role="img"
          aria-label={label(def, v0)}
          data-testid={`crew-tag-${def.id}`}
          className="flex items-center whitespace-nowrap rounded-sm border bg-black/70 font-mono text-white"
          style={{ borderColor: def.color, fontSize: 13 * uiScale, padding: `${2 * uiScale}px ${6 * uiScale}px ${2 * uiScale}px ${3 * uiScale}px`, gap: 5 * uiScale, boxShadow: `0 0 ${8 * uiScale}px ${def.color}55` }}
        >
          <svg ref={svg} width={px} height={px} viewBox={`0 0 ${VB} ${VB}`} aria-hidden="true" className="shrink-0 motion-reduce:animate-none">
            <circle cx={VB / 2} cy={VB / 2} r={R} fill="none" stroke="#ffffff2e" strokeWidth={CREW_ANIM.tag.ringStroke} />
            <circle
              ref={arc}
              cx={VB / 2}
              cy={VB / 2}
              r={R}
              fill="none"
              strokeWidth={CREW_ANIM.tag.ringStroke}
              strokeLinecap="round"
              transform={`rotate(-90 ${VB / 2} ${VB / 2})`}
              stroke={CREW_ANIM.stressColors[stressTier(v0)]}
              strokeDasharray={`${(CIRC * v0) / 100} ${CIRC}`}
            />
            <circle cx={VB / 2} cy={VB / 2} r={VB * 0.17} fill={def.color} />
          </svg>
          {def.name}
        </div>
      </Html>
    </group>
  );
}
