// ── thc 最高会议 meeting 视图层轻件（§1408 ①·§1412 勘误调形：复用现役交互面扩形·非新写壳）──
// 零依赖 node:readline 现役交互原语+视图渲染轻件两视图（消息流视图 renderMessages/成员状态视图
// renderMembers——同流推导零第二事实源）·ink 依赖形候随升级。
// 三面：①消息流=轮询 GET /v1/council/messages（全量 diff 新到 [新] 标注）②历史=journal 尾段
// 先吐（入会即恢复缺省内建·§1405 令②复用 fetchJournalTail）③输入=readline prompt（双模一体=
// 会话自然语发信+快捷动作 /list·/quit 同一 journal 流·无第二事实源）。
// 语义约束照守（§1408 两审增）：防 UI 复杂化红线=六面板六视图禁入一期（两视图+输入面即止）；到
// 达≠已读（已读回执候窗不造）；命令管治理聊天管内容 TUI 管在场。
// 通道 MVP=轮询过渡（REST 现役零服务端改造即用·间隔 env THC_MEETING_POLL_MS 缺省 5s 起步·
// 显式配置恒覆盖·非法落缺省=兜底三律）——ws 端点二期（服务端 TCOS ws 改造窗·独立窗候排）。
// 测试面：renderMessages/renderMembers/pollMessages/resolvePollMs 纯函数白盒；readline 循环壳=
// 薄壳手测档（CEO 手测=验收主线照 T1 先例·UI 交付渲染验证门=非作者手测）。
import { createInterface } from 'node:readline';
import { fetchJournalTail, runMeetingAction, mapNaturalToAction, renderMessages, DEFAULT_ALIAS_MAP, DEFAULT_KNOWN_SEATS, type MeetingCliDeps, type MeetingCliResult, type MessageRow } from './thc-meeting.js';

// 视图基元自 thc-meeting 移居（§1426 防环）——re-export 保 tui 面消费路径兼容
export { renderMessages };
export type { MessageRow };

export interface PollResult {
  exitCode: number;
  output: string;
  rows?: MessageRow[];
}

/** 成员状态视图·在册单维（§1475 件 b 重做·council-members.json 名录真源零第二事实源——c-duty=灰色候命形 §1449 dim·ceo 正色；两维在册/在线候 CPO 定稿随 patch 微调）。 */
export function renderRoster(members: MessageRow[]): string {
  if (!members.length) return '（在册名录空·council-members.json 面候补录）';
  const items = members.map((m) => {
    const base = `${String(m.seat)}${m.role ? `(${String(m.role)})` : ''}`;
    return m.status === 'standby' ? `\x1b[2m${base}·候命\x1b[0m` : base;
  });
  return `在册 ${members.length} 席：${items.join(' · ')}`;
}

/** 成员状态视图·推导降级形（members 端点拉败时兜底·消息流 from/to 同流推导——§1412 形）。 */
export function renderMembers(rows: MessageRow[]): string {
  const seats = new Set<string>();
  for (const r of rows) {
    if (r.from_seat) seats.add(String(r.from_seat));
    if (r.to_seat) seats.add(String(r.to_seat));
  }
  if (!seats.size) return '（成员面空·消息流零推导）';
  return `在场席位（消息流推导降级·${seats.size}）：${[...seats].sort().join(' · ')}`;
}

