import { describe, expectTypeOf, it } from 'vitest';
import type { RoomId as ShipRoomId } from '@/ship3d/ship.config';
import type { LegacyRoomId, RoomId } from '@/types';

describe('P20 RoomId 统一', () => {
  it("'@/types' 的 RoomId 就是 ship.config 的 RoomId", () => {
    expectTypeOf<RoomId>().toEqualTypeOf<ShipRoomId>();
  });

  it('LegacyRoomId 保留 2.0 原型页的 5 个旧房间', () => {
    expectTypeOf<LegacyRoomId>().toEqualTypeOf<'bridge' | 'habitat' | 'mess' | 'reactor' | 'medbay'>();
  });
});
