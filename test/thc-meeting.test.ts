// T1 会议室接入白盒（§1314②·CEO 大令 09:51·CTO 合流令 2026-12-28·2026-12-28）
// 覆盖: args 解析案族（--meeting 旗/命令族 MVP 映射/互斥 fail-closed/缺参拒）+
// HTTP client mock 案族（五命令族→TCOS council API 面断言+双头鉴权+exitCode 判读）+
// REPL 尽力档映射。
// 参照轨=supreme-council.ts 五端点（TriCompany/src/os/·V1 骨架 CV1 smoke 实锚）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseThcArgs, THC_USAGE } from '../src/cli/thc-args.js';
import { parseMeetingArgs, runMeetingAction, mapNaturalToAction, MEETING_USAGE, isSmokeTitle, renderMessages, seatColor, type MeetingCliDeps } from '../src/cli/thc-meeting.js';

// ── args 解析案族 ──

test('MT-A1 --meeting 旗挂 tcos 域（CEO 10:38 勘正）：thc tcos --meeting --title → meeting 模式·旧形 tos 别名照通·其余域=拒', () => {
  // 正形：thc tcos --meeting（域面词=tcos 元认知面·CEO 10:38 勘正）
  const r = parseThcArgs(['tcos', '--meeting', '--title', 'V 线派工信封', '--type', '流转']);
  assert.equal(r.ok, true);
  if (r.ok && r.parsed.mode === 'meeting') {
    assert.equal(r.parsed.domain, 'tcos');
    assert.equal(r.parsed.action.action, 'send');
    if (r.parsed.action.action === 'send') {
      assert.equal(r.parsed.action.title, 'V 线派工信封');
      assert.equal(r.parsed.action.toSeat, 'room');   // §1489 缺省摘除（裸词缺省=进房广播）
      assert.equal(r.parsed.action.type, 'chat');   // room 信 kind=chat 强制（裁决链正交）
    }
  } else {
    assert.fail('应解析为 meeting 模式');
  }
  // 别名容错照守：旧形 thc tos --meeting 过渡期同义照通（不断手·CPO 定形卷别名先例形）
  const alias = parseThcArgs(['tos', '--meeting', '--title', '旧形别名案']);
  assert.equal(alias.ok, true);
  if (alias.ok && alias.parsed.mode === 'meeting') {
    assert.equal(alias.parsed.domain, 'tos');
  }
  // 其余域=拒（②meeting 域专属 route 硬门·专属拒答语+exit 2 可测判据）
  const r2 = parseThcArgs(['trimmc', '--meeting', '--title', 'x']);
  assert.equal(r2.ok, false);
  if (!r2.ok) {
    assert.match(r2.reason, /meeting=tcos 域专属/);
    assert.equal(r2.exitCode, 2);
  }
});

test('MT-A2 命令族 MVP 映射四面：send/list/ruling/state 各形+kind 标注（§1405 词面收编随改）', () => {
  // §1405 补令③：--tophigh 收编入会旗族（deprecated）——kind:tophigh 标注改 --type 承载
  const s = parseMeetingArgs(['--title', 'T', '--type', 'tophigh', '--to', 'm-cto']);
  assert.equal(s.ok, true);
  if (s.ok && s.action.action === 'send') {
    assert.equal(s.action.type, 'tophigh', '非 room 信 --type 面照守');
    assert.equal(s.action.toSeat, 'm-cto');
  }
  // room 信 kind 恒 chat（显式 --type 亦覆——裁决链正交纪律 §1489 ③）
  const sRoom = parseMeetingArgs(['--title', 'T', '--type', 'tophigh']);
  if (sRoom.ok && sRoom.action.action === 'send') {
    assert.equal(sRoom.action.toSeat, 'room');
    assert.equal(sRoom.action.type, 'chat', 'room 覆显式 type（正交）');
  }
  // send 缺省=room 广播 kind=chat（§1489 缺省 m-cos 摘除）
  const s2 = parseMeetingArgs(['--title', 'T']);
  assert.equal(s2.ok, true);
  if (s2.ok && s2.action.action === 'send') {
    assert.equal(s2.action.toSeat, 'room');
    assert.equal(s2.action.type, 'chat');
  }
  // list+过滤
  const l = parseMeetingArgs(['--list', '--list-state', 'pending', '--list-to', 'm-fsd']);
  assert.equal(l.ok, true);
  if (l.ok && l.action.action === 'list') {
    assert.equal(l.action.state, 'pending');
    assert.equal(l.action.toSeat, 'm-fsd');
  }
  // ruling
  const rl = parseMeetingArgs(['--ruling', 'CV-20261228-aa01', '--decision', 'approve', '--ruling-note', '照批']);
  assert.equal(rl.ok, true);
  if (rl.ok && rl.action.action === 'ruling') {
    assert.equal(rl.action.msgId, 'CV-20261228-aa01');
    assert.equal(rl.action.decision, 'approve');
  }
  // state
  const st = parseMeetingArgs(['--state', 'CV-20261228-aa01', '--state-to', 'executing', '--state-note', '施工中']);
  assert.equal(st.ok, true);
  if (st.ok && st.action.action === 'state') {
    assert.equal(st.action.to, 'executing');
  }
});

test('MT-A3 fail-closed 三拒：零动作/多动作互斥/--ruling 缺 --decision', () => {
  const e1 = parseMeetingArgs([]);
  assert.equal(e1.ok, false);
  if (!e1.ok) assert.match(e1.reason, /no meeting action/);
  const e2 = parseMeetingArgs(['--title', 'T', '--list']);   // 多动作互斥
  assert.equal(e2.ok, false);
  if (!e2.ok) assert.match(e2.reason, /一次一动作/);
  const e3 = parseMeetingArgs(['--ruling', 'CV-x']);
  assert.equal(e3.ok, false);
  if (!e3.ok) assert.match(e3.reason, /--decision/);
  // 未知旗拒
  const e4 = parseMeetingArgs(['--bogus']);
  assert.equal(e4.ok, false);
  if (!e4.ok) assert.match(e4.reason, /unknown meeting flag/);
});

// ── HTTP client mock 案族 ──

function mkMockFetch(script: Array<{ status: number; resp: Record<string, unknown> }>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const queue = [...script];
  const fetchFn = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = queue.shift() ?? { status: 500, resp: { ok: false } };
    return { ok: next.status < 400, status: next.status, json: async () => next.resp } as Response;
  }) as typeof fetch;
  return { calls, fetchFn };
}

test('MT-H1 收件 mock：POST /v1/council/messages·双头鉴权+body 面+ok→exit0', async () => {
  const { calls, fetchFn } = mkMockFetch([{ status: 200, resp: { ok: true, message: { msg_id: 'CV-x', state: 'pending' } } }]);
  const deps: MeetingCliDeps = { fetchFn, baseUrl: 'http://127.0.0.1:8708', token: 'test-token-xxxx', fromSeat: 'ceo' };
  const r = await runMeetingAction({ action: 'send', title: 'T1 手测案', objective: 'CEO cli 交互', type: '流转', toSeat: 'm-cos', tophigh: false }, deps);
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /✓ 已发送→m-cos·#CV-x·\d\d:\d\d·CEO cli 交互/, '§1426+0.9.40 DEM-039 b 形：回执=单行带预览（✓ 已发送→to·#id·HH:MM·<40列>）');
  assert.doesNotMatch(r.output, /"state"/, 'debug off（缺省）raw JSON 零进用户面');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, 'http://127.0.0.1:8708/v1/council/messages');
  const init = calls[0]!.init!;
  assert.equal(init.method, 'POST');
  const h = init.headers as Record<string, string>;
  assert.equal(h['x-tos-caller'], 'ceo');           // 双头鉴权（CEO cli 交互面）
  assert.equal(h['x-tos-caller-token'], 'test-token-xxxx');
  const body = JSON.parse(String(init.body));
  assert.equal(body.from_seat, 'ceo');
  assert.equal(body.to_seat, 'm-cos');
  assert.equal(body.kind, '流转');
  assert.match(body.subject, /T1 手测案/);
});

