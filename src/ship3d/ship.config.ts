/* ============================================================
   《红船·星泊》3D 舞台 · 静态配置的汇总出口（barrel）。
   实现按依赖顺序拆到：
     ship.base.ts      类型 / 配色 / 甲板 / 船壳 / 版面 / 灯光 / 图层
     ship.rooms.ts     舱室、居住舱、非舱室区、升降井、舱内结构、家具
     ship.glb.ts       剖面、glb 材质与锚点、尾焰
     ship.cameras.ts   机位、镜头求解、机位 id
     ship.validate.ts  家具布局校验、机位规则、整船配置校验
   外部一律从 './ship.config' 引入，保持只有一个入口。
   ============================================================ */
export * from './ship.base';
export * from './ship.rooms';
export * from './ship.glb';
export * from './ship.cameras';
export * from './ship.validate';
