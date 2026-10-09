/* 在渲染循环中推进 ShipWorld；每 250 ms 向 React 写一次快照（导航面板 / 播报条用） */
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { useShipWorld } from '../../stage/WorldContext';

const SNAPSHOT_INTERVAL = 0.25;

export function SimDriver() {
  const { world, setSnapshot } = useShipWorld();
  const acc = useRef(0);
  useFrame((_, dt) => {
    // 切后台等长帧截断，避免一步走太远
    const step = Math.min(dt, 0.1);
    world.update(step);
    acc.current += step;
    if (acc.current >= SNAPSHOT_INTERVAL) {
      acc.current = 0;
      setSnapshot(world.getSnapshot());
    }
  });
  return null;
}
