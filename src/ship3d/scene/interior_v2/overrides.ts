import type { ComponentType } from 'react';
import type { RoomId } from '../../ship.config';
import { BridgeV2 } from './props/BridgeV2';
import { CabinZhouV2 } from './props/CabinZhouV2';
import { CabinAliV2, CabinChenV2, CabinLinV2, CabinLuV2, CabinSuV2 } from './props/CrewCabinV2';
import { CoreV2 } from './props/CoreV2';
import { BriefingV2 } from './props/BriefingV2';
import { EngineControlV2 } from './props/EngineControlV2';
import { GymV2 } from './props/GymV2';
import { EscapeBayV2 } from './props/EscapeBayV2';
import { ColdStoreV2 } from './props/ColdStoreV2';
import { HydroV2 } from './props/HydroV2';
import { LandingBayV2 } from './props/LandingBayV2';
import { LogisticsV2 } from './props/LogisticsV2';
import { MedbayV2 } from './props/MedbayV2';
import { MessV2 } from './props/MessV2';
import { VaultV2 } from './props/VaultV2';
import { WorkshopV2 } from './props/WorkshopV2';

/** Rooms upgraded in cabin-interior v2 (hard gate this sprint). */
export const V2_ROOM_IDS = [
  'bridge',
  'mess',
  'medbay',
  'cabin_zhou',
  'gym',
  'briefing',
  'landing_bay',
  'hydro',
  'engine_control',
  'core',
  'escape_bay',
  'cold_store',
  'cabin_lu',
  'cabin_lin',
  'cabin_ali',
  'cabin_su',
  'cabin_chen',
  'workshop',
  'logistics',
  'vault',
] as const satisfies readonly RoomId[];

/** Parallel prop overrides - merge onto old ROOM_PROPS when interior=v2. */
export const V2_ROOM_PROPS: Partial<Record<RoomId, ComponentType>> = {
  bridge: BridgeV2,
  mess: MessV2,
  medbay: MedbayV2,
  cabin_zhou: CabinZhouV2,
  gym: GymV2,
  briefing: BriefingV2,
  landing_bay: LandingBayV2,
  hydro: HydroV2,
  engine_control: EngineControlV2,
  core: CoreV2,
  escape_bay: EscapeBayV2,
  cold_store: ColdStoreV2,
  cabin_lu: CabinLuV2,
  cabin_lin: CabinLinV2,
  cabin_ali: CabinAliV2,
  cabin_su: CabinSuV2,
  cabin_chen: CabinChenV2,
  workshop: WorkshopV2,
  logistics: LogisticsV2,
  vault: VaultV2,
};