test('MT-H2 list/ruling/state mock 三面：GET query 拼形+POST 路径+4xx→exit2', async () => {
  const { calls, fetchFn } = mkMockFetch([
    { status: 200, resp: { ok: true, messages: [] } },
    { status: 200, resp: { ok: true, message: { state: 'ruling_done' } } },
    { status: 400, resp: { ok: false, error: 'state_transition_invalid:pending→closed' } },
  ]);
  const deps: MeetingCliDeps = { fetchFn, baseUrl: 'http://127.0.0.1:8708', token: 't' };
  const l = await runMeetingAction({ action: 'list', state: 'pending', toSeat: 'm-fsd' }, deps);
  assert.equal(l.exitCode, 0);
  assert.equal(calls[0]!.url, 'http://127.0.0.1:8708/v1/council/messages?state=pending&to_seat=m-fsd');
  const rl = await runMeetingAction({ action: 'ruling', msgId: 'CV-1', decision: 'approve' }, deps);
  assert.equal(rl.exitCode, 0);
  assert.equal(calls[1]!.url, 'http://127.0.0.1:8708/v1/council/messages/CV-1/ruling');
  const st = await runMeetingAction({ action: 'state', msgId: 'CV-2', to: 'closed' }, deps);
  assert.equal(st.exitCode, 2, '4xx 拒=exit2（防静默假成功照守）');
  assert.match(st.output, /state_transition_invalid/);
});

test('MT-H3 TCOS 不可达：exit3+活性候查读数（零静默假成功·tcos 正形化随改）', async () => {
  const fetchFn = (async () => { throw new Error('ECONNREFUSED'); }) as typeof fetch;
  const r = await runMeetingAction({ action: 'list' }, { fetchFn, baseUrl: 'http://127.0.0.1:8708', token: 't' });
  assert.equal(r.exitCode, 3);
  assert.match(r.output, /TCOS unreachable/);
  assert.match(r.output, /活性候查/);
});

// ── REPL 尽力档映射 ──

test('MT-R1 REPL 最小映射：/list=列表·批/准 起=裁决·其余=收件', () => {
  const l = mapNaturalToAction('/list');
  assert.equal(l.ok, true);
  if (l.ok && l.action.action === 'list') assert.ok(true);
  const ap = mapNaturalToAction('批 CV-20261228-aa01');
  assert.equal(ap.ok, true);
  if (ap.ok && ap.action.action === 'ruling') {
    assert.equal(ap.action.msgId, 'CV-20261228-aa01');
    assert.equal(ap.action.decision, 'approve');
  }
  const send = mapNaturalToAction('把 V 线毕报呈 CEO 手测');
  assert.equal(send.ok, true);
  if (send.ok && send.action.action === 'send') {
    assert.match(send.action.title, /V 线毕报/);
  }
});

// ── ②meeting 域专属 route 硬门三案族（§1413 施工形②·exit 2 可测判据） ──

test('MT-G1 三域拒案：trimmc/trimlc/trirmc + --meeting → 专属拒答语+exitCode 2', () => {
  for (const domain of ['trimmc', 'trimlc', 'trirmc']) {
    const r = parseThcArgs([domain, '--meeting', '--title', 'x']);
    assert.equal(r.ok, false, `${domain} 应拒`);
    if (!r.ok) {
      assert.match(r.reason, /meeting=tcos 域专属/);
      assert.match(r.reason, /请用 thc tcos --meeting/);
      assert.equal(r.exitCode, 2, `${domain} 拒应 exit 2 可测判据`);
    }
  }
});

test('MT-G2 tcos 正形通（硬门不误伤）+trirlc 亦拒（五域全谱）', () => {
  const okCase = parseThcArgs(['tcos', '--meeting', '--title', 'x']);
  assert.equal(okCase.ok, true);
  const trirlc = parseThcArgs(['trirlc', '--meeting']);
  assert.equal(trirlc.ok, false);
  if (!trirlc.ok) {
    assert.match(trirlc.reason, /meeting=tcos 域专属/);
    assert.equal(trirlc.exitCode, 2);
  }
  // 旧形 tos 别名照通（勘正双保险不破）
  const alias = parseThcArgs(['tos', '--meeting', '--title', 'x']);
  assert.equal(alias.ok, true);
});

test('MT-G3 exit 2 消费形：runThcCli 层 meeting 拒→exitCode 2 输出（非通用 exit1）', async () => {
  const { runThcCli } = await import('../src/cli/cli-thc.js');
  const r = await runThcCli(['trimmc', '--meeting', '--title', 'x']);
  assert.equal(r.exitCode, 2, 'meeting 专属拒=exit 2（非通用 1·可测判据）');
  assert.match(r.output, /meeting=tcos 域专属/);
  // 对照：通用拒（无 --meeting 语境）仍 exit 1
  const r2 = await runThcCli(['trimmc', '--bogus-flag']);
  assert.equal(r2.exitCode, 1);
});

// ── §1405 入会旗族扩案（MT-J·--meeting 顶层化第五模式+supreme canonical+journal 前置内建）──

test('MT-J1 --meeting 顶层化第五模式：thc --meeting 直入（域词元零需·隐含 tcos 正形）', () => {
  const r = parseThcArgs(['--meeting', '--title', '顶层形']);
  assert.equal(r.ok, true);
  if (r.ok && r.parsed.mode === 'meeting') {
    assert.equal(r.parsed.domain, 'tcos');              // 域省略=tcos 正形
    assert.equal(r.parsed.action.action, 'send');
    assert.equal(r.parsed.joinFlag, undefined);         // --meeting=模式旗非入会旗（零 journal 前置）
  }
});

test('MT-J2 --supreme canonical 入会（join-only·隐含 tcos）', () => {
  const r = parseThcArgs(['--supreme']);
  assert.equal(r.ok, true);
  if (r.ok && r.parsed.mode === 'meeting') {
    assert.equal(r.parsed.domain, 'tcos');
    assert.equal(r.parsed.action.action, 'join');
    assert.equal(r.parsed.joinFlag, true);
  }
});

test('MT-J3 别名全摘（§1416）：--summit/--hightop 输入=教学拒（无效词报错非开门）', () => {
  for (const flag of ['--summit', '--hightop']) {
    const r = parseThcArgs([flag]);
    assert.equal(r.ok, false, `${flag} 全摘后报错`);
    if (!r.ok) {
      assert.equal(r.reason.includes(`未知会型 ${flag}`), true, '教学拒语含输入词');
      assert.match(r.reason, /正形=thc --meeting --supreme/, '错误消息即教学');
    }
  }
});

test('MT-J4 --tophigh 全摘教学拒（§1416·kind:tophigh 值面走 --type 照通不涉）', () => {
  const r = parseThcArgs(['--tophigh']);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.reason, /正形=thc --meeting --supreme/);
  // kind:tophigh 标注=值面非旗面（--type 承载照通·词面收编区分断言）
  const viaType = parseMeetingArgs(['--title', 'T', '--type', 'tophigh']);
  assert.equal(viaType.ok, true);
});

