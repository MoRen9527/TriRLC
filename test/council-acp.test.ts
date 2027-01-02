// council-acp 白盒（§1530·三族照令：连接态机/喂入滤/应答回收——真链路活体=部署毕 CEO 复测面）
// 覆盖: AcpClient wire 行解（ndjson JSON-RPC 响应匹配/update 回调/requestPermission deny 拒形/
// 非法行零炸）+parseSeatBinding env 映射（零硬编码·零绑定守卫）+filterFeedView（准入滤双维+kind
// 双滤+smoke 标题滤）+runCouncilPollOnce 单拍（拉/滤/seen 去重/回喂守卫/喂入 prompt 载荷/回收
// POST body from=c-duty·to=room·kind=chat/空应答零回收/拉败误差面）+resolveCouncilAcpConfig
// 兜底三律。守护壳常驻循环=薄档手测（部署毕活体验证）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { AcpClient, parseSeatBinding, redactSensitiveText, summarizeThoughtText, summarizeToolCall } from '../src/council-acp/acp-client.js';
import {
  filterFeedView, runCouncilPollOnce, resolveCouncilAcpConfig, parseCallerSeatNames,
  feedAndCollect, createFeedChain, acquireDaemonPidLock, loadSeen, persistSeen,
  SEEN_PERSIST_MAX, reChainDepth, isProclamation,
  isDutySeat, isExplicitlyMentioned, isDutyCrossReplyBlocked,
  SlidingWindowCircuitBreaker, resolveCircuitBreakerConfig,
  createFeedGateContext, evaluateFeedAdmission, handleCouncilWsMessage,
  isSilentReply, extractRefId, buildKnownSeats,
} from '../src/council-acp/daemon.js';

// ── CA-A 连接态机族 ──

test('CA-A1 AcpClient wire 行解：响应 id 匹配+session/update 回调+requestPermission deny 拒形', async () => {
  const c = new AcpClient('dsh', '/tmp/x');   // 零 connect=零真 spawn（白盒只走 wire 行解面）
  // 响应 id 匹配（request 发出后 wire 行回——零 spawn 面单行走线）
  const rp = c.request('initialize', { protocolVersion: 1 });
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: 1, agentCapabilities: {} } }));
  const r = await rp;
  assert.equal(r.protocolVersion, 1, 'initialize 响应匹配');
  // 错误响应=reject
  const rp2 = c.request('session/resume', { sessionId: 'x' });
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 2, error: { code: -32000, message: 'resume 拒' } }));
  await assert.rejects(rp2, /acp rpc 错误/, '错误响应 reject');
  // requestPermission=deny 回（零放行 fail-closed）——响应行回写断言经 state 面（proc 零=sendLine 零炸降级）
  assert.doesNotThrow(() => c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'session/requestPermission', params: {} })), 'requestPermission deny 零炸');
  // 非法行零炸
  assert.doesNotThrow(() => c.onWireLine('not-json'), '非法行降级照守');
  assert.doesNotThrow(() => c.onWireLine(''), '空行零炸');
});

test('CA-A2 session/update 回调：agent_message_chunk 消费+机制面零消费（席零噪声）', async () => {
  const c = new AcpClient('dsh', '/tmp/x');
  let chunks: string[] = [];
  c.onWireLine;   // 引用照守
  // updateHandler 经 prompt 注入（白盒=直调内部面——经 onWireLine 分派）
  const p = (c as unknown as { updateHandler: ((p: Record<string, unknown>) => void) | null }).updateHandler;
  assert.equal(p, null, '初态零 handler');
  // 模拟 prompt 挂 handler 后走 wire 行
  const fakeClient = c as unknown as { updateHandler: ((p: Record<string, unknown>) => void) | null };
  fakeClient.updateHandler = (params) => {
    const upd = (params.update ?? {}) as Record<string, unknown>;
    if (upd.sessionUpdate === 'agent_message_chunk') chunks.push(String((upd.content as Record<string, unknown>)?.text ?? ''));
  };
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '应答文' } } } }));
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '思考面' } } } }));
  assert.deepEqual(chunks, ['应答文'], '仅 agent_message_chunk 消费（thought 面机制零消费·席零噪声）');
});

test('CA-A3 parseSeatBinding env 映射（零硬编码）+零绑定守卫（0.9.17 两元形随改）', () => {
  const m = parseSeatBinding('c-duty-cos:r-duty-cos, c-duty-coo:r-duty-coo');
  assert.equal(m.get('c-duty-cos')?.session, 'r-duty-cos', '旧形 session 位（两元形对象值）');
  assert.equal(m.get('c-duty-coo')?.session, 'r-duty-coo');
  assert.equal(m.get('c-duty-cos')?.profile, 'acp', '旧形回退 profile=acp 缺省');
  assert.equal(m.size, 2);
  assert.equal(parseSeatBinding(undefined).size, 0, '缺省零绑定（零硬编码兜底·守护退出守卫）');
  assert.equal(parseSeatBinding('').size, 0);
  assert.equal(parseSeatBinding('bad-shape').size, 0, '畸形对零入（fail-closed）');
});

// ── CA-B 喂入滤族 ──

