import { describe, expect, it } from 'vitest';
import { ROOM_IDS } from '../ship.config';
import { ROOM_PROPS, ROOM_PROP_IDS } from '../scene/interior/roomProps';
import { readStageParams } from '../ShipStage';

/* v1 内装已删除：现在只有 roomProps.ts 这一套映射，RoomId 与组件必须一一对应。
   少一个键 tsc 会报，多一个键 / 漏改名字由这里兜住。 */
describe('舱室道具映射（单套）', () => {
  it('每个 RoomId 都有道具组件，且没有多余键', () => {
    expect([...ROOM_PROP_IDS].sort()).toEqual([...ROOM_IDS].sort());
    for (const id of ROOM_IDS) expect(ROOM_PROPS[id], id).toBeTruthy();
  });

  it('舞台参数不再有 interior 变体', () => {
    const expected = { layout: 'portrait', debug: false, observer: false };
    expect(readStageParams('?page=ship')).toEqual(expected);
    expect(readStageParams('?page=ship&interior=v1')).toEqual(expected);
    expect(readStageParams('?page=ship&interior=v2')).toEqual(expected);
  });
});