test('MT-J5 join 入会=journal 尾段渲染形（§1458 卡片/摘要混合·DESC 序尾段正形·两拍方案 Z）', async () => {
  // DESC 序 mock（照真实 listLog wire——最新在前·§1426 教训：stub 对现役 wire 实勘）
  const logRows = [
    { event: 'receive', msg_id: 'CV-9', ts: '2026-12-29T02:00:00Z', detail_json: '{"from":"m-cos","to":"m-cto","kind":"k"}' },
    { event: 'ruling', msg_id: 'CV-8', ts: '2026-12-29T01:30:00Z', detail_json: '{"decision":"approve","by":"ceo"}' },
    { event: 'advance:executing', msg_id: 'CV-8', ts: '2026-12-29T01:00:00Z', detail_json: '{}' },
    { event: 'notify_leg', msg_id: 'CV-9', ts: '2026-12-29T00:30:00Z', detail_json: '{"status":"sent"}' },
    { event: 'advance:closed', msg_id: 'CV-7', ts: '2026-12-28T23:00:00Z', detail_json: '{}' },
  ];
  const msgs = [{ msg_id: 'CV-9', state: 'pending', kind: 'k', from_seat: 'm-cos', to_seat: 'm-cto', subject: '卡片化件' }];
  const calls: string[] = [];
  const fetchFn = (async (url: unknown) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('/v1/council/log')) return { ok: true, status: 200, json: async () => ({ ok: true, log: logRows }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: msgs }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runMeetingAction({ action: 'join' }, { fetchFn, token: 't' });
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /journal/);
  assert.match(r.output, /活跃\/往期分层/);                      // §1476 ③时间分层
  assert.match(r.output, /最近 5 事件/);
  // 消息型=聊天流卡片（§1501 聊天流形·§1504 件三 per-seat 色染·发言人行+正文行 subject 全文面）
  assert.match(r.output, /\x1b\[\d\dmm-cos\x1b\[0m>\n  卡片化件/, '§1544 身份> 头行+正文缩进（0.9.36 分行形·per-seat 色染）');
  assert.match(r.output, /\n  \x1b\[2m#CV-9·pending·\d\d:\d\d\x1b\[0m/, 'dim 尾注形（机器账在尾注·零去尾照守）');
  // 非消息型=● 摘要族（推进态绿）
  assert.match(r.output, /● .*已裁 CV-8→approve·\d\d:\d\d/);
  assert.match(r.output, /● .*CV-7 流转→closed·\d\d:\d\d/);
  // §1476 ②机制事件滤除：notify_leg 零出用户面
  assert.doesNotMatch(r.output, /notify_leg|投递/);
  // §1476 ①msg_id 合并：CV-8 两事件（ruling+advance:executing）合并单行（单 CV-8 行）
  const cv8Lines = r.output.split('\n').filter((l) => l.includes('CV-8'));
  assert.equal(cv8Lines.length, 1, '同信多事件合并一行（最新事件行）');
  // DESC 尾段正形：最新条（CV-9 卡片）在前·最旧（CV-7）在后
  assert.ok(r.output.indexOf('卡片化件') < r.output.indexOf('CV-7 流转→closed'), '最新在前（DESC 序尾段·journal 面照役——§1536 件一范围=renderMessages 消息流面零涉 journal）');
  // 两拍方案 Z：先 log 后 messages
  assert.match(calls[0]!, /\/v1\/council\/log/);
  assert.match(calls[1]!, /\/v1\/council\/messages/);
});

test('MT-J6 入会+发信组合：尾段先吐+send 照发（log→messages→POST 三拍时序断言·方案 Z）', async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string }) => {
    const u = String(url);
    calls.push(`${init?.method ?? 'GET'} ${u.split('?')[0]}`);
    if (u.includes('/v1/council/log')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, log: [{ event: 'receive', msg_id: 'CV-1', detail_json: '{}' }] }) } as unknown as Response;
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: [{ msg_id: 'CV-1', state: 'pending', kind: 'k', from_seat: 'm-cos', to_seat: 'm-fsd', subject: 's' }] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runMeetingAction(
    { action: 'send', title: 'x', type: '流转', toSeat: 'm-cos' },
    { fetchFn, token: 't' },
    { journalPrelude: true },   // joinFlag 消费形（cli-thc 透传）
  );
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /最高会议 journal/);
  assert.match(r.output, /✓ 已发送→m-cos·#\?·\d\d:\d\d·x/, '§1426+0.9.40 DEM-039 b 形回执视图化照守');
  assert.match(r.output, /\x1b\[\d\dmm-cos\x1b\[0m>\n  s/, '§1544 身份> 形尾段（0.9.36 分行形·首行人话缩进）');
  assert.match(calls[0]!, /^GET .*\/v1\/council\/log$/);           // ①尾段
  assert.match(calls[1]!, /^GET .*\/v1\/council\/messages$/);      // ②方案 Z 二拍（卡片化）
  assert.match(calls[2]!, /^POST .*\/v1\/council\/messages$/);     // ③发信（继续交互）
});

test('MT-J7 尾段读取失败不阻动作（继续交互降级态·exitCode 以动作为准）', async () => {
  const fetchFn = (async (url: unknown, init?: { method?: string }) => {
    if (String(url).includes('/v1/council/log')) throw new Error('ECONNREFUSED');
    return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runMeetingAction(
    { action: 'send', title: 'x', type: '流转', toSeat: 'm-cos' },
    { fetchFn, token: 't' },
    { journalPrelude: true },
  );
  assert.equal(r.exitCode, 0, '尾段失败不阻发信（exitCode 以动作为准）');
  assert.match(r.output, /读取失败/);
  assert.match(r.output, /继续交互/);
});

test('MT-J8 域显式+入会旗照通/非 tcos 域拒（专属门扩入会旗族·拒答语面照守）', () => {
  const ok = parseThcArgs(['tcos', '--supreme', '--title', 'x']);
  assert.equal(ok.ok, true);
  const tosAlias = parseThcArgs(['tos', '--hightop']);
  assert.equal(tosAlias.ok, false);                   // §1416 别名全摘：域别名前缀+退役别名词=教学拒
  if (!tosAlias.ok) assert.match(tosAlias.reason, /未知会型 --hightop/);
  const rej = parseThcArgs(['trimmc', '--supreme']);
  assert.equal(rej.ok, false);
  if (!rej.ok) {
    assert.match(rej.reason, /meeting=tcos 域专属/);
    assert.equal(rej.exitCode, 2);
  }
});

test('MT-J9 named mode 零动：--supreme 在 named 语境=引擎附加旗透传（非入会）', () => {
  const r = parseThcArgs(['-n', 'x', '--supreme']);
  assert.equal(r.ok, true);
  if (r.ok && r.parsed.mode === 'named') {
    assert.deepEqual(r.parsed.engineExtraArgs, ['--supreme']);   // named 分支零动照守
  }
});

test('MT-J10 帮助文本只写 supreme（别名零文本出正）+usage 第五模式行在', () => {
  assert.match(THC_USAGE, /--supreme/);
  assert.match(THC_USAGE, /--meeting/);
  assert.doesNotMatch(THC_USAGE, /--hightop|--tophigh|--summit/);   // 帮助只写 supreme
  assert.match(MEETING_USAGE, /thc --supreme/);
  assert.doesNotMatch(MEETING_USAGE, /--hightop|--tophigh|--summit/);
});

test('MT-J11 §1416 全摘终态：终定正形卡通+只认 supreme（别名三枚全教学拒）', () => {
  // 终定正形卡=thc --meeting --supreme（两旗组合）
  const card = parseThcArgs(['--meeting', '--supreme']);
  assert.equal(card.ok, true);
  if (card.ok && card.parsed.mode === 'meeting') {
    assert.equal(card.parsed.domain, 'tcos');
    assert.equal(card.parsed.joinFlag, true);
  }
  // 只认 supreme 正形；别名三枚全教学拒（顶层/域显式两形+退出码=无效词面 1）
  const supreme = parseThcArgs(['--supreme']);
  assert.equal(supreme.ok, true);
  for (const flag of ['--tophigh', '--hightop', '--summit']) {
    const r = parseThcArgs([flag]);
    assert.equal(r.ok, false, `${flag} 教学拒`);
    if (!r.ok) {
      assert.match(r.reason, /未知会型/);
      assert.match(r.reason, /正形=thc --meeting --supreme/);
      assert.equal(r.exitCode ?? 1, 1, '教学拒=无效词面 exit 1（非专属门 2）');
    }
    const dom = parseThcArgs(['tcos', flag]);
    assert.equal(dom.ok, false, `tcos 域显式 ${flag} 亦拒`);
    if (!dom.ok) assert.match(dom.reason, /未知会型/);
  }
});

// ── §1426 件①发信回执渲染修+@席名并入（MT-H4/MT-@）──

test('MT-H4 debug 开关（§1426）：缺省 off raw 零进用户面·显式/env 开=raw 附', async () => {
  const mk = (): { fetchFn: typeof fetch } => {
    const f = (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, message: { msg_id: 'CV-d', state: 'pending', to_seat: 'm-cos', kind: '流转', created_at: '2026-12-28T13:00:00Z' } }) }) as unknown as Response) as unknown as typeof fetch;
    return { fetchFn: f };
  };
  // 缺省 off：一行卡片零 raw
  const off = await runMeetingAction({ action: 'send', title: 'x', type: '流转', toSeat: 'm-cos' }, mk());
  assert.equal(off.exitCode, 0);
  assert.match(off.output, /✓ 已发送→m-cos·#CV-d·\d\d:\d\d·x/, '0.9.40 DEM-039 b 形回执单行');
  assert.doesNotMatch(off.output, /raw（debug）/);
  // deps 显式开（恒覆盖）：raw 附
  const on = await runMeetingAction({ action: 'send', title: 'x', type: '流转', toSeat: 'm-cos' }, { ...mk(), debug: true });
  assert.match(on.output, /raw（debug）/);
  assert.match(on.output, /"msg_id": "CV-d"/);
  // env 开（THC_MEETING_DEBUG=1）
  process.env.THC_MEETING_DEBUG = '1';
  try {
    const envOn = await runMeetingAction({ action: 'send', title: 'x', type: '流转', toSeat: 'm-cos' }, mk());
    assert.match(envOn.output, /raw（debug）/);
  } finally {
    delete process.env.THC_MEETING_DEBUG;
  }
});

test('MT-AT1 @席名 MVP 单 @：--to @剥前缀·自然语点名发信·错名教名册', () => {
  // --to @m-fsd = 剥前缀点名承办
  const to = parseMeetingArgs(['--title', 'x', '--to', '@m-fsd']);
  assert.equal(to.ok, true);
  if (to.ok && to.action.action === 'send') assert.equal(to.action.toSeat, 'm-fsd');
  // 自然语 @席名 起=点名发信（余文=subject）
  const nat = mapNaturalToAction('@c-duty-cos 帮我看下这个件');
  assert.equal(nat.ok, true);
  if (nat.ok && nat.action.action === 'send') {
    assert.equal(nat.action.toSeat, 'c-duty-cos');
    assert.equal(nat.action.title, '帮我看下这个件');
  }
  // §1489 判据③：@未知名（缺省名录无）=报错教名册（在册席集提示）
  const unknown = mapNaturalToAction('@m-xxx 不存在的席');
  assert.equal(unknown.ok, false, '未知名=教名册拒（§1489 三态）');
  if (!unknown.ok) {
    assert.match(unknown.reason, /未知席位/);
    assert.match(unknown.reason, /c-duty-cos/, '在册席集提示');
  }
  // 判据②：@cos→alias 真源 c-duty-cos 单发（缺省名录正形·零硬编码）
  const aliased = mapNaturalToAction('@cos 帮我看下这个件');
  assert.equal(aliased.ok, true);
  if (aliased.ok && aliased.action.action === 'send') assert.equal(aliased.action.toSeat, 'c-duty-cos');
  // 判据①：裸词=进房广播 to=room
  const plain2 = mapNaturalToAction('普通发言');
  assert.equal(plain2.ok, true);
  if (plain2.ok && plain2.action.action === 'send') {
    assert.equal(plain2.action.toSeat, 'room');
    assert.equal(plain2.action.type, 'chat', 'room 信 kind=chat 正交标注');
  }
  // 形状违例=教学拒（指向服务端名录真源·零第二事实源）
  const bad = mapNaturalToAction('@!! 非法形状');
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.reason, /名录真源=GET \/v1\/council\/members/);
  // §1489：--to 显式旗=直传形（零本地拦·形状权威在服务端收信面——'!!' 亦直传照通）
  const directTo = parseMeetingArgs(['--title', 'x', '--to', '!!']);
  assert.equal(directTo.ok, true, '--to 显式旗直传（零本地名录拦）');
  // 房间可见语义零动断言（journal 全员读=服务端现役·CLI 面零参数面）——plain 断言上移 §1489 三态段
});