test('CA-B1 filterFeedView 准入滤（双维复合+kind 双滤+smoke 标题滤——0.9.10/0.9.12 同族照守）', () => {
  const known = new Set(['room', 'c-duty-cos', 'ceo', 'c-duty-coo', 'm-cos']);
  const rows: Record<string, unknown>[] = [
    { msg_id: 'f1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '房聊' },
    { msg_id: 'f2', from_seat: 'ceo', to_seat: 'c-duty-cos', kind: 'chat', subject: '点名我' },
    { msg_id: 'f3', from_seat: 'ceo', to_seat: 'c-duty-coo', kind: 'chat', subject: '点他席' },
    { msg_id: 'f4', from_seat: 'm-cos', to_seat: 'room', kind: 'chat', subject: '成员席房聊' },
    { msg_id: 'f5', from_seat: 'm-stranger', to_seat: 'room', kind: 'chat', subject: '非成员房聊' },
    { msg_id: 'f6', from_seat: 'ceo', to_seat: 'room', kind: 'test', subject: '自测信' },
    { msg_id: 'f7', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '【SMOKE TEST】x' },
  ];
  const view = filterFeedView(rows, 'c-duty-cos', known);
  assert.deepEqual(view.map((r) => r.msg_id), ['f1', 'f2', 'f4'], 'room 在+点名我在+成员房聊在·点他席出（f3）+非成员出（f5）+kind=test 出（f6）+smoke 标题出（f7）');
});

// ── CA-C 应答回收族 ──

function mkMockClient(replies: string[]): { client: import('../src/council-acp/daemon.js').AcpClientLike; prompts: { subject: string; body?: string }[] } {
  const prompts: { subject: string; body?: string }[] = [];
  let i = 0;
  return {
    prompts,
    client: {
      connect: async () => 'r-duty-cos',
      prompt: async (msg) => {
        prompts.push({ subject: msg.subject, body: msg.body });
        return { sessionId: 'r-duty-cos', text: replies[i++] ?? '', stopReason: 'end_turn' };
      },
      close: async () => {},
    },
  };
}

test('CA-C1 runCouncilPollOnce 单拍：喂入 prompt 载荷+回收 POST body（from=c-duty·to=room·kind=chat）', async () => {
  const calls: { url: string; method?: string; body?: string }[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: string }) => {
    calls.push({ url: String(url), method: init?.method, body: init?.body });
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: [{ msg_id: 'c1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '@cos 点名办这个', body: '正文' }] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const { client, prompts } = mkMockClient(['已收到·这就办']);
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos', callerSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const seen = new Set<string>();
  const r = await runCouncilPollOnce(cfg, client, seen, { fetchFn });
  assert.deepEqual(r, { polled: 1, fed: 1, replied: 1 }, '拍读数（拉/喂/回）');
  assert.equal(prompts[0]?.subject, '@cos 点名办这个', '喂入 subject');
  assert.equal(prompts[0]?.body, '正文', '喂入 body');
  const post = calls.find((c) => c.method === 'POST' && !c.url.includes('read-cursor'));   // 回收 POST 精取（read-cursor 上报零撞位）
  assert.ok(post, '回收 POST 在');
  const body = JSON.parse(post!.body ?? '{}') as Record<string, unknown>;
  assert.equal(body.from_seat, 'c-duty-cos', '回收 from=council 身份（c-duty·身份面）');
  assert.equal(body.to_seat, 'room', '回收 to=room（群聊协议照守）');
  assert.equal(body.kind, 'chat', '回收 kind=chat（0.9.6 照守）');
  assert.equal((body.refs as Record<string, unknown>)?.reply_to, 'c1', 'refs.reply_to 照守');
});

test('CA-C2 seen 去重+回喂守卫+空应答零回收+拉败误差面', async () => {
  const calls: { method?: string }[] = [];
  const mkFetch = (msgs: Record<string, unknown>[]) => (async (url: unknown, init?: { method?: string }) => {
    calls.push({ method: init?.method });
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: msgs }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos', callerSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const seen = new Set<string>();
  const rows = [
    { msg_id: 'd1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '甲' },
    { msg_id: 'd2', from_seat: 'c-duty-cos', to_seat: 'room', kind: 'chat', subject: '我自己发的' },
  ];
  const c1 = mkMockClient(['应答一']);
  const r1 = await runCouncilPollOnce(cfg, c1.client, seen, { fetchFn: mkFetch(rows) });
  assert.equal(r1.fed, 1, '回喂守卫（自己发的 d2 零喂入·ceo 甲喂入）');
  // 二拍：同信零重喂（seen 语义保持）
  const c2 = mkMockClient(['不该出现']);
  const r2 = await runCouncilPollOnce(cfg, c2.client, seen, { fetchFn: mkFetch(rows) });
  assert.deepEqual(r2, { polled: 2, fed: 0, replied: 0 }, 'seen 去重（二拍零重喂）');
  // 空应答零回收
  const c3 = mkMockClient(['  ']);
  const r3 = await runCouncilPollOnce(cfg, c3.client, new Set(), { fetchFn: mkFetch([{ msg_id: 'e1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '乙' }]) });
  assert.equal(r3.fed, 1);
  assert.equal(r3.replied, 0, '空应答零回收（席零噪声）');
  // 拉败误差面（零静默假成功）
  const failFetch = (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch;
  const r4 = await runCouncilPollOnce(cfg, mkMockClient([]).client, new Set(), { fetchFn: failFetch });
  assert.match(r4.error ?? '', /unreachable/, '拉败误差如实注');
});

test('CA-C3 resolveCouncilAcpConfig 兜底三律', () => {
  const base = resolveCouncilAcpConfig({} as NodeJS.ProcessEnv);
  assert.equal(base.baseUrl, 'http://127.0.0.1:8708', '缺省 base');
  assert.equal(base.callerSeat, 'c-duty-cos', '缺省 feedSeat');
  assert.equal(base.pollMs, 5000, '缺省 poll');
  const custom = resolveCouncilAcpConfig({ THC_TOS_BASE_URL: 'http://x:1/', TCOS_COUNCIL_ACP_POLL_MS: '8000', TCOS_COUNCIL_ACP_POLL_MS_IGNORE: 'x' } as unknown as NodeJS.ProcessEnv);
  assert.equal(custom.pollMs, 8000, '显式恒覆盖');
  const illegal = resolveCouncilAcpConfig({ TCOS_COUNCIL_ACP_POLL_MS: 'abc' } as unknown as NodeJS.ProcessEnv);
  assert.equal(illegal.pollMs, 5000, '非法落缺省');
  const low = resolveCouncilAcpConfig({ TCOS_COUNCIL_ACP_POLL_MS: '100' } as unknown as NodeJS.ProcessEnv);
  assert.equal(low.pollMs, 5000, '低于下限 1s 落缺省（防打爆）');
});

// ── 0.9.13 件一随铸（knownSeats 注入·563b 销证）──

test('CA-D1 parseCallerSeatNames：JSON 键名面+非法降级+缺省零（值面零消费）', () => {
  const m = parseCallerSeatNames('{"ceo":"tk1","m-cos":"tk2","m-cto":""}');
  assert.deepEqual([...m].sort(), ['ceo', 'm-cos'], '键名集（空值键零入·值面零消费零出）');
  assert.equal(parseCallerSeatNames(undefined).size, 0, '缺省零');
  assert.equal(parseCallerSeatNames('not-json').size, 0, '非法 JSON 降级零炸');
});

test('CA-D2 TOS 席名信喂入销证案（563b 根因销）+r-duty 系回归', async () => {
  // m-cos（TOS 席名·caller 键名面）room 信→喂入 ✓（knownSeats 简形缺席名曾零入=零应答根因）
  const calls: { method?: string; body?: string }[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: string }) => {
    calls.push({ method: init?.method, body: init?.body });
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: [
      { msg_id: 't1', from_seat: 'm-cos', to_seat: 'room', kind: 'chat', subject: 'TOS 席名房聊信' },
      { msg_id: 't2', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: 'ceo 房聊（r-duty 系回归·名录正形席）' },
    ] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const { client, prompts } = mkMockClient(['应答甲', '应答乙']);
  const cfg = resolveCouncilAcpConfig({ TCOS_CALLER_TOKENS: '{"ceo":"tk-a","m-cos":"tk-b"}' } as unknown as NodeJS.ProcessEnv);
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const r = await runCouncilPollOnce(cfg, client, new Set(), { fetchFn });
  assert.deepEqual(r, { polled: 2, fed: 2, replied: 2 }, 'TOS 席名信（m-cos）+名录正形席信（ceo）双双喂入（563b 销证）');
  assert.ok(prompts.some((p) => p.subject === 'TOS 席名房聊信'), 'm-cos 信在喂面（零应答根因销证）');
  assert.ok(prompts.some((p) => p.subject === 'ceo 房聊（r-duty 系回归·名录正形席）'), 'r-duty 系回归（正形席照通）');
  // 非键名非名录席仍零入（准入照守不松）
  const cfg2 = { ...cfg, callerSeatNames: new Set(['ceo']) };   // 键名面缩形
  const c2 = mkMockClient(['不该喂']);
  const r2 = await runCouncilPollOnce(cfg2, c2.client, new Set(), { fetchFn: (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: [{ msg_id: 't3', from_seat: 'm-unknown', to_seat: 'room', kind: 'chat', subject: '未知席信' }] }) })) as unknown as typeof fetch });
  assert.equal(r2.fed, 0, '非键名非名录席零入（准入照守）');
});

// ── 0.9.14 件二随铸（游标上报·§1537 到达即标）──

test('CA-E1 喂入成功→read-cursor 上报（技术到达即标·fire-and-forget 零阻）', async () => {
  const posts: { url: string; body?: string }[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: string }) => {
    if (init?.method === 'POST' && String(url).includes('read-cursor')) {
      posts.push({ url: String(url), body: init?.body });
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
    }
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true, message: { msg_id: 'r1' } }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: [{ msg_id: 'f405', from_seat: 'm-cos', to_seat: 'room', kind: 'chat', subject: '点名信' }] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const { client } = mkMockClient(['应答']);
  const cfg = resolveCouncilAcpConfig({ TCOS_CALLER_TOKENS: '{"ceo":"tk","m-cos":"tk-m"}' } as unknown as NodeJS.ProcessEnv);   // 真值形（SDE 形意勘锚·零值键滤零照守）
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const r = await runCouncilPollOnce(cfg, client, new Set(), { fetchFn });
  assert.deepEqual({ fed: r.fed, replied: r.replied }, { fed: 1, replied: 1 });
  await new Promise((res) => setTimeout(res, 50));   // fire-and-forget 异步拍落定
  assert.equal(posts.length, 1, '游标上报一拍');
  assert.match(posts[0]!.url, /read-cursor$/, '端点形');
  assert.equal((JSON.parse(posts[0]!.body ?? '{}') as Record<string, unknown>).last_received, 'f405', '游标=喂入 msg_id（轮级指针）');
});

// ── 0.9.17 件一随铸（BINDING 两元扩展+profile 接位）──

test('CA-F1 parseSeatBinding 两元扩展：三段新形+两段旧形回退+零绑定守卫', () => {
  // 新形三段：council-seat:profile:cwd（per-seat profile·persona 随主链）
  const m = parseSeatBinding('c-duty-cos:c-duty-cos:/srv/fleet/TriRLC,c-duty-coo:c-duty-coo:/srv/fleet/TriRLC');
  assert.equal(m.get('c-duty-cos')?.profile, 'c-duty-cos', '两元 profile 位');
  assert.equal(m.get('c-duty-cos')?.cwd, '/srv/fleet/TriRLC', '两元 cwd 位');
  assert.equal(m.get('c-duty-cos')?.session, 'c-duty-cos', 'session=profile 名（TOS cwd 组织段对表）');
  // 旧形两段：回退 profile=「acp」缺省零硬编码兜底
  const old = parseSeatBinding('c-duty-cos:r-duty-cos');
  assert.equal(old.get('c-duty-cos')?.profile, 'acp', '旧形回退 profile=acp 缺省（零硬编码兜底照守）');
  assert.equal(old.get('c-duty-cos')?.session, 'r-duty-cos', '旧形 session=右值照守');
  assert.equal(parseSeatBinding(undefined).size, 0, '零绑定守卫');
});

test('CA-F2 AcpClient 构造 profile 注入（L63 字面摘除·spawn args 断言）', async () => {
  const spawns: { bin: string; args: string[] }[] = [];
  const fakeProc = { stdout: null, stdin: null, on: () => {}, kill: () => {} } as unknown as import('node:child_process').ChildProcess;
  const spawnFn = ((bin: string, args: string[]) => {
    spawns.push({ bin, args });
    return fakeProc;
  }) as unknown as typeof import('../src/council-acp/acp-client.js').SpawnFn;
  const c = new AcpClient('dsh', '/srv/fleet/TriRLC', 'c-duty-cos', spawnFn);
  const cp = c.connect('c-duty-cos');
  await assert.rejects(cp, /stdio/, '白盒桩形 stdout=null=stdio 缺拒（spawn args 断言已先行达）');
  assert.equal(spawns.length, 1, 'spawn 一拍（args 断言面）');
  assert.deepEqual(spawns[0]!.args, ['--profile', 'c-duty-cos'], 'profile 接位=构造注入（L63 acp 字面摘除·persona 随主链）');
   // resume→new 降级链=CA-A1 wire 面已锚（桩形止步 stdio 检查·零 wire 段）
});

// ── 0.9.17 拍②b 随铸（daemon ws 订阅通道——真 wire 对表=SDE 三问重验段照守）──

test('CA-G1 daemon ws 订阅通道零配零破（§1558 拍②b·THC_COUNCIL_WS_URL 零配=poll 照守）', async () => {
  // 零配=ws 通道零开 log 照守（startCouncilAcpDaemon 面——零配形零破现役 poll 主链）
  // 通道判据源级断言（daemon 面读形——零配零硬编码照守）
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/council-acp/daemon.ts', import.meta.url), 'utf8');
  assert.ok(src.includes("process.env.THC_COUNCIL_WS_URL ?? ''"), 'ws 通道 env 判据在（零配=poll 照守零硬编码）');
  assert.ok(src.includes('seen.add'), 'ws 通道 seen 同集（poll 兜底零重复喂照守）');
  assert.ok(src.includes('cand.fromSeat === cfg.feedSeat'), '回喂守卫照守（0.9.44 统一进 evaluateFeedAdmission·自己发的零喂）');
  assert.ok(src.includes('read-cursor'), '游标上报照守（§1537 线零回退）');
});

// ── CA-H 0.9.19 回收面修族（chunk 接线+喂入串行链+pid 锁守卫）──

test('CA-H1 feedAndCollect chunk 逐段接线：onChunk→chunkPost delta 序+seq 递增+done 收口+正式信回收', async () => {
  const chunks: { seat: string; ref_msg_id: string; delta: string; seq: number; done: boolean }[] = [];
  const calls: { url: string; method?: string; body?: string }[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: string }) => {
    calls.push({ url: String(url), method: init?.method, body: init?.body });
    return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const chunkClient: import('../src/council-acp/daemon.js').AcpClientLike = {
    connect: async () => 's',
    prompt: async (msg, onChunk) => {
      for (const d of ['你是', '谁', '？答']) onChunk?.(d);   // 三段 delta 逐字流（persona 直测 3.2s 逐字形同族）
      return { sessionId: 's', text: '我是 c-duty-cos 值席。', stopReason: 'end_turn' };
    },
    close: async () => {},
  };
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const replied = await feedAndCollect(cfg, chunkClient, { msgId: 'm9', from: 'ceo', to: 'room', subject: '问', body: '你是谁' }, { fetchFn, chunkPost: (p) => chunks.push(p) });
  assert.equal(replied, 1, '回收成数=1');
  assert.deepEqual(chunks.filter((c) => !c.done).map((c) => c.delta), ['你是', '谁', '？答'], 'chunk delta 逐段序（打字机增量真链路）');
  assert.deepEqual(chunks.filter((c) => !c.done).map((c) => c.seq), [1, 2, 3], 'seq 递增（活行序面）');
  assert.equal(chunks.filter((c) => c.done).length, 1, 'done 收口恰一（TUI Live 态清面）');
  assert.ok(chunks.every((c) => c.seat === 'c-duty-cos' && c.ref_msg_id === 'm9'), 'seat/ref_msg_id 面照守');
  const post = calls.find((c) => c.method === 'POST' && c.url.includes('/v1/council/messages'));
  assert.ok(post && JSON.parse(post.body ?? '{}').body === '我是 c-duty-cos 值席。', '正式信回收照役（chunk 面=增量体验·正式信=落史真身）');
});

test('CA-H2 feedAndCollect 空应答：done 收口零回收（席零噪声）+chunkPost 零 delta done 形', async () => {
  const chunks: { delta: string; done: boolean }[] = [];
  const calls: { url: string }[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string }) => {
    calls.push({ url: String(url) });
    return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const emptyClient: import('../src/council-acp/daemon.js').AcpClientLike = {
    connect: async () => 's',
    prompt: async () => ({ sessionId: 's', text: '', stopReason: 'end_turn' }),
    close: async () => {},
  };
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const replied = await feedAndCollect(cfg, emptyClient, { msgId: 'm0', from: 'ceo', to: 'room', subject: 'x', body: 'y' }, { fetchFn, chunkPost: (p) => chunks.push(p) });
  assert.equal(replied, 0, '空应答零回收');
  assert.deepEqual(chunks.map((c) => ({ delta: c.delta, done: c.done })), [{ delta: '', done: true }], '空应答亦 done 收口（零 delta done 形——TUI 活行清）');
  assert.ok(!calls.some((c) => c.url.includes('/v1/council/messages')), '零正式信 POST');
});

test('CA-H3 createFeedChain 串行链：并发深度恒 ≤1（ACP per-session 单 in-flight 治本②）+挂链序保持', async () => {
  let inFlight = 0;
  let maxDepth = 0;
  const order: number[] = [];
  const chain = createFeedChain();
  const task = (n: number, ms: number): Promise<void> => chain(async () => {
    inFlight += 1;
    maxDepth = Math.max(maxDepth, inFlight);
    await new Promise((r) => setTimeout(r, ms));
    order.push(n);
    inFlight -= 1;
  });
  await Promise.all([task(1, 30), task(2, 5), task(3, 12)]);   // 三任务并发挂链·时序交错
  assert.equal(maxDepth, 1, '进程内单 in-flight（串行链零并发喂）');
  assert.deepEqual(order, [1, 2, 3], '挂链序=执行序（零乱序喂）');
});

test('CA-H4 pid 锁守卫两面：活 pid 拒起（零写锁）+死 pid 接管（写锁+clear 幂等）', async () => {
  const { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'cah4-'));
  const lockPath = join(dir, 'guard.lock');
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const logLines: string[] = [];
  const log = (s: string): void => { logLines.push(s); };
  // 面①：活 pid 锁在=拒起（ok:false·零写锁·log 明示）
  writeFileSync(lockPath, '999999');
  const deny = acquireDaemonPidLock(cfg, { lockPath, pidAlive: (p) => p === 999999 }, log);
  assert.equal(deny.ok, false, '活 pid=拒起');
  assert.equal(readFileSync(lockPath, 'utf8').trim(), '999999', '拒起面零写锁（旧锁原样）');
  assert.ok(logLines.some((l) => l.includes('双实例并发拒起')), '拒起 log 明示（部署面排清指引）');
  // 面②：死 pid 锁残=接管（ok:true·锁写自己 pid·clear 清·再 clear 幂等零炸）
  const takeover = acquireDaemonPidLock(cfg, { lockPath, pidAlive: () => false }, log);
  assert.equal(takeover.ok, true, '死 pid=接管');
  assert.equal(readFileSync(lockPath, 'utf8').trim(), String(process.pid), '接管写自己 pid');
  takeover.clear();
  assert.ok(!existsSync(lockPath), 'clear 清锁');
  assert.doesNotThrow(() => takeover.clear(), 'clear 幂等（已清零炸）');
  // 面③：锁缺=首启正形
  const first = acquireDaemonPidLock(cfg, { lockPath, pidAlive: () => true }, log);
  assert.equal(first.ok, true, '锁缺=首启接管');
  rmSync(dir, { recursive: true, force: true });
});

// ── CA-I §1617 件三族（DEM-062 席位活动相位级上报——daemon 挂点+相位转换节流）──

test('CA-I1 feedAndCollect activityPost：相位转换两 emit（thinking/tool_use）+即焚 payload 面+失败零阻', async () => {
  const acts: { seat: string; phase: string; summary: string }[] = [];
  const calls: { url: string }[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string }) => {
    calls.push({ url: String(url) });
    return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const actClient: import('../src/council-acp/daemon.js').AcpClientLike = {
    connect: async () => 's',
    prompt: async (_msg, _oc, oa) => {
      oa?.({ phase: 'thinking', summary: '思考中' });        // 相位一：thinking
      oa?.({ phase: 'thinking', summary: '思考中' });        // 同相位重复（零 emit——相位转换节流上源）
      oa?.({ phase: 'tool_use', summary: '读文件' });        // 相位二：tool_use
      return { sessionId: 's', text: '毕', stopReason: 'end_turn' };
    },
    close: async () => {},
  };
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const replied = await feedAndCollect(cfg, actClient, { msgId: 'mA', from: 'ceo', to: 'room', subject: 'x', body: 'y' }, { fetchFn, activityPost: (p) => acts.push(p) });
  assert.equal(replied, 1, '回收照役');
  assert.deepEqual(acts.map((a) => ({ phase: a.phase, summary: a.summary })), [
    { phase: 'thinking', summary: '思考中' },
    { phase: 'thinking', summary: '思考中' },
    { phase: 'tool_use', summary: '读文件' },
  ], '缝透传形（activityPost=桩 emit 全量透传零滤——相位转换节流上源=acp-client prompt 内建·CA-I2 承）');
  assert.ok(acts.every((a) => a.seat === 'c-duty-cos'), 'payload seat 面照守');
  assert.ok(calls.every((c) => !c.url.includes('/v1/council/activity')), 'activityPost 注入=内建 POST 零走（缝面直验）');
});

test('CA-I2 acp-client 精细节流（CTO 裁②·真 prompt 面）：同 toolCallId 去重·异 toolCallId 逐条 emit·thought 真实摘要', async () => {
  const c = new AcpClient('dsh', '/tmp/x');
  const acts: { phase: string; summary: string }[] = [];
  const inner = c as unknown as { state: string; sessionId: string | null; request: (m: string, p: Record<string, unknown>) => Promise<Record<string, unknown>> };
  inner.state = 'connected'; inner.sessionId = 's';
  let resolveReq!: (v: Record<string, unknown>) => void;
  inner.request = () => new Promise<Record<string, unknown>>((res) => { resolveReq = res; });
  const pr = c.prompt({ msgId: 'm', from: 'ceo', to: 'room', subject: 's', body: 'b' }, undefined, (info) => acts.push(info));
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/update', params: { update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '先查当前目录状态。' } } } }));
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/update', params: { update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '补充思考不应再重复 emit。' } } } }));
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'session/update', params: { update: { sessionUpdate: 'tool_call', toolCallId: 'tc-1', title: 'read', kind: 'read', rawInput: { file_path: '/srv/fleet/package.json' } } } }));
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'session/update', params: { update: { sessionUpdate: 'tool_call', toolCallId: 'tc-1', title: 'read', kind: 'read', rawInput: { file_path: '/srv/fleet/package.json' } } } }));
  c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'session/update', params: { update: { sessionUpdate: 'tool_call', toolCallId: 'tc-2', title: 'bash', kind: 'other', rawInput: { command: 'ls -la /srv/fleet' } } } }));
  resolveReq({ stopReason: 'end_turn' });
  const r = await pr;
  assert.equal(r.stopReason, 'end_turn');
  assert.deepEqual(acts, [
    { phase: 'thinking', summary: '先查当前目录状态。' },
    { phase: 'tool_use', summary: 'Read(/srv/fleet/package.json)' },
    { phase: 'tool_use', summary: 'Bash(ls -la /srv/fleet)' },
  ], '同段思考只 emit 一次；同 toolCallId 去重；不同 toolCallId 逐条 emit 真实工具命令');
});

