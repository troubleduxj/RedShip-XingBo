/* 光源：严格按 ship.config 的 LIGHTS 渲染（总数 ≤ 8，世界坐标），其它组件不得新增光源 */
import { LIGHTS } from '../ship.config';

export function Lights() {
  return (
    <>
      {LIGHTS.map((l) => {
        switch (l.type) {
          case 'ambient':
            return <ambientLight key={l.id} color={l.color} intensity={l.intensity} />;
          case 'hemisphere':
            return <hemisphereLight key={l.id} args={[l.color, l.groundColor ?? '#000', l.intensity]} />;
          case 'directional':
            return <directionalLight key={l.id} color={l.color} intensity={l.intensity} position={l.pos} />;
          case 'point':
            return <pointLight key={l.id} color={l.color} intensity={l.intensity} distance={l.distance} decay={l.decay} position={l.pos ?? [0, 0, 0]} />;
        }
      })}
    </>
  );
}