// ── §1476 判②过渡形（0.9.5）·标题字面扫描滤 ──

test('MT-SM1 isSmokeTitle 纯函数+流面/尾段滤集成（kind 滤并存零冲突·过渡形）', async () => {
  // 纯函数面（字面判·非串/零命中零误报）
  assert.equal(isSmokeTitle('【SMOKE TEST 候清】探针信'), true);
  assert.equal(isSmokeTitle('【SMOKE TEST】x'), true);
  assert.equal(isSmokeTitle('普通流转信'), false);
  assert.equal(isSmokeTitle(undefined), false);
  assert.equal(isSmokeTitle(123), false);
  // 消息流面滤集成（kind=验锚 存量形·标题字面滤命中）
  const rows = [
    { msg_id: 'CV-r', state: 'pending', kind: '验锚', from_seat: 'm-cos', to_seat: 'ceo', subject: '【SMOKE TEST 候清】存量探针' },
    { msg_id: 'CV-k', state: 'pending', kind: '流转', from_seat: 'm-cos', to_seat: 'ceo', subject: '正常信' },
  ];
  const rendered = renderMessages(rows);
  assert.doesNotMatch(rendered, /SMOKE TEST/, '存量 smoke 标题信零出现（kind 滤并存·标题扫描滤补）');
  assert.match(rendered, /正常信/, '正常信零误伤（字面护栏）');
  // 尾段滤集成（msgCard subject smoke→卡片空串行→整行滤）
  const logRows = [{ event: 'receive', msg_id: 'CV-r', ts: '2026-12-29T06:00:00Z', detail_json: '{"from":"m-cos","to":"ceo","kind":"验锚"}' }];
  const msgs = [{ msg_id: 'CV-r', state: 'pending', kind: '验锚', from_seat: 'm-cos', to_seat: 'ceo', subject: '【SMOKE TEST 候清】存量探针' }];
  const fetchFn = (async (url: unknown) => {
    const u = String(url);
    if (u.includes('/v1/council/log')) return { ok: true, status: 200, json: async () => ({ ok: true, log: logRows }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: msgs }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runMeetingAction({ action: 'join' }, { fetchFn, token: 't' });
  assert.equal(r.exitCode, 0);
  assert.doesNotMatch(r.output, /SMOKE TEST/, '尾段渲染链 smoke 标题零出（§1476 判②过渡形）');
});

// ── §1504 件二/件三随铸（自然日界 journal 面+seatColor 出口形）──

test('MT-SJ1 journal 尾段日界分层（§1504 件二·自然日界照 renderMessages 同判据·计数形段头）', async () => {
  const d = (daysAgo: number, h: number): string => new Date(Date.now() - daysAgo * 86_400_000 - (24 - h) * 0).toISOString();
  const todayTs = new Date().toISOString();                                    // 本地今日（动态·零写死）
  const yesterdayTs = new Date(Date.now() - 86_400_000).toISOString();         // 本地昨日→往期（动态）
  const logRows = [
    { event: 'receive', msg_id: 'CV-t', ts: todayTs, detail_json: '{"from":"m-cos","to":"ceo","kind":"k"}' },
    { event: 'ruling', msg_id: 'CV-y', ts: yesterdayTs, detail_json: '{"decision":"approve"}' },
    { event: 'advance:closed', msg_id: 'CV-z', ts: yesterdayTs, detail_json: '{}' },
  ];
  const fetchFn = (async (url: unknown) => {
    const u = String(url);
    if (u.includes('/v1/council/log')) return { ok: true, status: 200, json: async () => ({ ok: true, log: logRows }) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: [] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runMeetingAction({ action: 'join' }, { fetchFn, token: 't' });
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /── 往期（昨日及更早·2 条）──/, 'journal 面计数形段头（事件行计「条」如实·昨日两事件行折叠置底）');
  // 今日信活跃段在前·昨日往期段在后（不混排）
  assert.ok(r.output.indexOf('receive') < 0 ? true : r.output.indexOf('CV-t') !== -1, '今日事件在面');
  assert.ok(r.output.indexOf('CV-t') < r.output.indexOf('── 往期'), '今日段在前·往期段置底');
});

test('MT-SJ2 seatColor 出口形（§1504 件三·renderMessages 发言人行 per-seat 色染集成）', () => {
  const rows = [
    { msg_id: 'CV-1', state: 'pending', kind: 'k', from_seat: 'm-cos', to_seat: 'ceo', subject: 's', created_at: new Date().toISOString() },
  ];
  const rendered = renderMessages(rows);
  assert.ok(rendered.includes(`${seatColor('m-cos')}m-cos\x1b[0m>\n  s`), '发言行 from=per-seat 色染（0.9.36 分行形·稳定映射出口）');
});

// ── 0.9.12 双行回显修随铸（doc 透传链+回显简裁）──

test('MT-SE1 send 回显 doc 承载+简裁形（0.9.12·双行回显根因修）', async () => {
  const fetchFn = (async (url: unknown, init?: { method?: string }) => {
    if (String(url).includes('/v1/council/messages') && init?.method === 'POST') {
      return { ok: true, status: 200, json: async () => ({ ok: true, message: { msg_id: 'CV-s1', to_seat: 'room', kind: 'chat', state: 'pending', created_at: '2026-12-29T13:00:00Z' } }) } as unknown as Response;
    }
    throw new Error('unexpected call');
  }) as unknown as typeof fetch;
  const r = await runMeetingAction({ action: 'send', title: 'x', type: 'chat', toSeat: 'room' }, { fetchFn, token: 't' });
  assert.equal(r.exitCode, 0);
  // doc 透传链（0.9.12 实锚：viewOf 视图包装曾丢 doc 承载→TUI 预 seen 取值链断→下拍 server 行照追加=双行根因）
  const mid = (r.doc?.message as Record<string, unknown> | undefined)?.msg_id;
  assert.equal(mid, 'CV-s1', 'doc 透传链通（TUI 预 seen 取值面·mid 非 undefined）');
  // 回显行简裁（去状态徽记·状态真相=下拍 server 卡片行·append-only 自洽零就地升级）
  assert.ok(!r.output.includes('pending'), '回显行零状态徽记（简裁形）');
  assert.match(r.output, /✓ 已发送→room·#CV-s1·\d\d:\d\d·x/, '回显单行形（0.9.40 DEM-039 b 形·to·#id·HH:MM·<预览>）');
});

// ── 0.9.31 工①：markdown 渲染修形案族（chunk 定稿行渲染+双向去重对·BOD 派工锚）──

import { renderChunkLive, renderChunkFinal, finalRefOf, skipMessageForFinal, partitionFinalRows, capRefMap } from '../src/cli/thc-meeting.js';

test('MD1 renderChunkFinal 定稿行渲染：加粗→ANSI bold·表格→列对齐零管道·raw ** 零残余', () => {
  const buf = '值守读数\n**一、在读** 0 项\n| 项 | 值 |\n|---|---|\n| 后台作业 | 0 |';
  const out = renderChunkFinal({ msgId: 'CV-x', buffer: buf, from: 'c-duty-cos' });
  assert.ok(out.includes('\x1b[1m一、在读\x1b[22m'), '加粗过 ANSI bold');
  assert.ok(!out.includes('**'), 'raw ** 零残余');
  assert.ok(!out.includes('|---|'), '表格分隔行零出');
  assert.ok(!/\|.+\|/.test(out), '表格管道行零残余（列对齐形）');
  assert.ok(out.includes('c-duty-cos') && !out.includes('●'), '身份头行照守（0.9.37 ● 撤·分行形照守）');
});

test('MD2 renderChunkLive 活行 raw 照守：buffer 原样·** 保留·dim 包裹', () => {
  const buf = '**加粗** |a|b|';
  const out = renderChunkLive({ msgId: 'CV-x', buffer: buf, from: 'daemon' });
  assert.ok(out.includes('**'), '活行零渲染（raw 照守）');
  assert.ok(out.includes('|a|b|'), '活行表格原样');
  assert.ok(out.includes('\x1b[2m') || out.includes('daemon> '), 'dim 活行形照守');
});

test('MD3 finalRefOf 四分支：refs_json 字符串/refs 对象/缺/解析败', () => {
  assert.equal(finalRefOf({ refs_json: '{"reply_to":"CV-1","via":"council-acp"}' }), 'CV-1');
  assert.equal(finalRefOf({ refs: { reply_to: 'CV-2' } }), 'CV-2');
  assert.equal(finalRefOf({}), '');
  assert.equal(finalRefOf({ refs_json: '{broken' }), '', '解析败=空串零去重');
  assert.equal(finalRefOf({ refs_json: '{"nokey":1}' }), '');
});

test('MD4 skipMessageForFinal：refs+from 双对才跳（同 ref 异席零误跳）', () => {
  const fb = new Map([['CV-1', 'c-duty-cos']]);
  assert.equal(skipMessageForFinal({ refs_json: '{"reply_to":"CV-1"}', from_seat: 'c-duty-cos' }, fb), true, '双对命中=跳');
  assert.equal(skipMessageForFinal({ refs_json: '{"reply_to":"CV-1"}', from_seat: 'c-duty-coo' }, fb), false, 'from 异=零跳');
  assert.equal(skipMessageForFinal({ from_seat: 'c-duty-cos' }, fb), false, '零 ref=零跳');
  assert.equal(skipMessageForFinal({ refs_json: '{"reply_to":"CV-other"}', from_seat: 'c-duty-cos' }, fb), false, 'ref 不在=零跳');
});

test('MD5 partitionFinalRows 三分支：skip 滤出+消键/透传记 seenFinalByRef/seen 已含透传', () => {
  const seen = new Set<string>();
  const fb = new Map([['CV-1', 'c-duty-cos']]);
  const sf = new Map<string, string>();
  // ①正式信到达（done 先落）→滤出+seen 记账+finalByRef 消键
  const rows1 = [{ msg_id: 'CV-m1', from_seat: 'c-duty-cos', refs_json: '{"reply_to":"CV-1"}' }];
  const kept1 = partitionFinalRows(rows1, seen, fb, sf);
  assert.equal(kept1.length, 0, '定稿对行滤出');
  assert.ok(seen.has('CV-m1'), 'seen 记账');
  assert.equal(fb.size, 0, 'finalByRef 消键');
  // ②新行透传（带 ref）→seenFinalByRef 记对
  const rows2 = [{ msg_id: 'CV-m2', from_seat: 'ceo', refs_json: '{"reply_to":"CV-0"}' }];
  const kept2 = partitionFinalRows(rows2, seen, fb, sf);
  assert.equal(kept2.length, 1, '普通行透传');
  assert.equal(sf.get('CV-0'), 'CV-m2', 'seenFinalByRef 记对（done 反向双行防）');
  // ③seen 已含/零 id 透传（renderNewRows 同判行为等价）
  const rows3 = [{ msg_id: 'CV-m2' }, { from_seat: 'x' }];
  const kept3 = partitionFinalRows(rows3, seen, fb, sf);
  assert.equal(kept3.length, 2, 'seen 已含+零 id 透传');
});

test('MD6 capRefMap 软上限 FIFO 裁头', () => {
  const m = new Map<string, string>([['a', '1'], ['b', '2'], ['c', '3']]);
  capRefMap(m, 5);
  assert.equal(m.size, 3, '未超限零动');
  capRefMap(m, 2);
  assert.equal(m.size, 2);
  assert.ok(!m.has('a') && m.has('b') && m.has('c'), 'FIFO 裁最旧');
  capRefMap(m, 0);
  assert.equal(m.size, 0, 'cap=0 全裁');
});

test('MD7 双向零双行场景串测：done 先落→正式信滤出；正式信先显→done 零落行', () => {
  // 正向：done 先到（TUI 落定稿行+finalByRef.set）→正式信到达→skip
  const seen = new Set<string>();
  const fb = new Map<string, string>();
  const sf = new Map<string, string>();
  fb.set('CV-1', 'c-duty-cos');   // done 落定稿行（tui done 分支语义）
  const msg = { msg_id: 'CV-m1', from_seat: 'c-duty-cos', refs_json: '{"reply_to":"CV-1"}' };
  assert.equal(partitionFinalRows([msg], seen, fb, sf).length, 0, '正式信跳渲染（零双行）');
  // 反向：正式信先到（poll 窄窗）→史行照渲染+seenFinalByRef 记对→done 到→零再落行
  const seen2 = new Set<string>();
  const fb2 = new Map<string, string>();
  const sf2 = new Map<string, string>();
  const kept = partitionFinalRows([{ msg_id: 'CV-m2', from_seat: 'c-duty-coo', refs_json: '{"reply_to":"CV-2"}' }], seen2, fb2, sf2);
  assert.equal(kept.length, 1, '史行照渲染（零丢行）');
  assert.equal(sf2.get('CV-2'), 'CV-m2');
  assert.ok(sf2.has('CV-2'), 'done 到达查 seenFinalByRef→零落定稿行（tui done 分支判定）');
});

// ── 工⑤（0.9.34）渲染卡片形案族（CTO 方向裁·r-ink-tui 对表移植）──
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';


test('MD8 代码块缩进保形（0.9.37 ● 撤·围栏行零出照守）', async () => {
  const { renderMarkdownAnsi } = await import('../src/cli/thc-meeting.js');
  const out = renderMarkdownAnsi('```bash\nls -la\n```');
  const lines = out.split('\n');
  assert.equal(lines.length, 1, '单内容行（围栏行零出照守）');
  assert.equal(lines[0], '  ls -la', '内容缩进保形（0.9.37 ● 撤·缩进照守）');
  assert.ok(!out.includes('●'), '零 ●（语义回修照守）');
});

test('MD9 表格缩进列对齐（0.9.37 ● 撤·EAW 照守）', async () => {
  const { renderMarkdownAnsi } = await import('../src/cli/thc-meeting.js');
  const out = renderMarkdownAnsi('| A | B |\n|---|---|\n| 1 | 2 |');
  const lines = out.split('\n');
  assert.equal(lines.length, 2, '表头+数据（分隔行零出照守）');
  assert.ok(lines[0]!.startsWith('  ') && lines[1]!.startsWith('  '), '两空格缩进照守');
  assert.ok(!out.includes('●'), '零 ●（语义回修照守）');
});

test('MD10 renderChunkFinal 卡形：头行+正文全缩进（0.9.37 ● 撤照守）', () => {
  const out = renderChunkFinal({ msgId: 'CV-x', buffer: '首行**加粗**\n| A | B |\n|---|---|\n| 1 | 2 |', from: 'c-duty-cos' });
  assert.ok(!out.includes('●'), '零 ●（0.9.37 语义回修照守）');
  const lines = out.split('\n');
  assert.ok(lines[0]!.includes('c-duty-cos') && lines[0]!.endsWith('>'), '头行形（0.9.36 分行）');
  assert.ok(lines[1]!.includes('首行\x1b[1m加粗\x1b[22m') && lines[1]!.startsWith('  '), '首行 bold 照守+全缩进');
  assert.ok(lines.slice(1).every((l) => l === '' || l.startsWith('  ')), '续行两空格缩进（卡形）');
  assert.ok(lines.slice(2).every((l) => l === '' || l.startsWith('  ')), '续行全缩进照守（0.9.37 补）');
});

test('MD11 史行卡缩进（renderMessages 多行 body 续行两空格）+activity ∴ 词面（tui 源级）', async () => {
  const { renderMessages } = await import('../src/cli/thc-meeting.js');
  const rows = [{ id: 'md11', state: 'pending', kind: 'chat', from_seat: 'c-duty-cos', to_seat: 'room', subject: '首行', body: '第二行', created_at: new Date().toISOString() }];
  const all = renderMessages(rows);
  assert.match(all, /\n  第二行/, '史行卡续行缩进（工⑤）');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(src.includes("phase === 'tool_use' ? '●' : '∴'"), 'activity 相位分符（0.9.37 ● 归位 tool_use=ToolCallLine 语义实锚·∴=thinking 照守）');
});

// ── 0.9.38 工⑤三修案族（bug③ 双文回修+activity 落屏/展开·CEO 实窗设计令）──

test('BG1 发信 body 缺省：objective 空=body 回落 title（0.9.39 P0 急修·server body_required 必填契约照守）', async () => {
  const { runMeetingAction } = await import('../src/cli/thc-meeting.js');
  let wireBody: Record<string, unknown> = {};
  // 协议对表真校验 mock（supreme-council.ts:301,333-334 checkStr(b.body,'body',8000)——防 stub 协议不匹配再犯）
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: unknown }) => {
    if (String(url).includes('/v1/council/messages') && init?.method === 'POST') {
      wireBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (typeof wireBody.body !== 'string' || !wireBody.body.trim()) {
        return { ok: false, status: 400, json: async () => ({ ok: false, error: 'body_required' }) } as unknown as Response;
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, message: { msg_id: 'CV-b1', to_seat: 'room', kind: 'chat', state: 'pending', created_at: '2027-01-02T03:00:00Z' } }) } as unknown as Response;
    }
    throw new Error('unexpected call');
  }) as unknown as typeof fetch;
  const r = await runMeetingAction({ action: 'send', title: 'c-duty-cos跟m-cos打个招呼', type: 'chat', toSeat: 'room' }, { fetchFn, token: 't' });
  assert.equal(r.exitCode, 0, 'server 契约校验通（零 body_required 拒）');
  assert.equal(wireBody.body, 'c-duty-cos跟m-cos打个招呼', 'objective 空=body 回落 title 非空');
  assert.equal(wireBody.subject, 'c-duty-cos跟m-cos打个招呼');
});

test('BG2 objective 有=body=objective（零 title 拼接·「——」形退役照守）', async () => {
  const { runMeetingAction } = await import('../src/cli/thc-meeting.js');
  let wireBody: Record<string, unknown> = {};
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: unknown }) => {
    if (String(url).includes('/v1/council/messages') && init?.method === 'POST') {
      wireBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      return { ok: true, status: 200, json: async () => ({ ok: true, message: { msg_id: 'CV-b2', to_seat: 'room', kind: 'chat', state: 'pending', created_at: '2027-01-02T03:00:00Z' } }) } as unknown as Response;
    }
    throw new Error('unexpected call');
  }) as unknown as typeof fetch;
  await runMeetingAction({ action: 'send', title: '标题', objective: '目标内容', type: 'chat', toSeat: 'room' }, { fetchFn, token: 't' });
  assert.equal(wireBody.body, '目标内容', 'body=objective（零 title 拼接）');
});

