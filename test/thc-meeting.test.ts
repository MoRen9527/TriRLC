// T1 会议室接入白盒（§1314②·CEO 大令 09:51·CTO 合流令 2026-12-28·2026-12-28）
// 覆盖: args 解析案族（--meeting 旗/命令族 MVP 映射/互斥 fail-closed/缺参拒）+
// HTTP client mock 案族（五命令族→TCOS council API 面断言+双头鉴权+exitCode 判读）+
// REPL 尽力档映射。
// 参照轨=supreme-council.ts 五端点（TriCompany/src/os/·V1 骨架 CV1 smoke 实锚）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseThcArgs } from '../src/cli/thc-args.js';
import { parseMeetingArgs, runMeetingAction, mapNaturalToAction, type MeetingCliDeps } from '../src/cli/thc-meeting.js';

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

test('MT-A2 命令族 MVP 映射四面：send/list/ruling/state 各形+tophigh 标注', () => {
  // send+tophigh（示例名·kind:tophigh 标注·正式名候 CPO）
  const s = parseMeetingArgs(['--title', 'T', '--tophigh']);
  assert.equal(s.ok, true);
  if (s.ok && s.action.action === 'send') {
    assert.equal(s.action.tophigh, true);
    assert.equal(s.action.type, 'tophigh');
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
