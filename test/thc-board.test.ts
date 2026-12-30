// thc board CLI 白盒（§1581·CLI 面②——parse 旗族/动作分派/HTTP 注入缝/渲染投影——TUI 第三屏候 CPO keys 定形零涉）
// 覆盖: parseBoardArgs（get/set/缺参/非法 JSON/数组形拒/带值旗/--seat 缺省族）+runBoardAction
// （set POST body+双头 seat+写成输出/读拒/写拒 422 max_bytes 面读/达性败误差）+renderBoardSnapshot
// （零槽/摘要截断行形）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBoardArgs, runBoardAction, renderBoardSnapshot, BOARD_USAGE } from '../src/cli/thc-board.js';

// ── TB-A parse 族 ──

test('TB-A1 parseBoardArgs：get/set 正形+room 缺省+set JSON 预校验（非法/数组拒·零 422 盲发）', () => {
  const g = parseBoardArgs(['get']);
  assert.ok(g.ok && g.command.action.type === 'get' && g.command.action.room === 'room', 'get 正形+room 缺省');
  const gr = parseBoardArgs(['get', '--room', 'proj-x']);
  assert.ok(gr.ok && gr.command.action.type === 'get' && gr.command.action.room === 'proj-x', 'get --room 旗');
  const s = parseBoardArgs(['set', '{"status":"施工中"}', '--seat', 'c-duty-cos', '--room', 'r2']);
  assert.ok(s.ok, 'set 正形');
  if (s.ok && s.command.action.type === 'set') {
    assert.deepEqual(s.command.action.entry, { status: '施工中' }, 'entry 对象面');
    assert.equal(s.command.action.seat, 'c-duty-cos', '--seat 旗值');
    assert.equal(s.command.action.room, 'r2', '--room 旗值');
  }
  const sDefault = parseBoardArgs(['set', '{"a":1}']);
  assert.ok(sDefault.ok && sDefault.command.action.type === 'set' && sDefault.command.action.seat === 'ceo', 'seat 缺省=ceo（THC_TOS_CALLER 覆写族缺省）');
  const badJson = parseBoardArgs(['set', '{not-json']);
  assert.ok(!badJson.ok && badJson.reason.includes('JSON'), '非法 JSON=拒（CLI 预校验零盲发）');
  const arr = parseBoardArgs(['set', '[1,2]']);
  assert.ok(!arr.ok && arr.reason.includes('对象形'), '数组形=拒（对象形照守）');
  const noArg = parseBoardArgs(['set']);
  assert.ok(!noArg.ok && noArg.reason.includes('缺 entry'), 'set 缺参=拒');
  const unknown = parseBoardArgs(['del']);
  assert.ok(!unknown.ok && unknown.reason.includes('未知动作'), '未知动词=拒+USAGE');
  assert.ok(BOARD_USAGE.includes('thc --board get'), 'USAGE 正形在');
});

// ── TB-B run 族（fetchFn 注入缝·零真网）──

test('TB-B1 runBoardAction set：POST body 形+双头 seat=动作旗值+写成输出（覆盖写照役）', async () => {
  const calls: { url: string; init?: { method?: string; headers?: Record<string, string>; body?: string } }[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    calls.push({ url: String(url), init });
    return { ok: true, status: 200, json: async () => ({ ok: true, room: 'room', seat: 'c-duty-cos', updated_at: '2026-12-30T13:00:00.000Z' }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runBoardAction({ type: 'set', room: 'room', seat: 'c-duty-cos', entry: { status: '毕' } }, { fetchFn, baseUrl: 'http://127.0.0.1:8708', token: 'tk-test' });
  assert.equal(r.exitCode, 0, '写成 exit 0');
  assert.ok(r.output.includes('已写') && r.output.includes('覆盖写'), '写成输出面');
  const c = calls[0]!;
  assert.equal(c.init?.method, 'POST', 'POST 形');
  assert.ok(c.url.endsWith('/v1/council/board'), '端点面');
  const body = JSON.parse(c.init?.body ?? '{}') as Record<string, unknown>;
  assert.deepEqual(body, { room: 'room', entry: { status: '毕' } }, 'body=room+entry（body.seat 零传——server 零代写=双头 seat 面）');
  assert.equal(c.init?.headers?.['x-tos-caller'], 'c-duty-cos', '双头 caller=动作旗 seat');
  assert.equal(c.init?.headers?.['x-tos-caller-token'], 'tk-test', 'token 双头（值面零进 log）');
});

test('TB-B2 runBoardAction get：GET 快照+渲染行形+读拒/写拒 422 面读/达性败误差（exit 1 非零）', async () => {
  const fetchFn = (async (url: unknown, init?: { method?: string }) => {
    if (init?.method === 'POST') return { ok: false, status: 422, json: async () => ({ ok: false, error: 'entry_too_large', max_bytes: 300 }) } as unknown as Response;
    if (String(url).includes('board')) return { ok: true, status: 200, json: async () => ({ ok: true, slots: [{ seat: 'ceo', entry: { status: '毕' }, updated_at: '2026-12-30T13:00:00.000Z' }, { seat: 'm-cto', entry: { blob: 'y'.repeat(200) }, updated_at: '2026-12-30T12:00:00.000Z' }] }) } as unknown as Response;
    return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
  }) as unknown as typeof fetch;
  const g = await runBoardAction({ type: 'get', room: 'room' }, { fetchFn, token: 't' });
  assert.equal(g.exitCode, 0, 'get 成');
  assert.match(g.output, /\[\d{2}:\d{2}\] ceo: \{/, '槽行渲染（[hh:mm] seat: entry 摘要形·hhmm 本地时区面零硬编码）');
  assert.match(g.output, /\[\d{2}:\d{2}\] m-cto:/, '双槽双行（m-cto 槽在）');
  assert.ok(g.output.length < 260, '摘要截断（120 上限·m-cto 长条目截尾）');
  const w422 = await runBoardAction({ type: 'set', room: 'room', seat: 'ceo', entry: { blob: 'x' } }, { fetchFn, token: 't' });
  assert.equal(w422.exitCode, 1, '写拒 exit 1 非零');
  assert.ok(w422.output.includes('entry_too_large') && w422.output.includes('300'), '422 error+max_bytes 面读');
  const dead = await runBoardAction({ type: 'get', room: 'room' }, { fetchFn: (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch, token: 't' });
  assert.equal(dead.exitCode, 1, '达性败 exit 1');
  assert.ok(dead.output.includes('读败'), '误差面（零静默）');
});