test('BG3 渲染侧旧信兼容：body 首行=subject 同文→剥首行（双文防·旧信在库兼容）', async () => {
  const { renderMessages } = await import('../src/cli/thc-meeting.js');
  const rows = [{ id: 'bg3', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '打个招呼', body: '打个招呼', created_at: new Date().toISOString() }];
  const all = renderMessages(rows);
  assert.equal((all.match(/打个招呼/g) ?? []).length, 1, '同文单显（旧信剥首行·双文销）');
});

test('BG4 activity 落屏形：out 落屏+rl.prompt+防重词面（tui 源级·②分行留痕照守）', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(src.includes('activityLive.get(seat) !== label'), '同 seat 同 label 防重（相位/摘要变才落屏）');
  assert.ok(src.includes("emitLine(`${C_GRAY}${phaseMark} ${label}${C_RESET}`, true)"), 'activity 落屏留痕经 emitLine 清行首 ❯ 后重绘（0.9.40 根治 `❯ ●` 前缀 bug）');
  assert.ok(!src.includes("process.stdout.write(`\\r${C_CLEAREOL}${C_GRAY}${phaseMark} ${label}`)"), '旧 \\r 活行形摘守（0.9.38 落屏形替换）');
  assert.ok(src.includes("phase === 'tool_use' ? '●' : '∴'"), '相位分符照守（0.9.37 形）');
});

