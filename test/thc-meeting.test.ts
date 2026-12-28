// T1 会议室接入白盒（§1314②·CEO 大令 09:51·CTO 合流令 2026-12-28·2026-12-28）
// 覆盖: args 解析案族（--meeting 旗/命令族 MVP 映射/互斥 fail-closed/缺参拒）+
// HTTP client mock 案族（五命令族→TCOS council API 面断言+双头鉴权+exitCode 判读）+
// REPL 尽力档映射。
// 参照轨=supreme-council.ts 五端点（TriCompany/src/os/·V1 骨架 CV1 smoke 实锚）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseThcArgs, THC_USAGE } from '../src/cli/thc-args.js';
import { parseMeetingArgs, runMeetingAction, mapNaturalToAction, MEETING_USAGE, type MeetingCliDeps } from '../src/cli/thc-meeting.js';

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
      assert.equal(r.parsed.action.type, '流转');
      assert.equal(r.parsed.action.toSeat, 'm-cos');   // 缺省 to（成员最小集 COS+COO）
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
  const s = parseMeetingArgs(['--title', 'T', '--type', 'tophigh']);
  assert.equal(s.ok, true);
  if (s.ok && s.action.action === 'send') {
    assert.equal(s.action.type, 'tophigh');
  }
  // send 缺省 kind=流转
  const s2 = parseMeetingArgs(['--title', 'T']);
  assert.equal(s2.ok, true);
  if (s2.ok && s2.action.action === 'send') assert.equal(s2.action.type, '流转');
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
  assert.match(r.output, /"state": "pending"/);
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

test('MT-J3 别名表终态（§1409 改铸）：--summit 同义级永久（零降级）·--hightop deprecated 降级', () => {
  const summit = parseThcArgs(['--summit', '--title', 'x']);
  assert.equal(summit.ok, true);
  if (summit.ok && summit.parsed.mode === 'meeting') {
    assert.equal(summit.parsed.joinFlag, true);
    assert.equal(summit.parsed.joinDeprecated, undefined);   // 同义级永久·零降级提示
  }
  const hightop = parseThcArgs(['--hightop']);
  assert.equal(hightop.ok, true);
  if (hightop.ok && hightop.parsed.mode === 'meeting') {
    assert.equal(hightop.parsed.joinFlag, true);
    assert.equal(hightop.parsed.joinDeprecated, true);       // §1409 改铸：deprecated 容错
  }
});

test('MT-J4 --tophigh deprecated 降级：照通+joinFlag+joinDeprecated 提示面', () => {
  const r = parseThcArgs(['--tophigh']);
  assert.equal(r.ok, true);
  if (r.ok && r.parsed.mode === 'meeting') {
    assert.equal(r.parsed.joinFlag, true);
    assert.equal(r.parsed.joinDeprecated, true);
  }
});

test('MT-J5 join 入会=journal 尾段吐出（tail 20 缺省边界·现役端点直挂断言）', async () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ event: `e${i + 1}` }));
  const calls: string[] = [];
  const fetchFn = (async (url: unknown) => {
    calls.push(String(url));
    return { ok: true, status: 200, json: async () => ({ ok: true, log: rows }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runMeetingAction({ action: 'join' }, { fetchFn, token: 't' });
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /journal 尾段/);
  assert.match(r.output, /最近 20 条/);                // tail 20 缺省边界
  assert.match(r.output, /"e25"/);                      // 尾段含最新条
  assert.doesNotMatch(r.output, /"e5"/);                // 旧条被 tail 切除（25−20=5 条前置切）
  assert.match(calls[0]!, /\/v1\/council\/log/);        // 现役端点直挂零后端码
});

test('MT-J6 入会+发信组合：尾段先吐+send 照发（先 log 后 messages 时序断言）', async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: unknown, init?: { method?: string }) => {
    const u = String(url);
    calls.push(`${init?.method ?? 'GET'} ${u.split('?')[0]}`);
    if (u.includes('/v1/council/log')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, log: [{ event: 'recent' }] }) } as unknown as Response;
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, id: 'm-1' }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await runMeetingAction(
    { action: 'send', title: 'x', type: '流转', toSeat: 'm-cos' },
    { fetchFn, token: 't' },
    { journalPrelude: true },   // joinFlag 消费形（cli-thc 透传）
  );
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /journal 尾段/);
  assert.match(r.output, /"m-1"/);
  assert.match(calls[0]!, /^GET .*\/v1\/council\/log$/);          // 先尾段
  assert.match(calls[1]!, /^POST .*\/v1\/council\/messages$/);    // 后发信（继续交互）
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
  assert.equal(tosAlias.ok, true);                    // 域别名+入会别名双照守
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

test('MT-J11 §1409 终定正形卡+别名表终态四枚全谱', () => {
  // 终定正形卡=thc --meeting --supreme（两旗组合·旗值 supreme 改铸终定）
  const card = parseThcArgs(['--meeting', '--supreme']);
  assert.equal(card.ok, true);
  if (card.ok && card.parsed.mode === 'meeting') {
    assert.equal(card.parsed.domain, 'tcos');
    assert.equal(card.parsed.joinFlag, true);
    assert.equal(card.parsed.joinDeprecated, undefined);
  }
  // 终态四枚全谱：supreme/summit 零降级·hightop/tophigh 降级提示（deprecated 容错照通）
  const tiers = [['--supreme', false], ['--summit', false], ['--hightop', true], ['--tophigh', true]] as const;
  for (const [flag, deprecated] of tiers) {
    const r = parseThcArgs([flag]);
    assert.equal(r.ok, true, `${flag} 照通`);
    if (r.ok && r.parsed.mode === 'meeting') {
      assert.equal(r.parsed.action.action, 'join', `${flag} → join`);
      assert.equal(r.parsed.joinDeprecated === true, deprecated, `${flag} 降级面=${deprecated}`);
    }
  }
});