// ── CA-J §1622 红检双修族（A=seen 持久化+B=bootAt 时间戳窗）──

test('CA-J1 急修 B bootAt 时间戳窗：历史件零喂/新件喂/零 created_at 照入/缺省零滤（restart 零重放独立止血）', async () => {
  const bootAt = '2026-12-31T12:00:00.000Z';
  const rows = [
    { msg_id: 'hist-1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '历史件', body: 'x', created_at: '2026-12-31T11:59:00.000Z' },
    { msg_id: 'new-1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '新件', body: 'y', created_at: '2026-12-31T12:01:00.000Z' },
    { msg_id: 'nots-1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '零时戳件', body: 'z' },
  ];
  const mkFetch = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: rows }) })) as unknown as typeof fetch;
  const { client, prompts } = mkMockClient(['收']);
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const seen = new Set<string>();
  const r = await runCouncilPollOnce(cfg, client, seen, { fetchFn: mkFetch }, undefined, bootAt);
  assert.equal(r.fed, 2, '历史件堵+新件/零时戳件入（bootAt 窗两态）');
  assert.ok(!seen.has('hist-1') === false || prompts.every((p) => p.subject !== '历史件'), '历史件零喂');
  assert.ok(prompts.some((p) => p.subject === '新件') && prompts.some((p) => p.subject === '零时戳件'), '新件+零时戳件照入');
  // 缺省 bootAt=零滤（现役案零破）——bootAt 堵件零 seen 记（堵≠记·cap 节约形）→缺省零滤面该件可入；
  // 真 daemon 面恒传 bootAt（start 第 6 参恒在）·此态=测试/直调面如实注
  const r2 = await runCouncilPollOnce(cfg, client, seen, { fetchFn: mkFetch });
  assert.equal(r2.fed, 1, '缺省零滤面=bootAt 堵件（零 seen 记）可入（堵≠记语义·真 daemon 恒传零现）');
  const r3 = await runCouncilPollOnce(cfg, client, seen, { fetchFn: mkFetch });
  assert.equal(r3.fed, 0, '第二拍起 seen 全记零重喂（零滤面 seen 去重照守）');
});

