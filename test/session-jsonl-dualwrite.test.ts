// DEM-041 批 1 白盒·会话 jsonl 真源写入面+双写 Sink 组合+开关门
// 验收锚①投影正身: messagesToEvents=sqlite 行↔jsonl 事件逐字段等值对照共用产形（DS-03）
// 跑法: node --import tsx --test test/session-jsonl-dualwrite.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SessionJsonlWriter, projectSlugFromCwd, messagesToEvents,
  resolveDualWriteGate, seatAllowed, type SessionLogEvent,
} from '../src/session-jsonl/writer.js';
import { makeDualSink, type SessionSinkLike } from '../src/session-jsonl/dual-sink.js';

function tmpRoot(): string {
  return mkdtempSync(join(tmpdir(), 'dem041-jsonl-'));
}

test('WJ-01 append 基形: 一行一 JSON+分桶路径 <root>/<slug>/<sessionId>.jsonl', () => {
  const root = tmpRoot();
  const w = new SessionJsonlWriter({ root, slug: projectSlugFromCwd('D:\\Code\\ai\\TriRLC') });
  const ev: SessionLogEvent = { type: 'session_meta', sessionId: 's1', ts: 'T0', kind: 'created', model: 'm', cwd: 'c' };
  w.append(ev);
  const p = w.filePathFor('s1');
  assert.ok(p.includes('D--Code-ai-TriRLC')); // slug 段在
  assert.ok(p.endsWith('s1.jsonl'));
  const lines = readFileSync(p, 'utf-8').trim().split('\n');
  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(lines[0]), ev);
});

test('WJ-02 六族映射: user/assistant+reasoning/tool_use/tool_result 判别·其余 role 跳过如实', () => {
  const msgs = [
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: 'a1', reasoning_content: 'think' },
    { role: 'assistant', content: '', tool_calls: '[{"fn":"x"}]' },
    { role: 'tool', content: 'result', tool_call_id: 'tc1' },
    { role: 'system', content: 'sys' }, // 跳过族
  ] as never[];
  const evs = messagesToEvents('s2', msgs as never, () => 'T1');
  assert.deepEqual(evs.map((e) => e.type), ['user', 'assistant', 'tool_use', 'tool_result']);
  const a = evs[1] as { reasoning?: string };
  assert.equal(a.reasoning, 'think'); // reasoning 面随 assistant 落
  assert.equal((evs[3] as { toolCallId: string }).toolCallId, 'tc1');
});

test('WJ-03 append-only 事件序: 多事件按序落行（真源流式面）', () => {
  const root = tmpRoot();
  const w = new SessionJsonlWriter({ root, slug: 'slugX' });
  w.append({ type: 'session_meta', sessionId: 's3', ts: 'T0', kind: 'created', model: 'm', cwd: 'c' });
  w.append({ type: 'user', sessionId: 's3', ts: 'T1', seq: 0, content: 'q' });
  w.append({ type: 'session_meta', sessionId: 's3', ts: 'T2', kind: 'status', status: 'completed' });
  const lines = readFileSync(w.filePathFor('s3'), 'utf-8').trim().split('\n');
  assert.equal(lines.length, 3);
  assert.equal(JSON.parse(lines[2]).kind, 'status'); // 序保真
});

test('WJ-04 写失败 swallow: 只读目录→onWriteError 回调+不 throw 不阻主链', () => {
  const root = tmpRoot();
  const w = new SessionJsonlWriter({ root, slug: 'bad' });
  // 造不可写形: slug 段替换为文件路径（mkdir 失败面）
  const blocker = join(root, 'bad');
  writeFileSync(blocker, 'x'); // 占位为文件→mkdirSync recursive 失败
  const errs: string[] = [];
  const w2 = new SessionJsonlWriter({ root, slug: 'bad', onWriteError: (_e, p) => errs.push(p) });
  w2.append({ type: 'user', sessionId: 's4', ts: 'T', seq: 0, content: 'x' }); // 不 throw
  assert.equal(errs.length, 1);
  assert.ok(errs[0].includes('s4.jsonl'));
});

test('DG-01 gate 缺省 off: 无 env=enabled false·seatAllowed 恒 false（回滚通道缺省形）', () => {
  const g = resolveDualWriteGate({});
  assert.equal(g.enabled, false);
  assert.equal(seatAllowed(g, 'm-fsd'), false);
});

test('DG-02 gate env 开+席位过滤: 名单内过/外拒/无席名从严拒', () => {
  const g = resolveDualWriteGate({ DEM041_JSONL_ENABLE: '1', DEM041_JSONL_SEATS: 'm-fsd, test-seat' });
  assert.equal(g.enabled, true);
  assert.deepEqual(g.seats, ['m-fsd', 'test-seat']);
  assert.equal(seatAllowed(g, 'm-fsd'), true);
  assert.equal(seatAllowed(g, 'm-cos'), false);
  assert.equal(seatAllowed(g, undefined), false); // 配置名单=无席名从严
});

test('DG-03 seats null=全部启用面过', () => {
  const g = resolveDualWriteGate({ DEM041_JSONL_ENABLE: '1' });
  assert.equal(g.seats, null);
  assert.equal(seatAllowed(g, 'any-seat'), true);
});

test('DS-01 dual sink 旁路形: gate off=返回原 sink 同引用零包装（零行为变化）', () => {
  const base: SessionSinkLike = { createSession() {}, saveMessages() {}, updateSessionStatus() {} };
  const root = tmpRoot();
  const w = new SessionJsonlWriter({ root, slug: 'x' });
  const out = makeDualSink(base, w, { gate: { enabled: false, seats: null } });
  assert.equal(out, base); // 同引用=零包装
});

test('DS-02 dual sink 活形: 三方法双落（sqlite spy+jsonl 文件对表）', () => {
  const calls: string[] = [];
  const base: SessionSinkLike = {
    createSession: (s) => calls.push(`create:${(s as { sessionId?: string; id?: string }).sessionId ?? (s as { id?: string }).id}`),
    saveMessages: (id) => calls.push(`save:${id}`),
    updateSessionStatus: (id, st) => calls.push(`status:${id}:${st}`),
  };
  const root = tmpRoot();
  const w = new SessionJsonlWriter({ root, slug: 'dual' });
  const sink = makeDualSink(base, w, { gate: { enabled: true, seats: null } });
  sink.createSession({ sessionId: 's5', model: 'm', cwd: 'c' } as never);
  sink.saveMessages('s5', [{ role: 'user', content: 'q' }] as never);
  sink.updateSessionStatus('s5', 'completed');
  assert.deepEqual(calls, ['create:s5', 'save:s5', 'status:s5:completed']); // sqlite 主链照走
  const p = w.filePathFor('s5');
  assert.ok(existsSync(p));
  const evs = readFileSync(p, 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(evs.map((e) => e.type), ['session_meta', 'user', 'session_meta']); // jsonl 同点并行落
});

test('DS-03 一致性投影正形: messagesToEvents 产形=事件行逐字段等值对照（验收锚①共用正身）', () => {
  const msgs = [{ role: 'assistant', content: 'hello', reasoning_content: 'r' }] as never[];
  const evs = messagesToEvents('s6', msgs as never, () => 'TT');
  // sqlite 行面字段→事件字段对照表（同源投影·无二义映射）
  assert.equal(evs[0].type, 'assistant');
  assert.equal((evs[0] as { content: string }).content, 'hello');
  assert.equal((evs[0] as { reasoning?: string }).reasoning, 'r');
  assert.equal(evs[0].sessionId, 's6');
  assert.equal(evs[0].ts, 'TT'); // 注入形
});
