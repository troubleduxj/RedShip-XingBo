/* ============================================================
   3D 舞台页面
   - standalone：全屏纯黑、无 Shell 外框，作为 OBS 浏览器源（/?page=ship&layout=portrait）
   - 否则：作为 Shell 内第 05 个页面填满 <main>
   ============================================================ */
import { ShipStage } from '@/ship3d';

export function ShipStagePage({ standalone = false }: { standalone?: boolean }) {
  return (
    <div className={standalone ? 'fixed inset-0 bg-black' : 'relative min-h-0 flex-1 bg-black'}>
      <div className="absolute inset-0">
        <ShipStage />
      </div>
    </div>
  );
}

export default ShipStagePage;