test('CA-J2 急修 A seen 持久化：loadSeen/persistSeen roundtrip+cap FIFO+非法降级+poll onSeenAdd 面断言', async () => {
  const { mkdtempSync, rmSync, existsSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'caj2-'));
  const seenPath = join(dir, 'seen.json');
  try {
    // persist→load roundtrip
    const s = new Set(['a', 'b', 'c']);
    persistSeen(s, seenPath);
    assert.ok(existsSync(seenPath), '落盘在');
    assert.deepEqual([...loadSeen(seenPath)].sort(), ['a', 'b', 'c'], '载入 roundtrip');
    // cap FIFO（超限旧头裁）
    const big = new Set(Array.from({ length: SEEN_PERSIST_MAX + 100 }, (_, i) => `id-${i}`));
    persistSeen(big, seenPath);
    const loaded = loadSeen(seenPath);
    assert.equal(loaded.size, SEEN_PERSIST_MAX, 'cap 上限裁形');
    assert.ok(loaded.has(`id-${SEEN_PERSIST_MAX + 99}`) && !loaded.has('id-0'), 'FIFO=旧头裁尾留（新件保留）');
    // 非法/缺文件=零载降级
    (await import('node:fs')).writeFileSync(seenPath, 'not-json');
    assert.equal(loadSeen(seenPath).size, 0, '非法 JSON=零载零炸');
    assert.equal(loadSeen(join(dir, 'missing.json')).size, 0, '缺文件=零载');
    // poll onSeenAdd 面断言（add 即持久化面）
    const adds: string[] = [];
    const rows = [{ msg_id: 'p-1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: 'x', body: 'y', created_at: '2026-12-31T13:00:00.000Z' }];
    const fetchFn = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: rows }) })) as unknown as typeof fetch;
    const { client } = mkMockClient(['收']);
    const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
    cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
    await runCouncilPollOnce(cfg, client, new Set(), { fetchFn }, undefined, '2026-12-31T12:00:00.000Z', (id) => adds.push(id));
    assert.deepEqual(adds, ['p-1'], 'add 即回调（onSeenAdd 面——daemon 侧 persist 挂点）');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CA-J3 restart→零重放组合断言（门禁一）：seen 基线载入+bootAt 窗双保险——历史 200 面构造零喂', async () => {
  // 构造 restart 场景：旧 daemon 周期 seen 件落盘→新 daemon restart 载入→tick 拉历史全谱零喂
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'caj3-'));
  const seenPath = join(dir, 'seen.json');
  try {
    const histIds = Array.from({ length: 200 }, (_, i) => `hist-${i}`);   // LIMIT 200 全谱面
    const nowIso = new Date().toISOString();
    persistSeen(new Set(histIds), seenPath);   // 旧 daemon 期持久化
    const bootAt = nowIso;   // restart 时刻
    const rows = histIds.map((id, i) => ({ msg_id: id, from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: `历史 ${i}`, body: 'x', created_at: new Date(Date.now() - 60_000).toISOString() }));   // 历史件（restart 前）
    const fetchFn = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: rows }) })) as unknown as typeof fetch;
    const seen = loadSeen(seenPath);   // 新 daemon 载入基线
    assert.equal(seen.size, 200, '基线全量载入');
    const { client, prompts } = mkMockClient(['收']);
    const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
    cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
    const r = await runCouncilPollOnce(cfg, client, seen, { fetchFn }, undefined, bootAt);
    assert.equal(r.fed, 0, 'restart 后历史 200 面零喂（A seen 基线+B bootAt 窗双保险·风暴零重放）');
    assert.equal(prompts.length, 0, '零 prompt 调（历史全谱堵死）');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── CA-K §1622 续 0.9.24 三修族（链深拒喂+宣言零喂+正常问答照达）──

test('CA-K1 修形① re 链深判定：链 1/2 可容·链 3 拒面·谱缺止·环堵（reChainDepth 纯函数全谱）', () => {
  const map = new Map<string, string>([
    ['b1', '正题'],                      // 链 0 源
    ['b2', 're: @ceo #b1'],              // 链 1
    ['b3', 're: @x #b2'],                // 链 2
    ['b4', 're: @x #b3'],                // 链 3（拒面）
    ['b5', 're: @x #missing'],           // 谱缺=链 1 止
    ['loop-1', 're: @x #loop-2'],
    ['loop-2', 're: @x #loop-1'],        // 谱环
  ]);
  assert.equal(reChainDepth('正题', map), 0, '非 re: 形=链 0');
  assert.equal(reChainDepth('re: @ceo #b1', map), 1, '链 1');
  assert.equal(reChainDepth('re: @x #b2', map), 2, '链 2（可容面）');
  assert.equal(reChainDepth('re: @x #b3', map), 3, '链 3（拒面）');
  assert.equal(reChainDepth('re: @x #b4', map), 4, '链 4（拒面·>2 恒拒）');
  assert.equal(reChainDepth('re: @x #missing', map), 1, '谱缺=链 1 止（单件自足）');
  assert.ok(reChainDepth('re: @x #loop-1', map) <= 3, '谱环堵（visited 零死循环）');
});

test('CA-K2 修形② 宣言件判定：四词面+无问=true·有问/有令形动词/零词面=false（isProclamation 全谱）', () => {
  assert.equal(isProclamation('留档', '已阅，零动作'), true, '特征词面+无问=宣言');
  assert.equal(isProclamation('收执不复执', '本件留档'), true, '收执词面=宣言');
  assert.equal(isProclamation('留档', '这个怎么办？'), false, '有问=非宣言');
  assert.equal(isProclamation('留档', '请回复确认'), false, '令形动词=非宣言（请/回复）');
  assert.equal(isProclamation('随手一句', '今天天气不错'), false, '零特征词面=非宣言');
  assert.equal(isProclamation('已阅', '处理一下这个'), false, '令形（处理）=非宣言（零误堵问答）');
});

test('CA-K3 poll 双修接线：链 3 构造拒喂零 seen 记+宣言件记零喂+正常问答照达（门禁三合一）', async () => {
  const bootAt = '2026-12-31T12:00:00.000Z';
  const rows = [
    { msg_id: 'r1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '原始问', body: '问？', created_at: '2026-12-31T12:01:00.000Z' },
    { msg_id: 'r2', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: 're: @c-duty-cos #r1', body: '一答', created_at: '2026-12-31T12:02:00.000Z' },
    { msg_id: 'r3', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: 're: @x #r2', body: '二答', created_at: '2026-12-31T12:03:00.000Z' },
    { msg_id: 'r4', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: 're: @x #r3', body: '三答', created_at: '2026-12-31T12:04:00.000Z' },   // 链 3 拒面
    { msg_id: 'r5', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '留档', body: '已阅，零动作', created_at: '2026-12-31T12:05:00.000Z' },   // 宣言件
  ];
  const fetchFn = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: rows }) })) as unknown as typeof fetch;
  const { client, prompts } = mkMockClient(['收']);
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos']]);
  const seen = new Set<string>();
  const subjectMap = new Map<string, string>();
  const r = await runCouncilPollOnce(cfg, client, seen, { fetchFn }, undefined, bootAt, undefined, subjectMap);
  const fedSubjects = prompts.map((p) => p.subject);
  assert.ok(!seen.has('r4'), '链 3 件零 seen 记（拒喂零记可容照令·fresh 面滤）');
  assert.ok(!fedSubjects.includes('re: @x #r3'), '链 3 零喂（re-of-re 环阻断）');
  assert.ok(seen.has('r5') && !fedSubjects.includes('留档'), '宣言件记零喂（seen 记·零处理照令）');
  assert.ok(fedSubjects.includes('原始问') || fedSubjects.includes('re: @c-duty-cos #r1'), '正常件照喂（问答链零误堵·链 1/2 可容）');
  assert.ok(r.fed >= 2, `喂入面读数（链 1/2+宣言外全谱=${r.fed}）`);
});

