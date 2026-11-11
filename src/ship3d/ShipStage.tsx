/* ============================================================
   3D 舞台根组件：URL 参数解析 + 导播状态 + 模拟世界 + 画幅适配 + Canvas + 叠层
   URL：?layout=portrait|landscape（默认 portrait）、?debug=1
   画幅：portrait 9:16（1080×1920）、landscape 16:9（1920×1080），在容器内居中留黑边。
   横屏 = 单视图（默认 CAM-SEC-01）+ 底部 ShipMap；竖屏剖面 = 「薪」监控墙（顶部 ShipMap + 3 路画面 + FeedTags 角标），
   竖屏外观 = 单视图全幅外观（ShipMap 保留）。setLayout 运行时切换。
   ============================================================ */
import { Stats } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { forwardRef, useEffect, useRef, useState } from 'react';
import { CREW } from './crew.config';
import { CAMERAS, LANDSCAPE_MAP, LAYOUT_SIZE, MONITOR_WALL, PALETTE, cutawayShot, type StageLayout } from './ship.config';
import { readInteriorVariant, type InteriorVariant } from './scene/interior_v2/variant';
import { GlBoundary, watchContextLoss } from './contextGuard';
import { useGlbReady } from './scene/hull/glbStatus';
import { ShipScene } from './scene/ShipScene';
import { ShipStageProvider, useShipStage } from './stage/ShipStageContext';
import { isMonitorWall } from './stage/stageReducer';
import type { ShipStageAPI } from './stage/types';
import { WorldProvider, useShipWorld } from './stage/WorldContext';
import { DebugPanel } from './ui/DebugPanel';
import { FeedTags } from './ui/FeedTags';
import { ShipMap } from './ui/ShipMap';
import { XinTicker } from './ui/XinTicker';
// P5：联调层（src/live）只从这里接入；ship3d 其余模块不 import live
import { LiveBridge } from '@/live/LiveBridge';
import { DirectorDriver } from '@/live/DirectorDriver';
import { DialogueBox } from '@/live/ui/DialogueBox';
import { LiveDebugSection } from '@/live/ui/LiveDebugSection';
import { renderXinCenter, renderXinClock } from '@/live/ui/LiveXin';
import { VoteLayer } from '@/live/ui/VotePanel';
import { ObserverOverlay } from '@/live/ui/ObserverOverlay';

export function readStageParams(search: string = window.location.search): { layout: StageLayout; debug: boolean; interior: InteriorVariant; observer: boolean } {
  const p = new URLSearchParams(search);
  return {
    layout: p.get('page') === 'watch' || p.get('layout') === 'landscape' ? 'landscape' : 'portrait',
    debug: p.get('debug') === '1',
    interior: readInteriorVariant(search),
    observer: p.get('page') === 'watch',
  };
}

export interface ShipStageProps {
  layout?: StageLayout;
  debug?: boolean;
  observer?: boolean;
  /** Default v1 (OBS). Pass or use ?interior=v2 */
  interior?: InteriorVariant;
}

export const ShipStage = forwardRef<ShipStageAPI, ShipStageProps>(function ShipStage(props, ref) {
  const [params] = useState(() => readStageParams());
  const layout = props.layout ?? params.layout;
  const debug = props.debug ?? params.debug;
  const observer = props.observer ?? params.observer;
  const interior = props.interior ?? params.interior;
  const [seed] = useState(() => (Date.now() & 0x7fffffff) >>> 0);
  return (
    <ShipStageProvider initialLayout={layout} apiRef={ref}>
      <WorldProvider seed={seed}>
        <Letterbox debug={debug} interior={interior} observer={observer} />
      </WorldProvider>
    </ShipStageProvider>
  );
});

