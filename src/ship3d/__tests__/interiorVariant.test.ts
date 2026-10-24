import { describe, expect, it } from 'vitest';
import { readStageParams } from '../ShipStage';
import { readInteriorVariant } from '../scene/interior_v2/variant';
import { V2_ROOM_IDS, V2_ROOM_PROPS } from '../scene/interior_v2/overrides';

describe('interior v2 switch', () => {
  it('defaults to v1', () => {
    expect(readInteriorVariant('')).toBe('v1');
    expect(readInteriorVariant('?page=ship')).toBe('v1');
    expect(readInteriorVariant('?page=ship&layout=portrait')).toBe('v1');
  });

  it('enables v2 via query', () => {
    expect(readInteriorVariant('?interior=v2')).toBe('v2');
    expect(readInteriorVariant('?page=ship&interior=v2&layout=landscape')).toBe('v2');
  });

  it('readStageParams carries interior', () => {
    expect(readStageParams('?page=ship').interior).toBe('v1');
    expect(readStageParams('?page=ship&interior=v2').interior).toBe('v2');
  });

  it('overrides all v2 rooms including vault (full ShipMap)', () => {
    expect([...V2_ROOM_IDS].sort()).toEqual(['armory', 'bridge', 'cabin_ali', 'cabin_chen', 'cabin_lin', 'cabin_lu', 'cabin_su', 'cabin_zhou', 'core', 'counsel', 'dome', 'engine_control', 'escape_bay', 'galley', 'hydro', 'logistics', 'medbay', 'mess', 'nav', 'security', 'vault', 'washroom', 'workshop']);
    expect(Object.keys(V2_ROOM_PROPS).sort()).toEqual(['armory', 'bridge', 'cabin_ali', 'cabin_chen', 'cabin_lin', 'cabin_lu', 'cabin_su', 'cabin_zhou', 'core', 'counsel', 'dome', 'engine_control', 'escape_bay', 'galley', 'hydro', 'logistics', 'medbay', 'mess', 'nav', 'security', 'vault', 'washroom', 'workshop']);
  });
});