// ── CA-L §1625 双读窗族（键名正名零硬切·401 改半边勘正面）──

test('CA-L1 键名双读窗两态断言：新键在=用新/仅旧键=兜底旧/双零=缺省（resolveCouncilAcpConfig 全谱）', () => {
  // 新键在=用新（TCOS env 形恒覆盖）
  const withNew = resolveCouncilAcpConfig({ THC_TCOS_TOKEN: 'new-tok', THC_TOS_TOKEN: 'old-tok' } as NodeJS.ProcessEnv);
  assert.equal(withNew.token, 'new-tok', '新键恒覆盖');
  assert.equal(resolveCouncilAcpConfig({ THC_TCOS_BASE_URL: 'http://new:8708' } as NodeJS.ProcessEnv).baseUrl, 'http://new:8708', 'BASE_URL 新键恒覆盖');
  // 仅旧键=兜底旧（旧 env 位机兼容面·零硬切）
  const onlyOld = resolveCouncilAcpConfig({ THC_TOS_TOKEN: 'old-tok' } as NodeJS.ProcessEnv);
  assert.equal(onlyOld.token, 'old-tok', '旧键兜底（零硬切·TABLET/河源旧 env 位形）');
  assert.equal(resolveCouncilAcpConfig({ THC_TOS_BASE_URL: 'http://old:8708' } as NodeJS.ProcessEnv).baseUrl, 'http://old:8708', 'BASE_URL 旧键兜底');
  // 双零=缺省
  const none = resolveCouncilAcpConfig({} as NodeJS.ProcessEnv);
  assert.equal(none.token, '', '双零=空串（401 改半边面=零键零值实锚面）');
  assert.equal(none.baseUrl, 'http://127.0.0.1:8708', '双零=缺省 base');
});

// ── CA-M §1654 原生 WebSocket 退役线第二处（daemon ws 腿·与 TUI 0.9.28 同病同药）──

test('CA-M daemon ws 腿原生面源级全谱：new WebSocket/onmessage 桥接/退避照守/帧层退役净删（§1654）', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/council-acp/daemon.ts', import.meta.url), 'utf8');
  assert.ok(src.includes('new WebSocket(wsUrl)'), '原生 WebSocket 建连在（node 22 内置·§1654 同病同药）');
  assert.ok(src.includes('ws.onmessage = (msgEvent: MessageEvent)'), 'onmessage 分发桥接在（MessageEvent.data 面）');
  assert.ok(src.includes("ev.type !== 'council_message'") && src.includes('handleCouncilWsMessage('), 'council_message 分发面照守（0.9.44 统一经 handleCouncilWsMessage 走双入口同闸）');
  assert.ok(src.includes('reChainDepth(subj, gateCtx.subjectMap') && src.includes('isProclamation(subj, cand.body)'), '0.9.24+0.9.44 修形①②照守（统一闸链内链深+宣言零喂·ws/poll 同闸）');
  assert.ok(src.includes('ws.onclose') && src.includes('Math.min(cfg.retryMs * 2 ** wsRetry, 60_000)'), '断线重连退避照守');
  assert.ok(!src.includes('Upgrade: websocket'), '裸 socket 手写握手退役照守（自研 ws 线第二处净形）');
  assert.ok(!src.includes('encodeFrame'), '帧层零自研面照守（协议面全交 node 内置）');
  assert.ok(src.includes("process.env.THC_COUNCIL_WS_URL ?? ''"), '零配=poll 兜底照守（CA-G1 零破面）');
});

test('CA-I3 acp-client body===subject 去重（0.9.39 P0 急修·防 daemon 单行信拼两遍喂模型）', async () => {
  const c = new AcpClient('dsh', '/tmp/x');
  const inner = c as unknown as { state: string; sessionId: string | null; request: (m: string, p: Record<string, unknown>) => Promise<Record<string, unknown>> };
  inner.state = 'connected'; inner.sessionId = 's';
  const sentTexts: string[] = [];
  inner.request = async (_m: string, params: Record<string, unknown>) => {
    const arr = params.prompt as Array<{ text?: string }> | undefined;
    sentTexts.push(String(arr?.[0]?.text ?? ''));
    return { stopReason: 'end_turn' };
  };
  const GUIDE = '〔若按防抢答规则决定静默不进房，请仅输出单行 NO_REPLY，勿输出任何括号旁白〕';
  // ① body===subject→单份不拼两遍 + 末尾附 0.9.44 补盲④ NO_REPLY 协议指引
  await c.prompt({ msgId: 'm1', from: 'ceo', to: 'room', subject: '单行信', body: '单行信' });
  assert.equal(sentTexts[0], `单行信\n\n${GUIDE}`, '同文去重（零双份）且附 NO_REPLY 协议指引');
  // ② trim 同文也去重（首尾空白容错）
  await c.prompt({ msgId: 'm2', from: 'ceo', to: 'room', subject: '单行信', body: ' 单行信 ' });
  assert.equal(sentTexts[1], `单行信\n\n${GUIDE}`, 'trim 同文去重');
  // ③ 异文正常拼接 + 指引
  await c.prompt({ msgId: 'm3', from: 'ceo', to: 'room', subject: '标题', body: '正文' });
  assert.equal(sentTexts[2], `标题\n正文\n\n${GUIDE}`, '异文正常拼接 + 指引');
  // ④ body 空→仅 subject + 指引
  await c.prompt({ msgId: 'm4', from: 'ceo', to: 'room', subject: '仅标题', body: '' });
  assert.equal(sentTexts[3], `仅标题\n\n${GUIDE}`, '空 body 仅 subject + 指引');
});

// ── activity 跨仓窗白盒案族（CTO 三点裁 APPROVE·D-46 一票否决硬门+提取格式化+精细节流）──

test('AC-1 D-46 一票否决硬门（正向全族脱敏+负向零误伤+先脱敏后截断边界防半截泄漏）', () => {
  const secrets = [
    'curl -H "x-tos-caller-token: tok-live-998877" https://39.108.232.105:8708/v1/messages',
    "curl -H 'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig' https://api.example.com",
    'x-internal-token: int-sec-445566',
    'https://alice:SuperPass99@git.example.com/repo.git',
    'export API_KEY="sk-proj-abc1234567890xyz" && deploy',
    'gh auth --token ghp_1234567890abcdef123456',
    'login --password=MySecretWord888 --secret topsec777',
    'mysql --api-key key_live_abc999 -u root',
    'config password: "my secret with spaces" token=tok_val_123',
    'open sk-ant-api03-abcdef123456 and ghp_ABCDEF1234567890',
  ];
  const forbidden = [
    'tok-live-998877', 'eyJhbGciOiJIUzI1NiJ9', 'int-sec-445566', 'SuperPass99',
    'sk-proj-abc1234567890xyz', 'ghp_1234567890abcdef123456', 'MySecretWord888',
    'topsec777', 'key_live_abc999', 'my secret with spaces', 'tok_val_123',
    'sk-ant-api03-abcdef123456', 'ghp_ABCDEF1234567890',
  ];
  for (const sample of secrets) {
    const out = redactSensitiveText(sample);
    assert.ok(out.includes('[REDACTED]'), `应脱敏含 [REDACTED]: ${sample}`);
    for (const f of forbidden) {
      assert.ok(!out.includes(f), `严禁泄漏敏感值 "${f}" 于输出: ${out}`);
    }
  }
  // URL userinfo 保留 host 可读性
  assert.equal(redactSensitiveText('https://alice:pw@host.example.com/x'), 'https://[REDACTED]@host.example.com/x');
  // 负向：正常命令与正常中文思考零误伤
  const cleanCmd = 'ls -la /srv/fleet/council-acp-tos | head -50';
  assert.equal(redactSensitiveText(cleanCmd), cleanCmd, '正常命令零误伤');
  const cleanThought = '检查 TriRLC/src/council-acp/acp-client.ts 第 118 行思考内容提取逻辑。';
  assert.equal(redactSensitiveText(cleanThought), cleanThought, '正常思考文本零误伤');
  // 先脱敏后截断边界：秘密跨第 120 字符边界时仍 100% 脱敏不得截出前缀半截
  const boundaryThought = '这是一段前置思考文本用来把密钥推到第一百一十五个字符附近的位置确保不会在截断线处暴露半截密码信息继续填充到临界点 token=ULTRA_SECRET_CROSSING_120_BOUNDARY_XYZ';
  const thOut = summarizeThoughtText(boundaryThought, 120);
  assert.ok(!thOut.includes('ULTRA_SECRET'), '先脱敏后截断：跨 120 边界密钥零半截泄漏');
  assert.ok(thOut.length <= 120);
  const boundaryCmd = 'echo ' + 'a'.repeat(75) + ' && curl --token CROSS_BOUNDARY_SECRET_999 https://a.com';
  const tcOut = summarizeToolCall('bash', 'other', { command: boundaryCmd }, 90);
  assert.ok(!tcOut.includes('CROSS_BOUNDARY_SECRET'), '工具参数先脱敏后截断：跨 90 边界密钥零半截泄漏');
});