/** OBS 保持固定画幅；观众页在窄竖屏铺满视口，保留单镜头观看 */
function Letterbox({ debug, interior, observer }: { debug: boolean; interior: InteriorVariant; observer: boolean }) {
  const { state, api } = useShipStage();
  const glbReady = useGlbReady();

  const { world } = useShipWorld();
  // 调试自动化钩子：window.__ship3d = api、window.__ship3dWorld = 模拟世界（仅 debug；验证脚本用来快进模拟）
  useEffect(() => {
    if (!debug) return;
    window.__ship3d = api;
    window.__ship3dWorld = world;
    return () => {
      if (window.__ship3d === api) delete window.__ship3d;
      if (window.__ship3dWorld === world) delete window.__ship3dWorld;
    };
  }, [debug, api, world]);
  useEffect(() => {
    if (observer) api.followCharacter(CREW[0].id);
  }, [api, observer]);
  const outer = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [stats, setStats] = useState({ calls: 0, tris: 0 });
  const [feedCalls, setFeedCalls] = useState<number[] | null>(null);
  const wall = isMonitorWall(state);
  const size = LAYOUT_SIZE[state.layout];
  const aspect = size.w / size.h;

  useEffect(() => {
    const el = outer.current!;
    const measure = () => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (observer && W < H) {
        setBox({ w: W, h: H });
        return;
      }
      const w = Math.min(W, H * aspect);
      setBox({ w: Math.floor(w), h: Math.floor(w / aspect) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect, observer]);

  // WebGL 上下文丢失：restore / 超时后递增 key 重挂 Canvas；画布内抛错由 GlBoundary 接住后同样重挂（contextGuard.ts）
  const [glKey, setGlKey] = useState(0);
  const [glLost, setGlLost] = useState(false);
  const unwatchGl = useRef<(() => void) | null>(null);
  useEffect(() => () => unwatchGl.current?.(), []);
  const remountGl = () => {
    unwatchGl.current?.();
    unwatchGl.current = null;
    setGlLost(false);
    setGlKey((k) => k + 1);
  };

  // 叠层按画幅基准宽度等比缩放
  const s = box.w / size.w;
  const initial = cutawayShot(aspect, state.layout === 'landscape' ? CAMERAS.safe.landscape : CAMERAS.safe.feed);

  return (
    <LiveBridge debug={debug} observer={observer}>
      <div ref={outer} className="relative h-full w-full overflow-hidden bg-black">
        {box.w > 0 && (
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{ width: box.w, height: box.h, transform: 'translate(-50%, -50%)', background: PALETTE.background }}
            data-testid="ship-stage"
            data-layout={state.layout}
          >
            <GlBoundary key={glKey} onRetry={remountGl}>
            <Canvas
              dpr={[1, 2]}
              gl={{ antialias: false, powerPreference: 'high-performance' }}
              camera={{ fov: initial.fov, near: initial.near ?? CAMERAS.near, far: CAMERAS.far, position: initial.pos }}
              onCreated={({ gl }) => {
                // 剖面裁切材质的 clippingPlanes 需要本地裁切（首帧编译前打开，避免重编译）
                gl.localClippingEnabled = true;
                gl.toneMappingExposure = 1.12;
                unwatchGl.current?.();
                unwatchGl.current = watchContextLoss(gl.domElement, remountGl, undefined, () => setGlLost(true));
              }}
              aria-label="红船·星泊 3D 舞台"
            >
              {/* 上下文丢失期间先卸下场景：后期链在无上下文时重建会抛错 */}
              {!glLost && <ShipScene debug={debug} interior={interior} uiScale={Math.max(s, 0.45)} webExperience={observer} instantCuts={observer} onStats={(calls, tris) => setStats({ calls, tris })} onFeedStats={setFeedCalls} />}
            </Canvas>
            </GlBoundary>
            {wall && <FeedTags s={s} />}
            {/* 横屏：底部导航条；竖屏：顶部 134 → 384 横向全舰缩略导航（外观模式也保留）。
                P5：VoteLayer 横屏加右栏投票面板，竖屏事件生命周期内用面板替换 ShipMap 区 */}
            {!observer && <VoteLayer layout={state.layout} s={s} map={<ShipMap rect={state.layout === 'landscape' ? LANDSCAPE_MAP : MONITOR_WALL.map} s={s} />} />}
            {!observer && <DialogueBox layout={state.layout} s={s} />}
            {observer && <ObserverOverlay />}
            {!observer && !glbReady && (
              <div
                className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-caution"
                style={{ fontSize: Math.max(12, 28 * s), letterSpacing: '0.3em' }}
                role="status"
                data-testid="glb-loading"
              >
                [薪] 信号接入中…
              </div>
            )}
            {!observer && <XinTicker s={s} renderCenter={renderXinCenter} renderClock={renderXinClock} />}
          </div>
        )}
        <DirectorDriver observer={observer} />
        {debug && (
          <>
            <DebugPanel stats={stats} feedStats={wall ? feedCalls : null} extra={<LiveDebugSection />} />
            <Stats className="ship3d-stats" />
          </>
        )}
      </div>
    </LiveBridge>
  );
}
