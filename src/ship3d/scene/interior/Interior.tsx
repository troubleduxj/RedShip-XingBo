/* ============================================================
   舱内（FEAT-003，取代 FEAT-001 灰盒）：按 ship.config SEGMENTS 分组合批（FEAT-004 起整船一段，见 SEGMENTS 注释），
   每段三个 StaticBatch 根：structure（layer 0：墙、楼板、大家具、屏幕、灯）、detail（layer 2：小件 / 铭牌 / 贴隔墙的舱号牌）
   与 name（LAYERS.NAME：后墙舱名牌「B·餐厅」，P4 §2.4）。
   全景 / 楼层镜头（layers 0 + 1 + NAME）不画 detail，舱室 / 跟随镜头（0 + 2）不画 glb 船壳与舱名牌。
   动态件（门扇、楼层灯、轿厢）不进合批。外观模式隐藏整个 Interior。
   前脸门框 / 包边（FrontFace）与前脸门扇（Doors）在 LAYERS.FRONT，舱室镜头不画；舱室镜头另画剖切面遮罩（RoomCutMask，LAYERS.MASK）。
   调试模式点击舱室内衬 → focusRoom（原 mesh 合批后隐藏，但仍在 layer 0 可被射线命中）。
   ============================================================ */
import type { ThreeEvent } from '@react-three/fiber';
import type { ComponentType } from 'react';
import { LAYERS, SEGMENTS, type RoomId, type SegmentDef } from '../../ship.config';
import { useShipStage } from '../../stage/ShipStageContext';
import { isMonitorWall } from '../../stage/stageReducer';
import { StaticBatch } from '../batch/StaticBatch';
import { Corridor } from './Corridor';
import { Doors } from './Doors';
import { ElevatorCar, FloorIndicators, LandingDoorsGlb, ShaftStatic } from './ElevatorShaft';
import { Fillers } from './Fillers';
import { FrontFace } from './FrontFace';
import { RoomCutMask } from './RoomCutMask';
import { Ladder } from './Ladder';
import { SafetyLadder } from './SafetyLadder';
import { CabinProps } from './props/CabinProps';
import { BridgeProps } from './props/CommandProps';
import { PartCtx, RoomLocal, type Part } from './props/common';
import { LogisticsProps } from './props/GuardProps';
import { ColdStoreProps, GalleyProps, HydroProps, MedbayProps, MessProps } from './props/LivingProps';
import { CoreProps, EngineControlProps, WorkshopProps } from './props/PowerProps';
import { EscapeBayProps, VaultProps } from './props/SealedProps';
import { RoomShell } from './RoomShell';
import { Slabs } from './Slabs';
import { BriefingV2 } from '../interior_v2/props/BriefingV2';
import { GymV2 } from '../interior_v2/props/GymV2';
import { LandingBayV2 } from '../interior_v2/props/LandingBayV2';
import { V2_ROOM_PROPS } from '../interior_v2/overrides';
import type { InteriorVariant } from '../interior_v2/variant';

const cabin = (id: RoomId) => () => <CabinProps id={id} />;
const CombinedMessProps = () => (
  <>
    <GalleyProps />
    <MessProps />
  </>
);


/** 每舱一个道具组件（舱内局部坐标） */
export const ROOM_PROPS: Record<RoomId, ComponentType> = {
  engine_control: EngineControlProps,
  workshop: WorkshopProps,
  hydro: HydroProps,
  cold_store: ColdStoreProps,
  mess: CombinedMessProps,
  core: CoreProps,
  logistics: LogisticsProps,
  medbay: MedbayProps,
  gym: GymV2,
  briefing: BriefingV2,
  bridge: BridgeProps,
  cabin_zhou: cabin('cabin_zhou'),
  cabin_lu: cabin('cabin_lu'),
  cabin_lin: cabin('cabin_lin'),
  cabin_ali: cabin('cabin_ali'),
  cabin_su: cabin('cabin_su'),
  cabin_chen: cabin('cabin_chen'),
  escape_bay: EscapeBayProps,
  landing_bay: LandingBayV2,
  vault: VaultProps,
};

type PickFn = (id: RoomId) => ((e: ThreeEvent<MouseEvent>) => void) | undefined;

function SegmentContent({ seg, pick, roomProps }: { seg: SegmentDef; pick: PickFn; roomProps: Record<RoomId, ComponentType> }) {
  return (
    <>
      {seg.rooms.map((id) => {
        const Props = roomProps[id];
        return (
          <group key={id}>
            <RoomShell id={id} onPick={pick(id)} />
            <RoomLocal id={id}>
              <Props />
            </RoomLocal>
          </group>
        );
      })}
      <Fillers ids={seg.fillers} />
      {seg.shared && (
        <>
          <Slabs />
          <Corridor />
          <Ladder />
          <SafetyLadder />
          <ShaftStatic />
        </>
      )}
    </>
  );
}

/** name 根只有舱名牌（RoomShell 里的 <NamePart>），不必遍历道具 / 廊道 */
function NameContent({ seg }: { seg: SegmentDef }) {
  return (
    <>
      {seg.rooms.map((id) => (
        <RoomShell key={id} id={id} />
      ))}
    </>
  );
}

function Segment({ seg, pick, roomProps }: { seg: SegmentDef; pick: PickFn; roomProps: Record<RoomId, ComponentType> }) {
  const part = (p: Part, layer: number) => (
    <StaticBatch layer={layer}>
      <PartCtx.Provider value={p}>
        {p === 'name' ? <NameContent seg={seg} /> : <SegmentContent seg={seg} pick={p === 'structure' ? pick : () => undefined} roomProps={roomProps} />}
      </PartCtx.Provider>
    </StaticBatch>
  );
  return (
    <group name={`seg:${seg.id}`}>
      {part('structure', LAYERS.BASE)}
      {part('detail', LAYERS.DETAIL)}
      {part('name', LAYERS.NAME)}
    </group>
  );
}

export function Interior({ debug, variant = 'v1' }: { debug: boolean; variant?: InteriorVariant }) {
  const { state, api } = useShipStage();
  const roomProps = variant === 'v2' ? { ...ROOM_PROPS, ...V2_ROOM_PROPS } : ROOM_PROPS;
  // 监控墙时默认相机不渲染，按它做射线拾取会点到看不见的舱室 → 关闭
  const canPick = debug && !isMonitorWall(state);
  const pick: PickFn = (id) =>
    canPick
      ? (e) => {
          e.stopPropagation();
          api.focusRoom(id);
        }
      : undefined;
  return (
    <group visible={state.mode === 'cutaway'}>
      {SEGMENTS.map((s) => (
        <Segment key={s.id} seg={s} pick={pick} roomProps={roomProps} />
      ))}
      <FrontFace />
      <Doors />
      <RoomCutMask />
      <FloorIndicators />
      <ElevatorCar />
      <LandingDoorsGlb />
    </group>
  );
}
