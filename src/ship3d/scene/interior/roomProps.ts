/* ============================================================
   舱室 → 道具组件映射（唯一一套）。
   v4.5 起 v1 的内装已删除，这里的 20 个组件就是全部；新增舱室时
   必须同时给出 RoomId 与这里的映射，否则 tsc 会直接报缺键。
   ============================================================ */
import type { ComponentType } from 'react';
import type { RoomId } from '../../ship.config';
import { BridgeV2 } from './props/BridgeV2';
import { BriefingV2 } from './props/BriefingV2';
import { CabinAliV2, CabinChenV2, CabinLinV2, CabinLuV2, CabinSuV2, CabinZhouV2 } from './props/CrewCabinV2';
import { ColdStoreV2 } from './props/ColdStoreV2';
import { CoreV2 } from './props/CoreV2';
import { EngineControlV2 } from './props/EngineControlV2';
import { EscapeBayV2 } from './props/EscapeBayV2';
import { GymV2 } from './props/GymV2';
import { HydroV2 } from './props/HydroV2';
import { LandingBayV2 } from './props/LandingBayV2';
import { LogisticsV2 } from './props/LogisticsV2';
import { MedbayV2 } from './props/MedbayV2';
import { MessV2 } from './props/MessV2';
import { VaultV2 } from './props/VaultV2';
import { WorkshopV2 } from './props/WorkshopV2';

export const ROOM_PROPS: Record<RoomId, ComponentType> = {
  engine_control: EngineControlV2,
  workshop: WorkshopV2,
  hydro: HydroV2,
  cold_store: ColdStoreV2,
  mess: MessV2,
  core: CoreV2,
  logistics: LogisticsV2,
  medbay: MedbayV2,
  gym: GymV2,
  briefing: BriefingV2,
  bridge: BridgeV2,
  cabin_zhou: CabinZhouV2,
  cabin_lu: CabinLuV2,
  cabin_lin: CabinLinV2,
  cabin_ali: CabinAliV2,
  cabin_su: CabinSuV2,
  cabin_chen: CabinChenV2,
  escape_bay: EscapeBayV2,
  landing_bay: LandingBayV2,
  vault: VaultV2,
};

/** 覆盖检查用：与 RoomId 全集逐项对齐 */
export const ROOM_PROP_IDS = Object.keys(ROOM_PROPS) as RoomId[];
