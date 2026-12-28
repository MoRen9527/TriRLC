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
import { fetchJournalTail, runMeetingAction, mapNaturalToAction, type MeetingCliDeps, type MeetingCliResult } from './thc-meeting.js';

type MessageRow = Record<string, unknown>;

export interface PollResult {
  exitCode: number;
  output: string;
  rows?: MessageRow[];
}

/** 消息流渲染（纯函数·单流三面之①·[新]=seen diff 标注·到达≠已读）。 */
export function renderMessages(rows: MessageRow[], seen?: Set<string>): string {
  if (!rows.length) return '（消息流空·0 条）';
  return rows
    .map((r) => {
      const id = String(r.id ?? '?');
      const fresh = seen && !seen.has(id) ? ' [新]' : '';
      return `${String(r.state ?? 'pending')} ${String(r.kind ?? '')} ${id}·${String(r.from_seat ?? '?')}→${String(r.to_seat ?? '?')}·${String(r.subject ?? '')}${fresh}`;
    })
    .join('\n');
}

/** 成员状态视图（纯函数·§1412 两视图之二·从消息流 from/to 席位集同流推导——非第二事实源·权威名册候成员端点窗）。 */
export function renderMembers(rows: MessageRow[]): string {
  const seats = new Set<string>();
  for (const r of rows) {
    if (r.from_seat) seats.add(String(r.from_seat));
    if (r.to_seat) seats.add(String(r.to_seat));
  }
  if (!seats.size) return '（成员面空·消息流零推导）';
  return `在场席位（消息流推导·${seats.size}）：${[...seats].sort().join(' · ')}`;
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

/** TUI 主循环（交互壳·journal 尾段先吐→消息流轮询→readline 输入面；/quit/EOF 退出）。 */
export async function startMeetingTui(deps: MeetingCliDeps = {}): Promise<MeetingCliResult> {
  const pollMs = resolvePollMs();
  const out = (s: string): void => { process.stdout.write(`${s}\n`); };

  // ①历史面：journal 尾段先吐（入会即恢复缺省内建）
  const tail = await fetchJournalTail(deps);
  out(tail.text);

  // ②消息流面：首绘+轮询（seen diff 新到标注）
  const seen = new Set<string>();
  let firstDraw = true;
  const draw = async (): Promise<void> => {
    const r = await pollMessages(deps);
    if (r.exitCode === 0 && r.rows) {
      if (firstDraw || r.rows.some((row) => row.id && !seen.has(String(row.id)))) {
        out(`── 消息流（poll ${pollMs}ms·/list 刷新·/quit 退出）──\n${renderMessages(r.rows, seen)}\n${renderMembers(r.rows)}`);
      }
      for (const row of r.rows) if (row.id) seen.add(String(row.id));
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
    const m = mapNaturalToAction(t);   // 双模一体：自然语发信+快捷动作映射（同一 journal 无第二事实源）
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
