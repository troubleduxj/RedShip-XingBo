import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLIENT_MESSAGE_FIELDS,
  ENUMS,
  MESSAGE_FIELDS,
  PATTERNS,
  encodeClient,
  isClientMessage,
  isServerMessage,
  parseServerMessage,
  type ClientMessage,
} from '../protocol';
import { ROOT, fixtureFiles, serverFixture } from './fixtures';

const BACKEND_SCHEMA = path.resolve(ROOT, 'backend/redship_engine/schemas/ws_protocol_schema.json');
const FRONT_SCHEMA = path.resolve(ROOT, 'src/live/ws_protocol.schema.json');
const schema = JSON.parse(readFileSync(BACKEND_SCHEMA, 'utf8')) as {
  $defs: Record<string, { enum?: unknown[]; pattern?: string; required?: string[]; properties?: Record<string, unknown>; oneOf?: { $ref: string }[] }>;
};
const defs = schema.$defs;
const refs = (name: string) => defs[name].oneOf!.map((r) => r.$ref.replace('#/$defs/', '')).sort();
const sorted = (xs: readonly string[]) => [...xs].sort();

describe('协议对照（前端 ↔ 后端 schema）', () => {
  it('ws_protocol.schema.json 与后端 schema 逐字节相同', () => {
    expect(readFileSync(FRONT_SCHEMA).equals(readFileSync(BACKEND_SCHEMA))).toBe(true);
  });

  it.each(Object.keys(ENUMS))('枚举 %s 与 schema 一致', (k) => {
    expect([...ENUMS[k as keyof typeof ENUMS]]).toEqual(defs[k].enum);
  });

  it.each(Object.keys(PATTERNS))('模式 %s 与 schema 一致', (k) => {
    expect(PATTERNS[k as keyof typeof PATTERNS]).toBe(defs[k].pattern);
  });

  it('服务端 / 客户端消息种类与 schema oneOf 一致', () => {
    expect(sorted(Object.keys(MESSAGE_FIELDS))).toEqual(refs('server_message'));
    expect(sorted(Object.keys(CLIENT_MESSAGE_FIELDS).map((t) => `client_${t}`))).toEqual(refs('client_message'));
  });

  const cases = [
    ...Object.entries(MESSAGE_FIELDS).map(([t, f]) => [t, t, f] as const),
    ...Object.entries(CLIENT_MESSAGE_FIELDS).map(([t, f]) => [`client_${t}`, t, f] as const),
  ];
  it.each(cases)('MESSAGE_FIELDS %s：required / properties 与 schema 相等', (def, _t, f) => {
    expect(sorted(f.required)).toEqual(sorted(defs[def].required!));
    expect(sorted([...f.required, ...f.optional])).toEqual(sorted(Object.keys(defs[def].properties!)));
  });
});

describe('共享 fixtures 两端结论相同', () => {
  const server = fixtureFiles('server');
  const client = fixtureFiles('client');
  const invalid = fixtureFiles('invalid');

  it('样例数量：server 覆盖 16 种消息、client 6 个、invalid ≥ 10 个', () => {
    expect(server.map((f) => f.name.replace('.json', '')).sort()).toEqual(sorted(Object.keys(MESSAGE_FIELDS)));
    expect(client.length).toBe(6);
    expect(invalid.length).toBeGreaterThanOrEqual(10);
  });

  it.each(server.map((f) => [f.name, f.text]))('server/%s 被 parseServerMessage 接受', (_n, text) => {
    const m = parseServerMessage(text);
    expect(m).not.toBeNull();
    expect(m).toEqual(JSON.parse(text));
  });

  it.each(client.map((f) => [f.name, f.text]))('client/%s 合法且 encodeClient 往返相等', (_n, text) => {
    const x = JSON.parse(text) as ClientMessage;
    expect(isClientMessage(x)).toBe(true);
    expect(JSON.parse(encodeClient(x))).toEqual(x);
  });

  it.each(invalid.map((f) => [f.name, f.text]))('invalid/%s 两种守卫都拒绝', (_n, text) => {
    expect(parseServerMessage(text)).toBeNull();
    expect(isClientMessage(JSON.parse(text))).toBe(false);
  });
});