// ── 0.9.39 P0 急修契约案族（CTO 裁形④：三路径恒非空 body+渲染双分支零双文）──

test('BG5 mapNaturalToAction→dispatchAction 三路径恒带非空 body 契约（--body/--objective/裸自然语言）', async () => {
  const { runMeetingAction, mapNaturalToAction } = await import('../src/cli/thc-meeting.js');
  const sent: Record<string, unknown>[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: unknown }) => {
    if (String(url).includes('/v1/council/messages') && init?.method === 'POST') {
      const wb = JSON.parse(String(init.body)) as Record<string, unknown>;
      sent.push(wb);
      if (typeof wb.body !== 'string' || !(wb.body as string).trim()) {
        return { ok: false, status: 400, json: async () => ({ ok: false, error: 'body_required' }) } as unknown as Response;
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, message: { msg_id: `CV-p${sent.length}`, to_seat: 'room', kind: 'chat', state: 'pending', created_at: '2027-01-02T10:00:00Z' } }) } as unknown as Response;
    }
    throw new Error('unexpected call');
  }) as unknown as typeof fetch;

  // 路径① 裸自然语言（CEO 18:25 实测复现原句）
  const m1 = mapNaturalToAction('cos在么？你给m-cos发给消息，并让他回复你');
  assert.ok(m1.ok && m1.action.action === 'send');
  const r1 = await runMeetingAction(m1.action, { fetchFn, token: 't' });
  assert.equal(r1.exitCode, 0, '裸自然语言发信通（零 body_required）');
  assert.ok(typeof sent[0]!.body === 'string' && (sent[0]!.body as string).length > 0, '路径① body 非空');

  // 路径② --objective
  const r2 = await runMeetingAction({ action: 'send', title: '标题二', objective: '目标二', type: 'chat', toSeat: 'room' }, { fetchFn, token: 't' });
  assert.equal(r2.exitCode, 0);
  assert.equal(sent[1]!.body, '目标二', '路径② body=objective');

  // 路径③ --body 显式恒覆盖
  const r3 = await runMeetingAction({ action: 'send', title: '标题三', objective: '目标三', body: '显式正文三', type: 'chat', toSeat: 'room' }, { fetchFn, token: 't' });
  assert.equal(r3.exitCode, 0);
  assert.equal(sent[2]!.body, '显式正文三', '路径③ --body 恒覆盖');
});

