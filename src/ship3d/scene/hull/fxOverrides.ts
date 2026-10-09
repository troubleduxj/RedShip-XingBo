/* ============================================================
   运行时外观动效覆盖值（模块级 store，调试面板滑条写入，ShipModel / Beacon / NavLights / DamageSparks 读取）。
   自发光强度 = 基准 × FX.glb.emissiveGain × fxOverrides.emissiveGain；
   进气环基准 = fxOverrides.intake（默认 FX.glb.intake），其余 = FX.glb.emissive[name] ?? glb 原值。
   sparkTimeScale：电火花爆发节奏的调试慢放倍率（1 = 正常；0.1 = 十倍慢放；0 = 定格），只在 ?debug=1 的面板里可调。
   version 每次写入 +1，读取方按版本号决定是否重新应用（避免逐帧遍历材质）。
   ============================================================ */
import { FX } from '../../fx.config';

export const fxOverrides = {
  emissiveGain: 1,
  intake: FX.glb.intake,
  sparkTimeScale: 1,
  version: 0,
};

export function setFxOverride(key: 'emissiveGain' | 'intake' | 'sparkTimeScale', value: number) {
  fxOverrides[key] = value;
  fxOverrides.version++;
}
