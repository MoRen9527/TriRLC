// meeting 视图层轻件白盒（§1408+§1412 调形·视图纯函数面）
// 覆盖: renderMessages 消息流视图（空面/行格式/seen diff [新] 标注）+
// renderMembers 成员状态视图（同流推导零第二事实源）+
// pollMessages 轮询一次（端点/双头鉴权/rows 透传/降级态）+
// resolvePollMs 间隔解析（兜底三律：缺省/显式恒覆盖/非法落缺省）。
// readline 循环壳=薄壳手测档（CEO 手测=验收主线照 T1 先例）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMessages, renderMembers, renderRoster, pollMessages, pollMembers, resolvePollMs } from '../src/cli/thc-meeting-tui.js';

test('TT-A1 renderMessages 消息流视图：空面读数+行格式+seen diff [新] 标注', () => {
  assert.match(renderMessages([]), /消息流空·0 条/);
  const rows = [
    { id: 'm-1', state: 'pending', kind: 'tophigh', from_seat: 'm-cos', to_seat: 'ceo', subject: '急件' },
    { id: 'm-2', state: 'ruling_done', kind: '流转', from_seat: 'ceo', to_seat: 'm-coo', subject: '派工' },
  ];
  const all = renderMessages(rows);
  assert.match(all, /●\x1b\[0m 流转 m-2·ceo→m-coo·派工 .*ruling_done/, '● 行流形（CC token·pending 黄/推进绿·state 行尾 gray 段）');
  assert.match(all, /m-1·m-cos→ceo·急件/);
  // seen diff：新到 [新]·已见零标注
  const seen = new Set(['m-1']);
  const diffed = renderMessages(rows, seen);
  assert.ok(!diffed.split('\n')[0].includes('[新]'), '已见零 [新]（行尾无标注·state 段插中间宽守）');
  assert.match(diffed, /派工 .*\[新\]/, 'state 段插中间宽匹配');
});

test('TT-A2 成员视图（§1458 b 件随改）：renderRoster 在册单维（名录驱动真源）+renderMembers 推导降级形', () => {
  // 在册单维（members 端点真源·名录文件序尊重·role 有则括注）
  const members = [{ seat: 'm-coo', role: 'COO' }, { seat: 'ceo' }, { seat: 'm-cos', role: 'COS' }];
  assert.match(renderRoster(members), /在册 3 席：m-coo\(COO\) · ceo · m-cos\(COS\)/);
  assert.match(renderRoster([]), /在册名录空/);
  // 推导降级形（members 端点拉败兜底·§1412 形如实注）
  const rows = [
    { id: 'm-1', from_seat: 'm-coo', to_seat: 'ceo' },
    { id: 'm-2', from_seat: 'm-cos', to_seat: 'm-coo' },
    { id: 'm-3', from_seat: 'ceo', to_seat: 'm-cos' },
  ];
  assert.match(renderMembers(rows), /在场席位（消息流推导降级·3）：ceo · m-coo · m-cos/, '去重+排序');
  assert.match(renderMembers([]), /成员面空/);
});

test('TT-A3 pollMessages 轮询一次：GET messages 端点+双头鉴权+rows 透传+降级态', async () => {
  const calls: { url: string; headers?: Record<string, string> }[] = [];
  const fetchFn = (async (url: unknown, init?: { headers?: Record<string, string> }) => {
    calls.push({ url: String(url), headers: init?.headers });
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: [{ id: 'm-1' }] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await pollMessages({ fetchFn, token: 'tk', fromSeat: 'ceo' });
  assert.equal(r.exitCode, 0);
  assert.equal(r.rows?.length, 1);
  assert.equal(r.rows?.[0]?.id, 'm-1');
  assert.match(calls[0]!.url, /\/v1\/council\/messages$/);
  assert.equal(calls[0]!.headers?.['x-tos-caller'], 'ceo');
  assert.equal(calls[0]!.headers?.['x-tos-caller-token'], 'tk');
  // 降级态（unreachable 零静默假成功）
  const failFn = (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch;
  const rf = await pollMessages({ fetchFn: failFn, token: 't' });
  assert.equal(rf.exitCode, 3);
  assert.match(rf.output, /TCOS unreachable/);
});

test('TT-A4 resolvePollMs 兜底三律：缺省 5000/显式恒覆盖/非法落缺省（下限 1s）', () => {
  assert.equal(resolvePollMs(undefined), 5000);
  assert.equal(resolvePollMs('8000'), 8000, '显式配置恒覆盖');
  assert.equal(resolvePollMs('500'), 5000, '低于下限 1s 落缺省（防打爆）');
  assert.equal(resolvePollMs('abc'), 5000, '非法落缺省');
});