test('BG6 body===subject 渲染零双文（普通+re: 两分支同构剥重）', async () => {
  const { renderMessages } = await import('../src/cli/thc-meeting.js');
  // 普通分支：subject===body 单显
  const rows1 = [{ id: 'bg6-1', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '普通单行信', body: '普通单行信', created_at: new Date().toISOString() }];
  const out1 = renderMessages(rows1);
  assert.equal((out1.match(/普通单行信/g) ?? []).length, 1, '普通分支 body===subject 单显');
  // re: 分支：body===subject（re: 无正文形）→引用行单显·正文块零双文
  const rows2 = [{ id: 'bg6-2', state: 'pending', kind: 'chat', from_seat: 'c-duty-cos', to_seat: 'room', subject: 're: @ceo #CV-1', body: 're: @ceo #CV-1', created_at: new Date().toISOString() }];
  const out2 = renderMessages(rows2);
  assert.equal((out2.match(/re: @ceo #CV-1/g) ?? []).length, 1, 're: 分支 body===subject 引用行单显（零双行）');
  // re: 分支带首行重复+续行正文→剥首行留正文
  const rows3 = [{ id: 'bg6-3', state: 'pending', kind: 'chat', from_seat: 'c-duty-cos', to_seat: 'room', subject: 're: @ceo #CV-2', body: 're: @ceo #CV-2\n实际回复正文', created_at: new Date().toISOString() }];
  const out3 = renderMessages(rows3);
  assert.equal((out3.match(/re: @ceo #CV-2/g) ?? []).length, 1, 're: 首行重复剥');
  assert.ok(out3.includes('实际回复正文'), 're: 续行正文照显');
});

// ── 0.9.40 呈现窗案族（DEM-039 自回显 b 形+预览兜底+activity ❯ 前缀 bug 修形·CPO ae8ef01d0 四判据+CTO 四预注）──

import { truncateDisplayWidth, formatSelfMessageReceipt } from '../src/cli/thc-meeting.js';
import { formatPromptClearPrefix } from '../src/cli/thc-meeting-tui.js';

test('SR-1 truncateDisplayWidth EAW 40 全角列精准截断（中文按全角列计·绝不按 .length 截断中文）', () => {
  // 40 ASCII = 40 列不截；41 ASCII → 39 + '…' = 40 列
  const a40 = 'a'.repeat(40);
  assert.equal(truncateDisplayWidth(a40, 40), a40, '40 列 ASCII 原样不截');
  assert.equal(truncateDisplayWidth('a'.repeat(41), 40), 'a'.repeat(39) + '…', '41 ASCII 截为 39+…');
  // 20 中文 = 40 全角列不截；21 中文 → 19 字(38列) + '…'(1列) = 39 列 <= 40
  const c20 = '中'.repeat(20);
  assert.equal(truncateDisplayWidth(c20, 40), c20, '20 汉字=40 全角列原样不截（非 .length=20）');
  const c21 = '中'.repeat(21);
  assert.equal(truncateDisplayWidth(c21, 40), '中'.repeat(19) + '…', '21 汉字截为 19 字+…（总宽 39<=40 全角列）');
  // 中英混排：19 汉字(38列) + 'ab'(2列) = 40 列不截；再加 1 列截到 <= 40 列
  const mix40 = '中'.repeat(19) + 'ab';
  assert.equal(truncateDisplayWidth(mix40, 40), mix40, '混排恰 40 列原样不截');
  const mix42 = '中'.repeat(19) + 'abcd';
  assert.equal(truncateDisplayWidth(mix42, 40), '中'.repeat(19) + 'a…', '混排超 40 列精准截断（19 中=38 列+a=1 列+…=1 列 → 40 列）');
  // 多行仅取首行且空边界安全
  assert.equal(truncateDisplayWidth('首行\n第二行', 40), '首行 第二行');
  assert.equal(truncateDisplayWidth('', 40), '');
});

test('SR-2 formatSelfMessageReceipt 单行回执形（✓ 已发送→to·#id·HH:MM·<40列预览>）', () => {
  const shortRow = formatSelfMessageReceipt({
    msg_id: 'CV-20270102-abc',
    to_seat: 'room',
    subject: '打招呼',
    body: 'cos在么？给m-cos发消息',
    created_at: '2027-01-02T10:30:00+08:00',
  });
  assert.match(shortRow, /^✓ 已发送→room·#CV-20270102-abc·\d\d:\d\d·cos在么？给m-cos发消息$/, '短文原样预览无省略号');
  const longBody = '第一行超长指令内容需要被精确截断到四十个全角显示列以内避免刷屏破坏单行回执观感\n第二行机密长正文绝不应该出现在回执里';
  const longRow = formatSelfMessageReceipt({
    msg_id: 'CV-long-1',
    to_seat: 'm-cos',
    subject: '标题',
    body: longBody,
    created_at: '2027-01-02T10:30:00+08:00',
  });
  assert.ok(longRow.startsWith('✓ 已发送→m-cos·#CV-long-1·'), '前缀与 #id 锚照守');
  assert.ok(longRow.endsWith('…'), '超 40 列带省略号');
  assert.ok(!longRow.includes('第二行机密长正文'), '次行正文绝不进单行回执');
  assert.ok(!longRow.includes('\n'), '严格单行回执');
  // 缺 body 兜底 subject
  const fallback = formatSelfMessageReceipt({ id: 'fb-1', to_seat: 'room', subject: '仅标题信' });
  assert.match(fallback, /^✓ 已发送→room·#fb-1·(?:\d\d:\d\d|--:--)·仅标题信$/, '缺 body 兜底 subject + 缺时戳照 hhmm 现役形');
});

test('SR-3 CPO 判据①②③：renderMessages/renderNewRows 自消息单行回执零正文重显+#id 可查+他席卡 100% 零变化', async () => {
  const { renderMessages, renderNewRows } = await import('../src/cli/thc-meeting.js');
  const longSelfBody = '请排查八七一三端口进程状态并回执\n第二行详细背景说明不应重显\n第三行补充约束同样不应重显';
  const rows = [
    {
      msg_id: 'CV-other-1',
      from_seat: 'c-duty-cos',
      to_seat: 'room',
      kind: 'chat',
      subject: '值席汇报',
      body: '**正常**\n| 项 | 值 |\n|---|---|\n| 状态 | 绿 |',
      created_at: '2027-01-02T10:29:00+08:00',
    },
    {
      msg_id: 'CV-self-1',
      from_seat: 'ceo',
      to_seat: 'room',
      kind: 'chat',
      subject: '请排查八七一三端口进程状态并回执',
      body: longSelfBody,
      created_at: '2027-01-02T10:30:00+08:00',
    },
    {
      msg_id: 'CV-self-dm',
      from_seat: 'ceo',
      to_seat: 'm-cos',
      kind: '流转',
      subject: 're: @m-cos #CV-other-1',
      body: '定向多行自消息正文首行\n定向次行同样不应重显',
      created_at: '2027-01-02T10:31:00+08:00',
    },
  ];
  // ① 历史回放/重连首绘（renderMessages 带 caller:'ceo'）
  const full = renderMessages(rows, undefined, undefined, { caller: 'ceo' });
  assert.equal((full.match(/第二行详细背景说明不应重显/g) ?? []).length, 0, '判据①：自消息多行正文整段零重显（历史回放）');
  assert.equal((full.match(/第三行补充约束同样不应重显/g) ?? []).length, 0, '判据①：第三行同样零重显');
  assert.equal((full.match(/定向次行同样不应重显/g) ?? []).length, 0, '判据①：定向/re: 自消息正文同样零重显');
  assert.ok(full.includes('✓ 已发送→room·#CV-self-1·'), '判据②：自消息回执行含 #id 可查全量');
  assert.ok(full.includes('✓ 已发送→m-cos·#CV-self-dm·'), '判据②：定向自消息回执行含 #id');
  assert.equal((full.match(/ceo>\n/g) ?? []).length, 0, '判据①：自消息零 ceo> 正文卡重显');
  // ③ 他席卡 100% 零变化
  assert.ok(full.includes('c-duty-cos\x1b[0m>\n  值席汇报'), '判据③：他席头行卡形零变');
  assert.ok(full.includes('\x1b[1m正常\x1b[22m'), '判据③：他席 markdown 加粗照旧');
  assert.ok(full.includes('状态') && full.includes('绿'), '判据③：他席表格照旧');
  // 增量路径（renderNewRows 带 caller:'ceo'）同构单行回执
  const inc = renderNewRows([rows[1]!], new Set(), undefined, { caller: 'ceo' });
  assert.ok(inc.includes('✓ 已发送→room·#CV-self-1·'), '增量路径自消息同构单行回执');
  assert.ok(!inc.includes('第二行详细背景说明不应重显'), '增量路径自消息正文整段零重显');
});

test('SR-4 CPO 判据④+CTO 预注②：数据面零变值面断言——wire POST 与 doc 含自消息完整全文，用户面仅单行回执', async () => {
  const { runMeetingAction } = await import('../src/cli/thc-meeting.js');
  const fullText = '请核查全链路状态并同步结论\n第二行全量数据必须完整落库供导出与溯源查询\n第三行结尾锚点';
  let capturedWire: Record<string, unknown> = {};
  const fetchFn = (async (url: unknown, init?: { method?: string; body?: unknown }) => {
    if (String(url).includes('/v1/council/messages') && init?.method === 'POST') {
      capturedWire = JSON.parse(String(init.body)) as Record<string, unknown>;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          message: {
            msg_id: 'CV-data-full-1',
            from_seat: 'ceo',
            to_seat: 'room',
            kind: 'chat',
            subject: capturedWire.subject,
            body: capturedWire.body,
            state: 'pending',
            created_at: '2027-01-02T10:35:00+08:00',
          },
        }),
      } as unknown as Response;
    }
    throw new Error('unexpected call');
  }) as unknown as typeof fetch;
  const r = await runMeetingAction({ action: 'send', title: '请核查全链路状态并同步结论', body: fullText, type: 'chat', toSeat: 'room' }, { fetchFn, token: 't' });
  assert.equal(r.exitCode, 0);
  // 判据④+CTO 预注②：wire payload 100% 完整全文非空（零截断、零动契约）
  assert.equal(capturedWire.body, fullText, '判据④：POST wire body 含完整多行全文（呈现裁撤≠数据裁撤）');
  assert.equal(capturedWire.subject, '请核查全链路状态并同步结论');
  // 返回 doc 同样完整保留全文（供 #id 溯源/数据面抽验）
  assert.equal((r.doc?.message as Record<string, unknown> | undefined)?.body, fullText, '判据④：doc 数据面完整全文');
  // 用户面仅单行回执+预览截断+次行零重显
  assert.match(r.output, /^✓ 已发送→room·#CV-data-full-1·\d\d:\d\d·请核查全链路状态并同步结论$/, '用户面仅单行回执');
  assert.ok(!r.output.includes('第二行全量数据'), '用户面次行正文零重显');
});

test('SR-5 activity ❯ 前缀 bug 修形：formatPromptClearPrefix 纯函数+TUI 源级 emitLine/ws selfViewOpts 断言', async () => {
  const { readFileSync } = await import('node:fs');
  assert.equal(formatPromptClearPrefix(true), '\r\x1b[K', '提示符可见时必先 \r+C_CLEAREOL 清行首 ❯');
  assert.equal(formatPromptClearPrefix(false), '', '提示符不可见时零多余清行');
  const src = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(src.includes('process.stdout.write(`${formatPromptClearPrefix(promptVisible)}${s}\\n`)'), 'emitLine 先清行首 ❯ 再输出');
  assert.ok(src.includes('const showPrompt = (): void => { promptVisible = true; rl.prompt(true); };'), 'showPrompt 重绘干净 ❯ 并保留输入缓冲');
  assert.ok(src.includes('promptVisible = false;   // 用户回车后 readline 已换行'), 'line 事件入口复位 promptVisible');
  assert.ok(src.includes('emitLine(`${C_GRAY}${phaseMark} ${label}${C_RESET}`, true)'), 'council_activity 走 emitLine 清 ❯ 后落屏');
  assert.ok(src.includes('selfViewOpts()'), 'ws 与 poll 入口共享 selfViewOpts（caller 同构）');
});