test('AC-2 summarizeToolCall 对标 ToolCallLine + dsh 0.3.0-rc.4 36 会话实测键形（object 与 JSON string 双形态）', () => {
  // bash: dsh 实测 keys=[description, command]，支持 object 与 JSON string 双形态
  assert.equal(
    summarizeToolCall('bash', 'other', { description: 'List workspace', command: 'ls -la /srv/fleet' }),
    'Bash(ls -la /srv/fleet)',
  );
  assert.equal(
    summarizeToolCall('bash', 'other', JSON.stringify({ description: 'List', command: 'git status -s' })),
    'Bash(git status -s)',
    'JSON 字符串形态 rawInput 同样解析提取 command',
  );
  // bash 含密命令必脱敏
  const masked = summarizeToolCall('bash', 'other', { command: 'curl -H "x-tos-caller-token: tok-999" http://127.0.0.1:8708/healthz' });
  assert.ok(masked.startsWith('Bash(') && masked.includes('[REDACTED]') && !masked.includes('tok-999'));
  // read / grep / glob / list_agents / generic
  assert.equal(summarizeToolCall('read', 'read', { file_path: '/srv/fleet/package.json' }), 'Read(/srv/fleet/package.json)');
  assert.equal(summarizeToolCall('grep', 'search', { pattern: 'rawInput', path: 'src/' }), 'Grep(rawInput @ src/)');
  assert.equal(summarizeToolCall('glob', 'search', { pattern: '**/*.ts' }), 'Glob(**/*.ts)');
  assert.equal(summarizeToolCall('list_agents', 'other', {}), 'list_agents', '空参数对象仅返工具名');
  assert.equal(summarizeToolCall('job_output', 'other', { job_id: 'j-42', tail: 20 }), 'job_output(job_id=j-42, tail=20)', '通用工具取前 2 键');
  // 多行脚本压单行 + 超长截断 <= maxArgLen
  const longMulti = summarizeToolCall('bash', 'other', { command: 'line1\n  line2 ' + 'x'.repeat(120) }, 50);
  assert.ok(longMulti.startsWith('Bash(line1 line2 ') && longMulti.endsWith('…)') && !longMulti.includes('\n'));
});

test('AC-3 summarizeThoughtText：压空白+先脱敏再截 120 字+空文本返空', () => {
  assert.equal(summarizeThoughtText('   \n\t  '), '');
  assert.equal(summarizeThoughtText('第一行思考\n\n  第二行继续'), '第一行思考 第二行继续');
  const longText = '思'.repeat(130);
  const out = summarizeThoughtText(longText, 120);
  assert.equal(out.length, 120);
  assert.ok(out.endsWith('…'));
});

test('AC-4 CTO 裁②精细节流：连续 3 工具零吞并+tool_call 重置思考缓冲允许下段再 emit+每轮思考上限 4 次+tool_call_update 仅 failed 补发', async () => {
  const c = new AcpClient('dsh', '/tmp/x');
  const acts: { phase: string; summary: string }[] = [];
  const inner = c as unknown as { state: string; sessionId: string | null; request: (m: string, p: Record<string, unknown>) => Promise<Record<string, unknown>> };
  inner.state = 'connected'; inner.sessionId = 's';
  let resolveReq!: (v: Record<string, unknown>) => void;
  inner.request = () => new Promise<Record<string, unknown>>((res) => { resolveReq = res; });
  const pr = c.prompt({ msgId: 'm-throttle', from: 'ceo', to: 'room', subject: 's', body: 'b' }, undefined, (info) => acts.push(info));

  const feed = (update: Record<string, unknown>) =>
    c.onWireLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/update', params: { update } }));

  // 思考段①：累计达 60 字触发第 1 次 emit（无句号也触发），后续 chunk 不再重复 emit
  feed({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '甲'.repeat(30) } });
  assert.equal(acts.length, 0, '未满 60 且无句号暂不 emit');
  feed({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '乙'.repeat(35) } });
  assert.equal(acts.length, 1, '累计 >=60 字 emit 第 1 次思考');
  assert.equal(acts[0]!.phase, 'thinking');
  feed({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '同段后续补充不应再发' } });
  assert.equal(acts.length, 1, '同段只 emit 一次');

  // 连续 3 个不同 toolCallId 工具调用 → 全部 3 条逐条 emit（零同相位吞并）
  feed({ sessionUpdate: 'tool_call', toolCallId: 'c1', title: 'bash', kind: 'other', rawInput: { command: 'pwd' } });
  feed({ sessionUpdate: 'tool_call', toolCallId: 'c2', title: 'read', kind: 'read', rawInput: { file_path: '/a.ts' } });
  feed({ sessionUpdate: 'tool_call', toolCallId: 'c3', title: 'grep', kind: 'search', rawInput: { pattern: 'TODO' } });
  assert.equal(acts.length, 4, '连续 3 个不同工具调用全部逐条 emit 零吞并');

  // tool_call 后新思考段②：缓冲已重置，遇句号 emit 第 2 次思考
  feed({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '工具返回为空，改查日志。' } });
  assert.equal(acts.length, 5, 'tool_call 重置思考缓冲后下段思考可再 emit');
  assert.equal(acts[4]!.phase, 'thinking');
  assert.equal(acts[4]!.summary, '工具返回为空，改查日志。');

  // tool_call_update：completed 零发射；failed 补发（同 id 去重+脱敏）
  feed({ sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'completed', title: 'bash' });
  assert.equal(acts.length, 5, 'completed 零发射防双行');
  feed({ sessionUpdate: 'tool_call_update', toolCallId: 'c3', status: 'failed', title: 'bash', content: { text: 'exit 1 token=leak_secret_888' } });
  feed({ sessionUpdate: 'tool_call_update', toolCallId: 'c3', status: 'failed', title: 'bash', content: { text: 'dup' } });
  assert.equal(acts.length, 6, 'failed 补发 1 次且同 id 去重');
  assert.equal(acts[5]!.phase, 'tool_use');
  assert.ok(acts[5]!.summary.includes('Bash 失败:') && acts[5]!.summary.includes('[REDACTED]') && !acts[5]!.summary.includes('leak_secret_888'));

  // 再触发 3 次思考（总第 3/4/5 次）验证每轮上限 4 次封顶
  feed({ sessionUpdate: 'tool_call', toolCallId: 'c4', title: 'bash', rawInput: { command: 'echo 1' } });
  feed({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '思考段三。' } }); // #3
  feed({ sessionUpdate: 'tool_call', toolCallId: 'c5', title: 'bash', rawInput: { command: 'echo 2' } });
  feed({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '思考段四。' } }); // #4 (达上限)
  feed({ sessionUpdate: 'tool_call', toolCallId: 'c6', title: 'bash', rawInput: { command: 'echo 3' } });
  feed({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: '思考段五应被上限拦。' } }); // #5 不应 emit
  const thoughtEmits = acts.filter((a) => a.phase === 'thinking');
  assert.equal(thoughtEmits.length, 4, '每轮对话思考 emit 上限 4 次封顶防极端刷屏');

  resolveReq({ stopReason: 'end_turn' });
  await pr;
});

// ── CB 0.9.44 P0 三层硬断路器 + 补盲④⑤全覆白盒（CTO 20:52 裁形 + 20:53 并窗补盲）──

test('CB-1 必覆① 174+ 复现场景：双值席星形+链式 re: 互答→零进模型（含无 #id 任意 ^re[:：]）', async () => {
  const logs: string[] = [];
  const nowMs = 1_700_000_000_000;
  const gateCtx = createFeedGateContext({
    env: {},
    nowFn: () => nowMs,
    log: (s) => logs.push(s),
    circuitBreaker: new SlidingWindowCircuitBreaker({ maxPerMin: 100, cooldownMs: 300_000, nowFn: () => nowMs }),
  });
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-coo' };
  cfg.seatBinding = new Map([['c-duty-coo', 'r-duty-coo'], ['c-duty-cos', 'r-duty-cos']]);
  const seen = new Set<string>();
  const bootAt = '2027-01-02T12:00:00.000Z';

  // ① 链式互答：c-duty-cos 连发 5 轮 re: 互答（含全角冒号、无 #id 形态）→ 零进模型
  const chainRows = [
    { msg_id: 'ch-0', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '原始工作检查', body: '汇报现态', created_at: '2027-01-02T12:40:00.000Z' },
    { msg_id: 'ch-1', from_seat: 'c-duty-cos', to_seat: 'room', kind: 'chat', subject: 're: @c-duty-cos #ch-0', body: '互答第1条', created_at: '2027-01-02T12:40:01.000Z' },
    { msg_id: 'ch-2', from_seat: 'c-duty-cos', to_seat: 'room', kind: 'chat', subject: 'RE：全角无id互答', body: '互答第2条', created_at: '2027-01-02T12:40:02.000Z' },
    { msg_id: 'ch-3', from_seat: 'c-duty-cos', to_seat: 'room', kind: 'chat', subject: 're: 急停令在役不回执不是宣言因为未带关键词', body: '互答第3条', created_at: '2027-01-02T12:40:03.000Z' },
    { msg_id: 'ch-4', from_seat: 'c-duty-cos', to_seat: 'room', kind: 'chat', subject: 're: @c-duty-cos #ch-0', body: '星形互答第4条', refs_json: '{"reply_to":"ch-0"}', created_at: '2027-01-02T12:40:04.000Z' },
  ];
  const fetchFn = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: chainRows }) })) as unknown as typeof fetch;
  const { client, prompts } = mkMockClient(['ok']);
  const res = await runCouncilPollOnce(cfg, client, seen, { fetchFn }, undefined, bootAt, undefined, undefined, gateCtx);
  // 仅原始人席问 ch-0 进入模型；所有值席 re: 互答 ch-1..ch-4 全部拒喂零进模型
  assert.deepEqual(prompts.map((p) => p.subject), ['原始工作检查'], '双值席链式+无id+星形 re: 互答零进模型（仅原始人席问进入）');
  assert.equal(res.fed, 1);
  assert.ok(seen.has('ch-1') && seen.has('ch-2') && seen.has('ch-3') && seen.has('ch-4'), '被硬闸拒喂的互答件全部落 seen');
  assert.ok(logs.some((l) => l.includes('硬闸 A 拒喂')), '硬闸 A 拒喂留痕');

  // ② 星形互答专项（绕过无 @ 场景：假设同原信 M0 下不同值席连发 >2 条 re: 且显式点名也不超上限）
  const starCtx = createFeedGateContext({
    env: {},
    nowFn: () => nowMs,
    circuitBreaker: new SlidingWindowCircuitBreaker({ maxPerMin: 100, cooldownMs: 300_000, nowFn: () => nowMs }),
  });
  const starCfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-coo' };
  const starSeen = new Set<string>();
  const fedIds: string[] = [];
  const mockFeed = async (m: FeedMessage) => { fedIds.push(m.msgId); return 1; };
  // 模拟已有 2 条值席 re: 指向同原信 M0（分别来自 r-duty-cos 与 c-duty-cto）
  starCtx.dutyRepliesByRef.set('M0', new Set(['s1', 's2']));
  // 第 3 条指向同原信 M0 且显式点名 @c-duty-coo（过闸 A，但被硬闸 C 同原信计数 >2 拦死！）
  const dStar = evaluateFeedAdmission(
    { id: 's3', fromSeat: 'c-duty-cos', toSeat: 'room', subject: 're: @c-duty-coo #M0', body: '星形第3条', refsRaw: '{"reply_to":"M0"}' },
    starCfg,
    starSeen,
    bootAt,
    starCtx,
  );
  assert.equal(dStar.admit, false);
  if (!dStar.admit) {
    assert.equal(dStar.reason, 'ref_duty_reply_limit', '同原信值席 re: >2 硬闸 C 拦死星形互答');
    assert.equal(dStar.recordSeen, true);
  }
  void mockFeed;

  // ③ reChainDepth 放宽验证：非 @x #id 的任意 ^re[:：] 不再返 0
  assert.equal(reChainDepth('re: 纯文本无id', new Map()), 1, '任意 ^re: 至少链深 1');
  assert.equal(reChainDepth('RE：全角冒号无id', new Map()), 1, '全角 RE： 至少链深 1');
  assert.equal(reChainDepth('Re: 带引用 #x', new Map([['x', 're: 上级']])), 2);
});

