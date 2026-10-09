/* ============================================================
   10 层舱室组合：楼板（始终可见）+ 舱室外壳与道具（仅剖面模式可见，省 draw call）
   开放舱室（穹顶）与结霜休眠舱在外观模式下也可见。
   调试模式下点击舱室 → focusRoom。
   ============================================================ */
import type { ThreeEvent } from '@react-three/fiber';
import React from 'react';
import { DECK_ORDER, DECKS, ROOMS, deckFloorY, type RoomId } from '../../ship.config';
import { useShipStage } from '../../stage/ShipStageContext';
import { StaticBatch } from '../batch/StaticBatch';
import { Doors } from './Doors';
import { BlastHatch, ElevatorCar, ElevatorShaft, Slabs } from './ElevatorShaft';
import { BridgeProps, DomeProps } from './props/CommandProps';
import { CryoProps, FrostPods } from './props/CryoProps';
import { LogisticsProps, SecurityProps } from './props/GuardProps';
import { CounselProps, GalleyProps, HydroProps, MedbayProps, MessProps, QuartersProps } from './props/LivingProps';
import { CoreProps, EngineControlProps, WorkshopProps } from './props/PowerProps';
import { RoomShell } from './RoomShell';

const PROPS: Record<RoomId, React.ComponentType> = {
  dome: DomeProps,
  bridge: BridgeProps,
  hydro: HydroProps,
  galley: GalleyProps,
  mess: MessProps,
  medbay: MedbayProps,
  counsel: CounselProps,
  quarters: QuartersProps,
  logistics: LogisticsProps,
  security: SecurityProps,
  cryo: CryoProps,
  workshop: WorkshopProps,
  engine_control: EngineControlProps,
  core: CoreProps,
};

export function Decks({ debug }: { debug: boolean }) {
  const { state, api } = useShipStage();
  const cutaway = state.mode === 'cutaway';

  const pick = (id: RoomId) =>
    debug
      ? (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          api.focusRoom(id);
        }
      : undefined;

  return (
    <group>
      <Slabs />
      <FrostPods />
      {DECK_ORDER.map((d) => (
        <group key={d} position={[0, deckFloorY(d), 0]}>
          {DECKS[d].rooms.map((rid) => {
            const Props = PROPS[rid];
            return (
              <group key={rid} visible={cutaway || !!ROOMS[rid].open}>
                {/* 每舱一个合批根（cryo 也包，CryoProps 内部不改）；原墙面 mesh 隐藏但仍可被拾取 */}
                <StaticBatch>
                  <RoomShell id={rid} onPick={pick(rid)} />
                  <Props />
                </StaticBatch>
              </group>
            );
          })}
        </group>
      ))}
      <group visible={cutaway}>
        <ElevatorShaft />
        <ElevatorCar />
        <BlastHatch />
        {/* 分舱推拉门 + 电梯楼层门（随人 / 随轿厢开合） */}
        <Doors />
      </group>
    </group>
  );
}
