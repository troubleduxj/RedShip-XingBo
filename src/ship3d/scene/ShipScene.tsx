/* 场景组合：星空 / 光源 / glb 船体（剖面裁切 + 切口描边、尾焰、电火花、信标、航行灯、起落架）/ 程序化舱内（Interior）/
   舰桥投票祭台全息（P5，剖面模式）/ 船员 /
   镜头 + 后期：单视图（横屏、竖屏外观）= CameraRig + Effects；竖屏剖面 = MonitorWall（3 路 FBO + 合成场景 + Effects）；
   ?debug=1 另挂 RenderStats（draw call）与 Probe（window.__ship3dProbe 射线探针） */
import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useRef } from 'react';
import { PALETTE } from '../ship.config';
import { CameraRig } from './CameraRig';
import { Crew } from './crew/Crew';
import { Probe } from './debug/Probe';
import { SimDriver } from './crew/SimDriver';
import { Effects } from './Effects';
import { AltarHologram } from './fx/AltarHologram';
import { FxClock } from './fx/fxClock';
import { Beacon } from './hull/Beacon';
import { DamageSparks } from './hull/DamageSparks';
import { Gear } from './hull/Gear';
import { NavLights } from './hull/NavLights';
import { SectionEdge } from './hull/SectionEdge';
import { ShipModel } from './hull/ShipModel';
import { Thrusters } from './hull/Thrusters';
import { Interior } from './interior/Interior';
import type { InteriorVariant } from './interior_v2/variant';
import { Lights } from './Lights';
import { MonitorWall } from './monitor/MonitorWall';
import { Starfield } from './Starfield';
import { useShipStage } from '../stage/ShipStageContext';
import { isMonitorWall } from '../stage/stageReducer';

/** 调试：统计每帧 draw call（composer 一帧多次 render，需手动 reset） */
function RenderStats({ onStats }: { onStats: (calls: number, tris: number) => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = true;
    };
  }, [gl]);
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt;
    if (acc.current > 0.5) {
      acc.current = 0;
      onStats(gl.info.render.calls, gl.info.render.triangles);
    }
    gl.info.reset();
  });
  return null;
}

export interface ShipSceneProps {
  debug: boolean;
  interior?: InteriorVariant;
  uiScale: number;
  webExperience?: boolean;
  instantCuts?: boolean;
  onStats?: (calls: number, tris: number) => void;
  /** 监控墙各路 draw call（仅竖屏剖面模式） */
  onFeedStats?: (calls: number[]) => void;
}

/** 单视图 / 监控墙切换（单独订阅导播状态，避免整棵场景随机位变化重渲染） */
function ViewRig({
  onFeedStats,
  webExperience,
  instantCuts,
}: {
  onFeedStats?: (calls: number[]) => void;
  webExperience?: boolean;
  instantCuts?: boolean;
}) {
  const { state } = useShipStage();
  if (isMonitorWall(state)) return <MonitorWall onFeedStats={onFeedStats} />;
  return (
    <>
      <CameraRig instantCuts={instantCuts} />
      <Effects monitorFilter={!webExperience} />
    </>
  );
}

/** 舰桥投票祭台全息（P5）：只在剖面模式挂载 */
function AltarMount() {
  const { state } = useShipStage();
  return state.mode === 'cutaway' ? <AltarHologram /> : null;
}

export function ShipScene({ debug, interior = 'v1', uiScale, webExperience = false, instantCuts = false, onStats, onFeedStats }: ShipSceneProps) {
  return (
    <>
      <color attach="background" args={[PALETTE.background]} />
      <SimDriver />
      <FxClock />
      <Starfield />
      <Lights />
      {/* glb 加载期间 ShipStage 显示「信号接入中」占位；外观与剖面都显示 glb，剖面时尾焰保留 */}
      <Suspense fallback={null}>
        <ShipModel>
          <SectionEdge />
          <Thrusters />
          <DamageSparks />
          <Beacon />
          <NavLights />
          <Gear />
        </ShipModel>
      </Suspense>
      {/* 监控墙时默认相机不渲染：Interior / Crew 自己关掉调试拾取（按默认相机射线）与 Html 名牌 */}
      <Interior debug={debug} variant={interior} />
      <AltarMount />
      <Crew debug={debug} uiScale={uiScale} webExperience={webExperience} />
      <ViewRig onFeedStats={debug ? onFeedStats : undefined} webExperience={webExperience} instantCuts={instantCuts} />
      {debug && onStats && <RenderStats onStats={onStats} />}
      {debug && <Probe />}
    </>
  );
}
