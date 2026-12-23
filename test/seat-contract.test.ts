// ── Seat Contract 正形测试（DEM-055 批 1 P1.1）──
// 六上行族 schema 解析 + 两下行构造 + fail-closed 拒形 + 版本位。
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SEAT_CONTRACT_VERSION,
  parseSeatUpstreamFrame,
  buildUserEnvelope,
  buildInterruptEnvelope,
} from '../src/contracts/seat-contract.js';

describe('seat contract P1.1 — 上行六族解析', () => {
  it('system:init 正形（session_id 必填·可选字段随形）', () => {
    const r = parseSeatUpstreamFrame('{"type":"system","subtype":"init","session_id":"s1","model":"m","tools":["a","b"]}');
    assert.equal(r.ok, true);
    if (r.ok && r.frame.type === 'system') {
      assert.equal(r.frame.session_id, 's1');
      assert.equal(r.frame.model, 'm');
      assert.deepEqual(r.frame.tools, ['a', 'b']);
    } else assert.fail('should be init frame');
  });

  it('assistant 正形（message.content 提取）', () => {
    const r = parseSeatUpstreamFrame('{"type":"assistant","message":{"role":"assistant","content":"hi"},"session_id":"s1"}');
    assert.equal(r.ok, true);
    if (r.ok && r.frame.type === 'assistant') assert.equal(r.frame.message.content, 'hi');
    else assert.fail();
  });

  it('stream_event/tool_call/tool_result 正形（turn 随形）', () => {
    const a = parseSeatUpstreamFrame('{"type":"stream_event","delta":"x","turn":2}');
    assert.equal(a.ok && a.frame.type === 'stream_event' && (a.frame as { turn?: number }).turn, 2);
    const b = parseSeatUpstreamFrame('{"type":"tool_call","name":"ls","arguments":"{}","turn":1}');
    assert.equal(b.ok && b.frame.type === 'tool_call' && b.frame.name, 'ls');
    const c = parseSeatUpstreamFrame('{"type":"tool_result","is_error":true,"content":"boom"}');
    assert.equal(c.ok && c.frame.type === 'tool_result' && c.frame.is_error, true);
  });

  it('result 正形（可选族齐收）', () => {
    const r = parseSeatUpstreamFrame('{"type":"result","subtype":"success","is_error":false,"num_turns":1,"result":"ok","session_id":"s"}');
    assert.equal(r.ok, true);
    if (r.ok && r.frame.type === 'result') {
      assert.equal(r.frame.result, 'ok');
      assert.equal(r.frame.is_error, false);
      assert.equal(r.frame.num_turns, 1);
    } else assert.fail();
  });
});

describe('seat contract — fail-closed 拒形（不认识的帧显式 reason）', () => {
  it('空行/非 JSON/无 type → empty/invalid_json/unknown_type', () => {
    assert.equal(parseSeatUpstreamFrame('').reason, 'empty');
    assert.equal(parseSeatUpstreamFrame('   ').reason, 'empty');
    assert.equal(parseSeatUpstreamFrame('not-json{').reason, 'invalid_json');
    const noType = parseSeatUpstreamFrame('{"foo":1}');
    assert.equal(noType.ok, false);
    if (!noType.ok) assert.equal(noType.reason, 'unknown_type');
  });

  it('未知 type 显式拒（fail-closed·禁静默吞）', () => {
    const r = parseSeatUpstreamFrame('{"type":"mystery_frame","x":1}');
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.reason, 'unknown_type');
      assert.ok(r.detail?.includes('mystery_frame'));
    }
  });

  it('schema 缺字段拒：system 无 session_id / assistant 无 message.content / stream_event 无 delta / tool_call 无 name', () => {
    assert.equal(parseSeatUpstreamFrame('{"type":"system","subtype":"init"}').reason, 'schema_mismatch');
    assert.equal(parseSeatUpstreamFrame('{"type":"assistant"}').reason, 'schema_mismatch');
    assert.equal(parseSeatUpstreamFrame('{"type":"stream_event"}').reason, 'schema_mismatch');
    assert.equal(parseSeatUpstreamFrame('{"type":"tool_call"}').reason, 'schema_mismatch');
  });

  it('tool_result 宽容形（可选族缺省=默认值不拒）', () => {
    const r = parseSeatUpstreamFrame('{"type":"tool_result"}');
    assert.equal(r.ok, true);
    if (r.ok && r.frame.type === 'tool_result') assert.equal(r.frame.is_error, false);
  });
});