describe('parseServerMessage 守卫细则', () => {
  const ok = (m: unknown) => parseServerMessage(JSON.stringify(m)) !== null;

  it('非 JSON / 非对象 / 未知 type / v ≠ 1 / 多余字段 → null', () => {
    expect(parseServerMessage('{')).toBeNull();
    expect(parseServerMessage('null')).toBeNull();
    expect(parseServerMessage('[]')).toBeNull();
    expect(ok({ type: 'toString', v: 1, seq: 0, ts: 0 })).toBe(false);
    expect(ok(serverFixture('pong', { v: 2 }))).toBe(false);
    expect(ok(serverFixture('pong', { extra: 1 }))).toBe(false);
    expect(ok(serverFixture('pong'))).toBe(true);
  });

  it('嵌套对象也拒绝多余字段、缺字段与错误枚举', () => {
    const r = serverFixture('round');
    expect(ok({ ...r, crew: [{ ...r.crew[0], mood: 'x' }] })).toBe(false);
    const { token: _t, ...noToken } = r.crew[0];
    expect(ok({ ...r, crew: [noToken] })).toBe(false);
    expect(ok({ ...r, crew: [{ ...r.crew[0], room: 'captain_quarters' }] })).toBe(false);
    expect(ok({ ...r, crew: [{ ...r.crew[0], reason: 'fallback:Mess' }] })).toBe(false);
    expect(ok({ ...r, crew: [{ ...r.crew[0], reason: 'fallback:mess' }] })).toBe(true);
    expect(ok({ ...r, crew: [...r.crew, r.crew[0]] })).toBe(false);
  });

  it('字符串上限按码点计、整数不接受小数、seq 不接受负数', () => {
    const d = serverFixture('dialogue');
    expect(ok({ ...d, line: '读'.repeat(120) })).toBe(true);
    expect(ok({ ...d, line: '读'.repeat(121) })).toBe(false);
    expect(ok({ ...d, line: '𝄞'.repeat(120) })).toBe(true);
    expect(ok({ ...d, line: '' })).toBe(false);
    expect(ok({ ...d, duration_ms: 2500.5 })).toBe(false);
    expect(ok({ ...d, seq: -1 })).toBe(false);
    expect(ok({ ...d, event_id: 'evt' })).toBe(false);
    expect(ok({ ...d, event_id: 'EVT_X' })).toBe(true);
  });

  it('director_rules：focus_room 需 room、follow 需 crew、deck 需 deck', () => {
    const d = serverFixture('director');
    const { room: _r, ...noRoom } = d;
    expect(ok(noRoom)).toBe(false);
    expect(ok({ ...noRoom, cmd: 'follow' })).toBe(false);
    expect(ok({ ...noRoom, cmd: 'follow', crew: 'lu_ye' })).toBe(true);
    expect(ok({ ...noRoom, cmd: 'deck' })).toBe(false);
    expect(ok({ ...noRoom, cmd: 'deck', deck: 'B' })).toBe(true);
    expect(ok({ ...noRoom, cmd: 'auto' })).toBe(true);
  });

  it('isServerMessage 不接受客户端消息，isClientMessage 不接受服务端消息', () => {
    expect(isServerMessage({ type: 'ping', v: 1 })).toBe(false);
    expect(isClientMessage(serverFixture('director'))).toBe(false);
  });

  it('encodeClient 拒绝不合规消息（空 token、坏 user_id）', () => {
    expect(() => encodeClient({ type: 'hello', v: 1, role: 'stage', token: '' })).toThrow();
    expect(() => encodeClient({ type: 'vote', v: 1, event_id: 'EVT_X', option_id: 'A', user_id: 'a b' })).toThrow();
  });
});
