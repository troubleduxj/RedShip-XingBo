/* ============================================================
   镜头逐帧推进（纯函数，供 CameraRig 与单测共用）
   - 普通机位：position / target 对目标机位做指数阻尼（P1 行为）。
   - 电梯流程跟随：先把镜头与看点整体平移被跟随者本帧的纵向位移 carryY（随轿厢同步升降），
     再对剩余偏差做同样的阻尼。匀速运行时镜头与被跟随者的相对位置不再滞后
     （原先稳态落后 v / damping ≈ 2.3 m，降到乘客头部高度被同乘者遮挡）；
     切机位、进出跟随、层高变化引起的机位变化仍由阻尼平滑过渡，不会跳切。
   ============================================================ */
import type * as THREE from 'three';
import type { Shot } from '../ship.config';

/** 本帧阻尼系数 k = 1 − e^(−damping·dt) */
export function dampFactor(damping: number, dt: number): number {
  return 1 - Math.exp(-damping * dt);
}

/** 原地推进一帧：carryY 为被跟随者本帧纵向位移（非电梯跟随时传 0） */
export function stepCamera(pos: THREE.Vector3, target: THREE.Vector3, goal: Shot, carryY: number, k: number): void {
  pos.y += carryY;
  target.y += carryY;
  pos.x += (goal.pos[0] - pos.x) * k;
  pos.y += (goal.pos[1] - pos.y) * k;
  pos.z += (goal.pos[2] - pos.z) * k;
  target.x += (goal.target[0] - target.x) * k;
  target.y += (goal.target[1] - target.y) * k;
  target.z += (goal.target[2] - target.z) * k;
}