describe('seat contract — 下行构造', () => {
  it('buildUserEnvelope：四键正形+尾换行（与现役 deliverSeat envelope 字节一致）', () => {
    const s = buildUserEnvelope('你好', 'sess_x');
    const obj = JSON.parse(s.trim());
    assert.deepEqual(obj, { type: 'user', message: { role: 'user', content: '你好' }, session_id: 'sess_x', parent_tool_use_id: null });
    assert.ok(s.endsWith('\n'));
    // 中文经 UTF-8 字节形无损（现役 stdin.write(Buffer.from(...,'utf-8')) 消费）
    assert.ok(Buffer.from(s, 'utf-8').toString('utf-8').includes('你好'));
  });

  it('buildInterruptEnvelope：interrupt 三键正形', () => {
    const obj = JSON.parse(buildInterruptEnvelope('turn-1').trim());
    assert.deepEqual(obj, { type: 'control_request', request_id: 'turn-1', request: { subtype: 'interrupt' } });
  });

  it('版本位：SEAT_CONTRACT_VERSION semver 形在案', () => {
    assert.match(SEAT_CONTRACT_VERSION, /^\d+\.\d+\.\d+$/);
  });
});

// ── P1.2 message journal（v1 卷定形：ts/from/to/summary/message_id/outcome+幂等）──
import { MessageJournalIndex, appendMessageJournal, journalPathFor } from '../src/contracts/message-journal.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('P1.2 message journal — jsonl 五字段+幂等双投抑制', () => {
  it('record 落盘五字段齐（D-46：summary 截断 200）+index 查重', () => {
    const dir = mkdtempSync(join(tmpdir(), 'p12-journal-'));
    try {
      const idx = new MessageJournalIndex(dir);
      assert.equal(idx.has('m1'), false);
      assert.equal(idx.record(dir, { from: 'tui', to: 'r-cos', summary: 's'.repeat(300), message_id: 'm1', outcome: 'delivered' }), true);
      assert.equal(idx.has('m1'), true);
      const line = JSON.parse(readFileSync(journalPathFor(dir), 'utf-8').trim());
      assert.equal(line.message_id, 'm1');
      assert.equal(line.from, 'tui');
      assert.equal(line.to, 'r-cos');
      assert.equal(line.outcome, 'delivered');
      assert.equal(line.summary.length, 200); // 截断
      assert.ok(typeof line.ts === 'string' && line.ts.length > 0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('启动加载既有 journal 建 index（跨进程幂等）+空 message_id 拒记', () => {
    const dir = mkdtempSync(join(tmpdir(), 'p12-journal2-'));
    try {
      appendMessageJournal(dir, { ts: 't', from: 'a', to: 'b', summary: 's', message_id: 'm-legacy', outcome: 'delivered' });
      const idx = new MessageJournalIndex(dir);
      assert.equal(idx.has('m-legacy'), true);
      assert.equal(idx.record(dir, { from: 'a', to: 'b', summary: '', message_id: '', outcome: 'delivered' }), false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('duplicate_suppressed outcome 落盘形（deliver 抑制路径载荷对表）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'p12-journal3-'));
    try {
      const idx = new MessageJournalIndex(dir);
      idx.record(dir, { from: 'daemon', to: 'r-fsd', summary: 'x', message_id: 'dup1', outcome: 'delivered' });
      idx.record(dir, { from: 'daemon', to: 'r-fsd', summary: 'x', message_id: 'dup1', outcome: 'duplicate_suppressed' });
      const lines = readFileSync(journalPathFor(dir), 'utf-8').trim().split('\n');
      assert.equal(lines.length, 2);
      assert.equal(JSON.parse(lines[1]!).outcome, 'duplicate_suppressed');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