test('CB-2 必覆② 显式 @c-duty-cos 点名放行 + 严格词边界防前缀误伤 + COUNCIL_DUTY_SEATS 配置化', () => {
  assert.equal(isDutySeat('c-duty-cos', {}), true);
  assert.equal(isDutySeat('c-duty-cto', {}), true);
  assert.equal(isDutySeat('m-duty-sde', {}), true);
  assert.equal(isDutySeat('r-duty-fsd', {}), true);
  assert.equal(isDutySeat('ceo', {}), false, '人席 ceo 恒 false');
  assert.equal(isDutySeat('m-cos', {}), false, '人席 m-cos 恒 false');
  assert.equal(isDutySeat('m-cto', {}), false, '人席 m-cto 恒 false');
  // COUNCIL_DUTY_SEATS env 可覆（追加自定义值席名）
  assert.equal(isDutySeat('x-duty-custom', { COUNCIL_DUTY_SEATS: 'x-duty-custom, c-duty-cos' }), true);
  assert.equal(isDutySeat('ceo', { COUNCIL_DUTY_SEATS: 'x-duty-custom, c-duty-cos' }), false);

  // 严格词边界：@c-duty-cos 放行，@c-duty-cos-v2 不误匹配
  assert.equal(isExplicitlyMentioned('re: @c-duty-cos 请协同核对', 'c-duty-cos'), true);
  assert.equal(isExplicitlyMentioned('re: @c-duty-cos：核对', 'c-duty-cos'), true);
  assert.equal(isExplicitlyMentioned('re: @c-duty-cos-v2 请核对', 'c-duty-cos'), false, '防前缀误伤');
  assert.equal(isExplicitlyMentioned('re: @c-duty-cos2 请核对', 'c-duty-cos'), false, '防数字后缀误伤');

  // 显式 @c-duty-cos 点名放行
  const ctx = createFeedGateContext({ env: {} });
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  const dAllow = evaluateFeedAdmission(
    { id: 'm-mention', fromSeat: 'c-duty-coo', toSeat: 'room', subject: 're: @c-duty-cos #M0 请交叉验证', body: '请核验第 2 点' },
    cfg,
    new Set(),
    undefined,
    ctx,
  );
  assert.equal(dAllow.admit, true, '显式 @c-duty-cos 点名放行');

  // 未点名（仅 @c-duty-cos-v2）拒喂
  const dBlock = evaluateFeedAdmission(
    { id: 'm-prefix', fromSeat: 'c-duty-coo', toSeat: 'room', subject: 're: @c-duty-cos-v2 #M0', body: '非点名本席' },
    cfg,
    new Set(),
    undefined,
    ctx,
  );
  assert.equal(dBlock.admit, false);
  if (!dBlock.admit) assert.equal(dBlock.reason, 'duty_cross_reply_blocked');
});

test('CB-3 必覆③ 人席（ceo / m-cos / m-cto）发 re: 零误伤', () => {
  const ctx = createFeedGateContext({ env: {} });
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  const seen = new Set<string>();
  for (const [idx, human] of ['ceo', 'm-cos', 'm-cto'].entries()) {
    assert.equal(isDutyCrossReplyBlocked(human, 'c-duty-cos', 're: @c-duty-coo #old', {}), false, `人席 ${human} 零触发硬闸 A`);
    const d = evaluateFeedAdmission(
      { id: `h-${idx}`, fromSeat: human, toSeat: 'room', subject: `re: @c-duty-coo #root-${idx}`, body: '人席追问进度' },
      cfg,
      seen,
      undefined,
      ctx,
    );
    assert.equal(d.admit, true, `人席 ${human} 发 re: 正常放行零误伤`);
  }
});

test('CB-4 必覆④ 硬闸 B 滑窗 6/min 第 7 次硬熔断 + 冷却期拒喂 + 冷却后半开恢复 + env 兜底三律', () => {
  // 兜底三律配置解析
  assert.deepEqual(resolveCircuitBreakerConfig({}), { maxPerMin: 6, cooldownMs: 300_000 });
  assert.deepEqual(resolveCircuitBreakerConfig({ COUNCIL_ACP_FEED_MAX_PER_MIN: '4', COUNCIL_ACP_CIRCUIT_COOLDOWN_MS: '60000' }), { maxPerMin: 4, cooldownMs: 60_000 });
  assert.deepEqual(resolveCircuitBreakerConfig({ COUNCIL_ACP_FEED_MAX_PER_MIN: '0', COUNCIL_ACP_CIRCUIT_COOLDOWN_MS: 'bad' }), { maxPerMin: 6, cooldownMs: 300_000 });

  let now = 1_000_000;
  const cb = new SlidingWindowCircuitBreaker({ nowFn: () => now });   // 缺省 6/min, 300_000ms
  // 前 6 次全部放行
  for (let i = 1; i <= 6; i++) {
    const r = cb.tryAcquire(now);
    assert.equal(r.allowed, true, `第 ${i} 次放行`);
    assert.equal(r.count, i);
    now += 1_000;
  }
  // 第 7 次（60s 窗内）→ 硬熔断触发！
  const r7 = cb.tryAcquire(now);
  assert.equal(r7.allowed, false, '6/min 第 7 次硬熔断');
  assert.equal(r7.reason, 'rate_limit_tripped');
  assert.equal(r7.justTripped, true);
  assert.equal(r7.cooldownUntil, now + 300_000);

  // 冷却期内（+299s）持续拒喂
  now += 299_000;
  const rCool = cb.tryAcquire(now);
  assert.equal(rCool.allowed, false, '冷却期内拒喂');
  assert.equal(rCool.reason, 'circuit_cooldown');
  assert.equal(rCool.justTripped, false);

  // 冷却期满（+300s）→ 半开恢复放行并计为窗口第 1 条
  now += 1_000;
  const rRec = cb.tryAcquire(now);
  assert.equal(rRec.allowed, true, '冷却期满半开恢复');
  assert.equal(rRec.reason, 'half_open_recovered');
  assert.equal(rRec.count, 1);
  assert.equal(cb.snapshot(now).open, false);
});

test('CB-5 必覆⑤ 硬闸 C② 宣言件否定短语剥离：「无需回复/不用处理」准确拦住 + 真实新令零误杀', () => {
  assert.equal(isProclamation('已阅', '无需回复，不用处理'), true, '无需回复/不用处理 不再误触发令形动词');
  assert.equal(isProclamation('re: @c-duty-cos #1', '已阅，不必执行，毋须处置，零回复，不回执'), true);
  assert.equal(isProclamation('re: @x #1', '按 §1611 收执不复执、§1622 纯确认件静默处理，不回执'), true);
  assert.equal(isProclamation('re: @x #1', '本件为零应答件，不进房发信'), true);
  // 真实新令（剥离否定短语后仍含「请」）不误杀
  assert.equal(isProclamation('已阅', '无需回复旧件，但请重新检查 8709 证书'), false, '真实新令零误杀');
  assert.equal(isProclamation('已阅', '不用处理这个？还是需要查？'), false, '带问号非宣言');
});