/** 轮询一次（GET /v1/council/messages·REST 现役直用）。 */
export async function pollMessages(deps: MeetingCliDeps): Promise<PollResult> {
  const doFetch = deps.fetchFn ?? fetch;
  const base = (deps.baseUrl ?? process.env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708').replace(/\/$/, '');
  const token = deps.token ?? process.env.THC_TOS_TOKEN ?? '';
  try {
    const resp = await doFetch(`${base}/v1/council/messages`, {
      method: 'GET',
      headers: { 'content-type': 'application/json', 'x-tos-caller': deps.fromSeat ?? 'ceo', 'x-tos-caller-token': token },
    });
    const doc = (await resp.json()) as { ok?: boolean; messages?: MessageRow[] };
    const rows = Array.isArray(doc.messages) ? doc.messages : [];
    return { exitCode: resp.ok ? 0 : 2, output: JSON.stringify(doc, null, 2), rows };
  } catch (e) {
    return {
      exitCode: 3,
      output: `TCOS unreachable (${e instanceof Error ? e.name : 'Error'})——轮询降级态·继续（ws 二期候窗）`,
    };
  }
}

/** 轮询间隔解析（env THC_MEETING_POLL_MS·缺省 5000·显式恒覆盖·非法落缺省·下限 1s 防打爆）。 */
export function resolvePollMs(env: string | undefined = process.env.THC_MEETING_POLL_MS): number {
  if (!env) return 5000;
  const n = Number(env);
  return Number.isFinite(n) && n >= 1000 ? n : 5000;
}

/** members 端点拉取（§1458 件 b·GET /v1/council/members 名录驱动——在册单维真源）。 */
export async function pollMembers(deps: MeetingCliDeps): Promise<PollResult> {
  const doFetch = deps.fetchFn ?? fetch;
  const base = (deps.baseUrl ?? process.env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708').replace(/\/$/, '');
  const token = deps.token ?? process.env.THC_TOS_TOKEN ?? '';
  try {
    const resp = await doFetch(`${base}/v1/council/members`, {
      method: 'GET',
      headers: { 'content-type': 'application/json', 'x-tos-caller': deps.fromSeat ?? 'ceo', 'x-tos-caller-token': token },
    });
    const doc = (await resp.json()) as { ok?: boolean; members?: MessageRow[] };
    const rows = Array.isArray(doc.members) ? doc.members : [];
    return { exitCode: resp.ok ? 0 : 2, output: JSON.stringify(doc, null, 2), rows };
  } catch (e) {
    return {
      exitCode: 3,
      output: `members 拉取失败 (${e instanceof Error ? e.name : 'Error'})——成员视图降级推导形`,
    };
  }
}

/** TUI 主循环（交互壳·journal 尾段先吐→消息流轮询→readline 输入面；/quit/EOF 退出）。 */
export async function startMeetingTui(deps: MeetingCliDeps = {}): Promise<MeetingCliResult> {
  const pollMs = resolvePollMs();
  const out = (s: string): void => { process.stdout.write(`${s}\n`); };

  // ①历史面：journal 尾段先吐（入会即恢复缺省内建）
  const tail = await fetchJournalTail(deps);
  out(tail.text);

  // ②消息流面：首绘+轮询（seen diff 新到标注）·成员视图=在册名录优先（§1458 b 件·推导形降降级态）
  // §1489 件②：alias/knownSeats 运行时缓存（members 端点真源覆盖缺省表·零硬编码——输入三态解析消费）
  let aliasMap = new Map(DEFAULT_ALIAS_MAP);
  let knownSeats = new Set(DEFAULT_KNOWN_SEATS);
  const seen = new Set<string>();
  let firstDraw = true;
  const draw = async (): Promise<void> => {
    const [r, rm] = await Promise.all([
      pollMessages(deps),
      pollMembers(deps),
    ]);
    if (rm.exitCode === 0 && rm.rows) {
      aliasMap = new Map((rm.rows ?? []).flatMap((m) => (Array.isArray(m.alias) ? (m.alias as string[]).map((a) => [a, String(m.seat)] as const) : [])));
      knownSeats = new Set((rm.rows ?? []).map((m) => String(m.seat)));
    }
    if (r.exitCode === 0 && r.rows) {
      // §1426 键修：服务端行主键=msg_id（id=过渡兜底）——防自造键假读数
      const keyOf = (row: MessageRow): string => String(row.msg_id ?? row.id ?? '');
      if (firstDraw || r.rows.some((row) => keyOf(row) && !seen.has(keyOf(row)))) {
        const memberView = rm.exitCode === 0 && rm.rows
          ? renderRoster(rm.rows)
          : `${renderMembers(r.rows)}（members 端点降级·${rm.output.slice(0, 60)}）`;
        out(`── 消息流（poll ${pollMs}ms·/list 刷新·/quit 退出）──\n${renderMessages(r.rows, seen)}\n${memberView}`);
      }
      for (const row of r.rows) { const k = keyOf(row); if (k) seen.add(k); }
      firstDraw = false;
    } else {
      out(`── 消息流轮询失败（exit ${r.exitCode}）·${r.output.slice(0, 120)}`);
    }
  };

  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: 'meeting> ' });
  const timer = setInterval(() => { void draw(); }, pollMs);
  timer.unref();

  rl.on('line', (line) => {
    const t = line.trim();
    if (t === '/quit' || t === '/q') { rl.close(); return; }
    if (t === '/list') { void draw().then(() => rl.prompt()); return; }
    if (!t) { rl.prompt(); return; }
    const m = mapNaturalToAction(t, aliasMap, knownSeats);   // §1489 三态（@alias 单发/裸词 room 广播/未知名教名册·运行时缓存零硬编码）
    if (!m.ok) out(`〔拒〕${m.reason}`);
    else {
      void runMeetingAction(m.action, deps).then((r) => out(r.output));
    }
    rl.prompt();
  });
  rl.on('close', () => {
    clearInterval(timer);
    out('── 会议退出（journal 留痕·离线补投=重连读史即补投·§1408 ws 两态二期）──');
  });

  await draw();
  rl.prompt();
  // 循环壳交还 readline/事件环——EOF（Ctrl-D）或 /quit 触发 close 后本 Promise 随进程面收敛
  return new Promise<MeetingCliResult>((resolve) => {
    process.stdin.once('end', () => resolve({ exitCode: 0, output: 'meeting TUI 退出' }));
    rl.on('close', () => resolve({ exitCode: 0, output: 'meeting TUI 退出' }));
  });
}
