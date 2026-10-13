/* 在渲染循环中推进 ShipWorld；每 250 ms 向 React 写一次快照（导航面板 / 播报条用）；
   P4：每帧推进船员表演状态 perf.tick（压力 mock 漂移、每秒蒙皮更新次数结算） */
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { useShipStage } from '../../stage/ShipStageContext';
import { useShipWorld } from '../../stage/WorldContext';

const SNAPSHOT_INTERVAL = 0.25;

export function SimDriver() {
  const { world, setSnapshot } = useShipWorld();
  const { perf } = useShipStage();
  const acc = useRef(0);
  useFrame(({ clock }, dt) => {
    // 切后台等长帧截断，避免一步走太远
    const step = Math.min(dt, 0.1);
    world.update(step);
    perf.tick(clock.elapsedTime);
    acc.current += step;
    if (acc.current >= SNAPSHOT_INTERVAL) {
      acc.current = 0;
      setSnapshot(world.getSnapshot());
    }
  });
  return null;
}