test('CB-6 必覆⑥ ws 与 poll 双入口同闸集成：共用同一 gateCtx 与同一熔断器实例，零漏网', async () => {
  let now = 2_000_000;
  const logs: string[] = [];
  const gateCtx = createFeedGateContext({
    env: {},
    nowFn: () => now,
    log: (l) => logs.push(l),
    circuitBreaker: new SlidingWindowCircuitBreaker({ maxPerMin: 3, cooldownMs: 300_000, nowFn: () => now }),
  });
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos'], ['c-duty-coo', 'r-duty-coo']]);
  cfg.callerSeatNames = new Set(['m-cos']);
  const seen = new Set<string>();
  const bootAt = '2027-01-02T12:00:00.000Z';
  const fed: string[] = [];
  const feedOne = async (m: FeedMessage) => { fed.push(m.msgId); return 1; };
  const persist = () => {};

  // ① poll 喂 2 条人席消息（计 2/3）
  const pollRows = [
    { msg_id: 'p1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '问1', body: 'b1', created_at: '2027-01-02T12:01:00.000Z' },
    { msg_id: 'p2', from_seat: 'm-cos', to_seat: 'room', kind: 'chat', subject: '问2', body: 'b2', created_at: '2027-01-02T12:02:00.000Z' },
  ];
  const fetchFn = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: pollRows }) })) as unknown as typeof fetch;
  const { client } = mkMockClient(['ok']);
  const pr = await runCouncilPollOnce(cfg, client, seen, { fetchFn }, feedOne, bootAt, persist, undefined, gateCtx);
  assert.equal(pr.fed, 2);

  // ② ws 喂第 3 条人席消息（计 3/3，达上限）
  const w3 = handleCouncilWsMessage(
    { type: 'council_message', message: { msg_id: 'w3', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '问3', body: 'b3', created_at: '2027-01-02T12:03:00.000Z' } },
    cfg, seen, bootAt, gateCtx, feedOne, persist,
  );
  assert.equal(w3.admitted, true);
  assert.deepEqual(fed, ['p1', 'p2', 'w3']);

  // ③ ws 来第 4 条人席消息 → 命中同一熔断器触发熔断拒喂！
  const w4 = handleCouncilWsMessage(
    { type: 'council_message', message: { msg_id: 'w4', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '问4', body: 'b4', created_at: '2027-01-02T12:03:05.000Z' } },
    cfg, seen, bootAt, gateCtx, feedOne, persist,
  );
  assert.equal(w4.admitted, false);
  assert.equal(w4.reason, 'circuit_tripped', 'ws 入口第 4 次（跨入口总第 4>3）被共享熔断器硬拦');
  assert.ok(seen.has('w4'), '熔断拒喂落 seen 防恢复后风暴重放');

  // ④ poll 在冷却期内再拉第 5 条 → 同样被共享熔断器冷却拒喂！
  const pollRows2 = [
    { msg_id: 'p5', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '问5', body: 'b5', created_at: '2027-01-02T12:03:10.000Z' },
  ];
  const fetchFn2 = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, messages: pollRows2 }) })) as unknown as typeof fetch;
  const pr2 = await runCouncilPollOnce(cfg, client, seen, { fetchFn: fetchFn2 }, feedOne, bootAt, persist, undefined, gateCtx);
  assert.equal(pr2.fed, 0, 'poll 入口冷却期内同样拒喂');
  assert.ok(seen.has('p5'));
  assert.ok(logs.some((l) => l.includes('硬闸 B 熔断触发')));

  // ⑤ ws 入口收值席 re: 互答 → 同走硬闸 A 拒喂
  const wLoop = handleCouncilWsMessage(
    { type: 'council_message', message: { msg_id: 'wl1', from_seat: 'c-duty-coo', to_seat: 'room', kind: 'chat', subject: 're: @c-duty-cos #p1', body: '互答', created_at: '2027-01-02T12:03:15.000Z' } },
    cfg, seen, bootAt, gateCtx, feedOne, persist,
  );
  assert.equal(wLoop.admitted, false);
});

test('CB-7 补盲④白盒①：isSilentReply 哨兵/单行<=80字纯括号旁白→返 0 零 POST；多行/长正文零误杀', async () => {
  // 纯函数全谱
  assert.equal(isSilentReply(''), true);
  assert.equal(isSilentReply('   \n\t  '), true);
  assert.equal(isSilentReply('NO_REPLY'), true);
  assert.equal(isSilentReply('  [NO_REPLY]  '), true);
  assert.equal(isSilentReply('（NO_REPLY）'), true);
  assert.equal(isSilentReply('（我静默，不进房发信）'), true);
  assert.equal(isSilentReply('(按 §1611 静默旁观，不回复)'), true);
  assert.equal(isSilentReply('【静默旁观，零动作】'), true);
  assert.equal(isSilentReply('（按防抢答规则，本件定向他席，无需回复）'), true);
  // 严防误杀正常正文
  assert.equal(isSilentReply('（第一行静默\n第二行正常正文）'), false, '多行带括号正文不误杀');
  assert.equal(isSilentReply('（静默说明：' + '字'.repeat(80) + '）'), false, '超 80 字不误杀');
  assert.equal(isSilentReply('（说明）正常回复正文，请查阅'), false, '非纯括号包裹不误杀');
  assert.equal(isSilentReply('（静默吗？）'), false, '带问号不误杀');
  assert.equal(isSilentReply('正常回复内容'), false);

  // feedAndCollect 实跑：NO_REPLY 与单行纯括号静默旁白均返 0 且零 POST /v1/council/messages，且发 done:true
  for (const [idx, replyText] of ['NO_REPLY', '（按防抢答规则静默旁观，不进房发信）'].entries()) {
    const posts: Array<{ url: string; method?: string }> = [];
    const chunks: Array<{ done: boolean }> = [];
    const fetchFn = (async (url: unknown, init?: { method?: string }) => {
      posts.push({ url: String(url), method: init?.method });
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
    }) as unknown as typeof fetch;
    const client = {
      connect: async () => 's',
      prompt: async () => ({ sessionId: 's', text: replyText, stopReason: 'end_turn' }),
      close: async () => {},
    };
    const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-coo' };
    const n = await feedAndCollect(
      cfg,
      client,
      { msgId: `sr-${idx}`, from: 'c-duty-cos', to: 'room', subject: '探针', body: '内容' },
      { fetchFn, chunkPost: (p) => chunks.push({ done: p.done }) },
    );
    assert.equal(n, 0, `静默回复 "${replyText}" 必须返 0`);
    assert.ok(!posts.some((p) => p.url.includes('/v1/council/messages') && p.method === 'POST'), '零 POST /v1/council/messages');
    assert.ok(chunks.some((c) => c.done === true), '发 done:true 与 0.9.43 TUI ○ 无回复契合');
  }
});

test('CB-8 补盲⑤白盒②：ws.onmessage 补走 filterFeedView 定向过滤（to=m-cos 零喂 / to=本席与 room 进后续闸链）', () => {
  const gateCtx = createFeedGateContext({ env: {} });
  const cfg = { ...resolveCouncilAcpConfig({} as NodeJS.ProcessEnv), feedSeat: 'c-duty-cos' };
  cfg.seatBinding = new Map([['c-duty-cos', 'r-duty-cos'], ['c-duty-coo', 'r-duty-coo']]);
  cfg.callerSeatNames = new Set(['m-cos']);
  const known = buildKnownSeats(cfg);
  const seen = new Set<string>();
  const fed: string[] = [];
  const feedOne = async (m: FeedMessage) => { fed.push(m.msgId); return 1; };
  let persistCount = 0;
  const persist = () => { persistCount += 1; };

  // ① 本次事故直接导火索复现：to=m-cos 私信（7756）→ c-duty-cos 经 ws 收到→ filterFeedView 拦截零喂入
  const rPriv = handleCouncilWsMessage(
    { type: 'council_message', message: { msg_id: '7756', from_seat: 'c-duty-coo', to_seat: 'm-cos', kind: 'chat', subject: '【探针】跨机发信实测', body: 'x' } },
    cfg, seen, undefined, gateCtx, feedOne, persist, known,
  );
  assert.equal(rPriv.admitted, false);
  assert.equal(rPriv.reason, 'filtered_by_feed_view', 'to=m-cos 私信被 filterFeedView 挡在门外');
  assert.equal(fed.length, 0);
  assert.ok(seen.has('7756'), '定向他席私信记 seen 零重拉');

  // ② to=c-duty-coo 定向信 → c-duty-cos 零喂入
  const rOther = handleCouncilWsMessage(
    { type: 'council_message', message: { msg_id: 'ae66', from_seat: 'c-duty-cos', to_seat: 'c-duty-coo', kind: 'chat', subject: '四问', body: 'x' } },
    cfg, seen, undefined, gateCtx, feedOne, persist, known,
  );
  assert.equal(rOther.admitted, false);
  assert.equal(rOther.reason, 'filtered_by_feed_view');
  assert.equal(fed.length, 0);

  // ③ to=c-duty-cos 定向人席信 → 正常放行进模型
  const rSelf = handleCouncilWsMessage(
    { type: 'council_message', message: { msg_id: 'd-self', from_seat: 'ceo', to_seat: 'c-duty-cos', kind: 'chat', subject: '定向问 cos', body: '请汇报' } },
    cfg, seen, undefined, gateCtx, feedOne, persist, known,
  );
  assert.equal(rSelf.admitted, true);
  assert.deepEqual(fed, ['d-self']);

  // ④ to=room 人席广播 → 正常放行进模型
  const rRoom = handleCouncilWsMessage(
    { type: 'council_message', message: { msg_id: 'r-bc', from_seat: 'm-cos', to_seat: 'room', kind: 'chat', subject: '房聊广播', body: '各位报态' } },
    cfg, seen, undefined, gateCtx, feedOne, persist, known,
  );
  assert.equal(rRoom.admitted, true);
  assert.deepEqual(fed, ['d-self', 'r-bc']);
  assert.ok(persistCount >= 4);
  // extractRefId 边界顺手覆验
  assert.equal(extractRefId('re: @x #fallback-id', '{"reply_to":"json-id"}'), 'json-id');
  assert.equal(extractRefId('re: @x #fallback-id', '{broken'), 'fallback-id');
});
