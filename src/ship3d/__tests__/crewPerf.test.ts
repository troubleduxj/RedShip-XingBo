import { describe, expect, it } from 'vitest';
import { CREW, CREW_ANIM } from '../crew.config';
import { CrewPerfStore, stressTier } from '../stage/crewPerf';

describe('stressTier', () => {
  it.each([
    [0, 'calm'], [29.99, 'calm'], [30, 'elevated'], [59.99, 'elevated'], [60, 'high'], [79.99, 'high'], [80, 'critical'], [100, 'critical'],
  ] as const)('%d → %s', (v, t) => {
    expect(stressTier(v)).toBe(t);
  });
  it('档位下界与后端 stress.bands 一致', () => {
    expect(CREW_ANIM.stressBands).toEqual({ calm: 0, elevated: 30, high: 60, critical: 80 });
  });
});

describe('CrewPerfStore', () => {
  it('初值 = mock 基线；setStress 夹到 [0, 100]', () => {
    const p = new CrewPerfStore();
    for (const c of CREW) expect(p.stressOf(c.id)).toBe(CREW_ANIM.stressMock[c.id]);
    p.setStress('a_li', 140);
    expect(p.stressOf('a_li')).toBe(100);
    p.setStress('a_li', -5);
    expect(p.stressOf('a_li')).toBe(0);
    p.setStress('a_li', Number.NaN);
    expect(p.stressOf('a_li')).toBe(0);
  });

  it('mock 漂移在 [0, 100] 且在基线 ± amp 内；被驱动的人不漂移', () => {
    const p = new CrewPerfStore();
    p.setStress('lu_ye', 90);
    const seen = new Set<number>();
    for (let t = 0; t < 200; t += 0.5) {
      p.tick(t);
      for (const c of CREW) {
        const v = p.stressOf(c.id);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
        if (c.id === 'lu_ye') expect(v).toBe(90);
        else expect(Math.abs(v - CREW_ANIM.stressMock[c.id])).toBeLessThanOrEqual(CREW_ANIM.stressDrift.amp + 1e-9);
      }
      seen.add(Math.round(p.stressOf('zhou_shenxing')));
    }
    expect(seen.size).toBeGreaterThan(10);
    expect(p.isDriven('lu_ye')).toBe(true);
  });

  it('applyStress 批量写入并标记驱动；setMock(true) 恢复漂移，setMock(false) 冻结', () => {
    const p = new CrewPerfStore();
    p.applyStress({ su_yan: 72, chen_mo: 10 });
    expect(p.stressOf('su_yan')).toBe(72);
    expect(p.isDriven('chen_mo')).toBe(true);
    p.tick(13);
    expect(p.stressOf('su_yan')).toBe(72);
    p.setMock(true);
    p.tick(13);
    expect(p.isDriven('su_yan')).toBe(false);
    expect(p.stressOf('su_yan')).not.toBe(72);
    p.setMock(false);
    const v = p.stressOf('zhou_shenxing');
    p.tick(31);
    expect(p.stressOf('zhou_shenxing')).toBe(v);
  });

  it('信物队列：入队 / 取出，连点上限', () => {
    const p = new CrewPerfStore();
    expect(p.hasToken('lin_zhiwan')).toBe(false);
    expect(p.takeToken('lin_zhiwan')).toBe(false);
    p.requestToken('lin_zhiwan');
    expect(p.hasToken('lin_zhiwan')).toBe(true);
    expect(p.hasToken('su_yan')).toBe(false);
    expect(p.takeToken('lin_zhiwan')).toBe(true);
    expect(p.hasToken('lin_zhiwan')).toBe(false);
    for (let i = 0; i < 10; i++) p.requestToken('su_yan');
    let n = 0;
    while (p.takeToken('su_yan')) n++;
    expect(n).toBe(CREW_ANIM.tokenQueueMax);
  });

  it('setTalking / isTalking', () => {
    const p = new CrewPerfStore();
    p.setTalking('chen_mo', true);
    expect(p.isTalking('chen_mo')).toBe(true);
    expect(p.isTalking('a_li')).toBe(false);
    p.setTalking('chen_mo', false);
    expect(p.isTalking('chen_mo')).toBe(false);
  });

  it('animRate：按每秒 countAnim 次数结算', () => {
    const p = new CrewPerfStore();
    p.tick(0);
    for (let i = 0; i < 120; i++) p.countAnim();
    p.tick(1);
    expect(p.animRate).toBe(120);
    p.tick(2);
    expect(p.animRate).toBe(0);
  });
});
