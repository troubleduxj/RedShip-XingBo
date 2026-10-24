import type { ComponentType } from 'react';
import type { RoomId } from '../../ship.config';
import { ArmoryV2 } from './props/ArmoryV2';
import { BridgeV2 } from './props/BridgeV2';
import { CounselV2 } from './props/CounselV2';
import { CabinZhouV2 } from './props/CabinZhouV2';
import { CabinAliV2, CabinChenV2, CabinLinV2, CabinLuV2, CabinSuV2 } from './props/CrewCabinV2';
import { CoreV2 } from './props/CoreV2';
import { DomeV2 } from './props/DomeV2';
import { EngineControlV2 } from './props/EngineControlV2';
import { EscapeBayV2 } from './props/EscapeBayV2';
import { GalleyV2 } from './props/GalleyV2';
import { HydroV2 } from './props/HydroV2';
import { LogisticsV2 } from './props/LogisticsV2';
import { MedbayV2 } from './props/MedbayV2';
import { MessV2 } from './props/MessV2';
import { NavV2 } from './props/NavV2';
import { SecurityV2 } from './props/SecurityV2';
import { VaultV2 } from './props/VaultV2';
import { WashroomV2 } from './props/WashroomV2';
import { WorkshopV2 } from './props/WorkshopV2';

/** Rooms upgraded in cabin-interior v2 (hard gate this sprint). */
export const V2_ROOM_IDS = [
  'bridge',
  'mess',
  'galley',
  'dome',
  'medbay',
  'cabin_zhou',
  'nav',
  'hydro',
  'engine_control',
  'core',
  'escape_bay',
  'security',
  'cabin_lu',
  'cabin_lin',
  'cabin_ali',
  'cabin_su',
  'cabin_chen',
  'workshop',
  'armory',
  'logistics',
  'counsel',
  'washroom',
  'vault',
] as const satisfies readonly RoomId[];

/** Parallel prop overrides - merge onto old ROOM_PROPS when interior=v2. */
export const V2_ROOM_PROPS: Partial<Record<RoomId, ComponentType>> = {
  bridge: BridgeV2,
  mess: MessV2,
  galley: GalleyV2,
  dome: DomeV2,
  medbay: MedbayV2,
  cabin_zhou: CabinZhouV2,
  nav: NavV2,
  hydro: HydroV2,
  engine_control: EngineControlV2,
  core: CoreV2,
  escape_bay: EscapeBayV2,
  security: SecurityV2,
  cabin_lu: CabinLuV2,
  cabin_lin: CabinLinV2,
  cabin_ali: CabinAliV2,
  cabin_su: CabinSuV2,
  cabin_chen: CabinChenV2,
  workshop: WorkshopV2,
  armory: ArmoryV2,
  logistics: LogisticsV2,
  counsel: CounselV2,
  washroom: WashroomV2,
  vault: VaultV2,
};
