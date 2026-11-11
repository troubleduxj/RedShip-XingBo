/* ============================================================
   3D 舞台页面
   - standalone：全屏纯黑、无 Shell 外框，作为 OBS 浏览器源（/?page=ship&layout=portrait）
   - 否则：作为 Shell 内第 05 个页面填满 <main>
   ============================================================ */
import { ShipStage } from '@/ship3d';
import type { StageLayout } from '@/ship3d/ship.config';

export function ShipStagePage({
  standalone = false,
  observer = false,
  layout,
}: {
  standalone?: boolean;
  observer?: boolean;
  layout?: StageLayout;
}) {
  return (
    <div className={standalone ? 'fixed inset-0 bg-black' : 'relative min-h-0 flex-1 bg-black'}>
      <div className="absolute inset-0">
        <ShipStage observer={observer} layout={layout} />
      </div>
    </div>
  );
}

export default ShipStagePage;
