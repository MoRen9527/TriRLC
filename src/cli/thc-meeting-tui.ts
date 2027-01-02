// ── thc 最高会议 meeting 视图层轻件（§1408 ①·§1412 勘误调形：复用现役交互面扩形·非新写壳）──
// §1501 呈现层重做（CEO 19:38 令·类 claude code 风格聊天 TUI·IA 对表卷 c73d7f44d 四栏对号）：
// 五元素=①消息流主体线性文本流（发言行+系统行混排·零卡片零盒子零分栏）②成员状态单行状态条
// （`成员: ceo● c-duty-cos● c-duty-coo○候命`·●在会/○候命灰标·名录驱动）③输入面底部单行 `❯`
// 提示（CC 同构）④治理动作斜杠命令（/add /kick /leave 一期词面占位·TriMEM 面 T2 候排）
// ⑤@定向行内（§1489 照守）——老信分层不混排（renderMessages 24h 界·令①）。
// 零依赖 node:readline 现役交互原语+视图渲染轻件（ink 依赖形候随升级）；ANSI token 一律 import
// 自 thc-meeting.js C_*（theme 单源零第二色源·门判据①——本文件零 ANSI 字面）。
// 三面（§1512 合一区形）：①消息流=轮询 GET /v1/council/messages（入会首绘一次全量=入会恢复
// 历史面已含·后续 append-only 增量）②输入=readline prompt（双模一体=
// 会话自然语发信+快捷动作 /list·/quit 同一 journal 流·无第二事实源）。
// 语义约束照守（§1408 两审增）：防 UI 复杂化红线=六面板六视图禁入一期（两视图+输入面即止）；到
// 达≠已读（已读回执候窗不造）；命令管治理聊天管内容 TUI 管在场。
// 通道 MVP=轮询过渡（REST 现役零服务端改造即用·间隔 env THC_MEETING_POLL_MS 缺省 5s 起步·
// 显式配置恒覆盖·非法落缺省=兜底三律）——ws 端点二期（服务端 TCOS ws 改造窗·独立窗候排）。
// 测试面：renderMessages/renderRoster/renderMembers/pollMessages/resolvePollMs/handleSlashCommand/
// memberChangeLines 纯函数白盒；readline 循环壳=薄壳手测档（CEO 手测=验收主线照 T1 先例·
// UI 交付渲染验证门=非作者手测）。
import { createInterface } from 'node:readline';
import net from 'node:net';
import { runMeetingAction, mapNaturalToAction, renderMessages, renderNewRows, isSmokeTitle, isTestKind, renderChunkLive, renderChunkFinal, partitionFinalRows, capRefMap, createMeetingWebSocket, C_DIM, C_GRAY, C_CLEAREOL, C_RESET, DEFAULT_ALIAS_MAP, DEFAULT_KNOWN_SEATS, type MeetingCliDeps, type MeetingCliResult, type MessageRow } from './thc-meeting.js';
import { createSeatTurnTracker, resolveTurnWatchdogConfig } from './thc-turn-state.js';

/** 输入面 prompt（§1501 ③·CC 同构单行 `❯ `——替现役 meeting> 形）。 */
export const MEETING_PROMPT = '❯ ';

/** 0.9.40 activity `❯` 前缀 bug 修形纯函数（CEO §1756 实窗实锚：`❯ ● c-duty-cos bash`）：
 *  readline 提示符可见时，任何异步写屏（activity/message/wsStateLine/poll 增量/异步回执）前
 *  必须先 `\r${C_CLEAREOL}` 清掉当前行残留 `❯ `，再打印内容并在下一行重绘干净 `❯ `。 */
export function formatPromptClearPrefix(promptVisible: boolean): string {
  return promptVisible ? `\r${C_CLEAREOL}` : '';
}

/** §1771 件① 急修（自回显同文暗色双行 bug）：跨入口（即时回执 vs ws/poll）去重原子认领。
 *  实锚根因：TCOS server.ts:811 在返回 HTTP POST 响应前先同步 broadcastCouncil，低延迟 wss 推送
 *  常先于 runMeetingAction(...).then() 到达 TUI——ws 先渲染单行暗色回执并 seen.add(id)，数毫秒后
 *  .then() 未查 seen.has(mid) 无条件再 emitLine 渲染第二遍（poll 先到同理）。
 *  本函数在 .then() 输出回执前原子认领：mid 已在 seen → 返回 false 跳过重复渲染；否则登记 seen
 *  并返回 true 允许渲染。无 mid 动作（失败回执 / ruling / state）恒放行。 */
export function claimSendReceipt(seen: Set<string>, msgId: unknown): boolean {
  const id = msgId ? String(msgId) : '';
  if (!id) return true;
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
}

// 视图基元自 thc-meeting 移居（§1426 防环）——re-export 保 tui 面消费路径兼容
export { renderMessages };
export type { MessageRow };

export interface PollResult {
  exitCode: number;
  output: string;
  rows?: MessageRow[];
}

/** 成员状态视图·单行状态条（§1501 ②·IA 对表卷四栏对号——名录驱动零消息流推导 §1475 线）。
 *  §1537 件二已读 A 形扩位（CPO 定形卷 7575dca13）：状态标三值——
 *  ①灰态（名录 standby）`${seat}○候命` dim（§1446 照守·未实体化不标）；
 *  ②已读态 last_received≥latestRoomId→`${seat}●已读至#${last_received}`（技术到达即标·轮级游标）；
 *  ③候命态 last_received 缺或落后 latest→`${seat}○候命`（新广播未达·如实不虚标）。
 *  轮转语义=渲染侧判（新广播翻候命·收到再翻已读——零 server 写·msg_id 字典序=时间序照
 *  server 生成形）。已读≠已办（标记只证送达·零考核挂钩）·禁逐信 B 案（§1537 落点裁决）。 */
export function renderRoster(members: MessageRow[], latestRoomId?: string): string {
  if (!members.length) return '成员: （名录空·council-members.json 面候补录）';
  const items = members.map((m) => {
    const seat = String(m.seat);
    if (m.status === 'standby') return `${C_DIM}${seat}○候命${C_RESET}`;   // §1446 灰态照守
    const last = m.last_received ? String(m.last_received) : '';
    if (last && (!latestRoomId || last >= latestRoomId)) return `${seat}●已读至#${last}`;
    return `${seat}○候命`;   // 未达如实（新广播未收/游标缺·零虚标）
  });
  return `成员: ${items.join(' ')}`;
}

/** 成员状态视图·推导降级形（members 端点拉败时兜底·消息流 from/to 同流推导——§1412 形；
 *  to=room 摘除（room=广播目标非席位身份·§1489 from=room 同训）。 */
export function renderMembers(rows: MessageRow[]): string {
  const seats = new Set<string>();
  for (const r of rows) {
    if (r.from_seat) seats.add(String(r.from_seat));
    const to = r.to_seat ? String(r.to_seat) : '';
    if (to && to !== 'room') seats.add(to);
  }
  if (!seats.size) return '成员: （成员面空·消息流零推导）';
  return `成员（消息流推导降级）: ${[...seats].sort().map((s) => `${s}●`).join(' ')}`;
}

/** 斜杠治理命令·一期词面占位（§1501 ④·IA 对表卷治理动作=/add /kick /leave 斜杠命令——
 *  治理权 §1401 召集人面·TriMEM 面 T2 候排——一期识别+教学回零误报未知命令·不进广播流）。 */
export function handleSlashCommand(t: string): string | undefined {
  const m = t.match(/^\/(add|kick|leave)\b/);
  if (!m) return undefined;
  return `〔候排〕/${m[1]} 治理动作一期词面占位·TriMEM 面 T2 候排（名录真源=GET /v1/council/members）`;
}

/** 群聊语义视图滤面（§1504 件一·§1506 第四件扩形=双维复合准入）：messages 默认视图=群聊语义——
 *  `to∈{room, caller} ∧ from∈名录` 两维复合（房间准入·名录真源=council-members.json 运行时
 *  缓存零硬编码·缺省=DEFAULT_KNOWN_SEATS 兜底三律）——非成员席信结构性零入（m-cos 自测信形
 *  白盒实锚案）。私信面（to=其他席信件视图）候窗零过度设计（CTO 令如实注）。 */
export function filterGroupView(rows: MessageRow[], caller: string, knownSeats: ReadonlySet<string> = DEFAULT_KNOWN_SEATS): MessageRow[] {
  return rows.filter((r) => {
    const to = String(r.to_seat ?? '');
    const from = String(r.from_seat ?? '');
    return (to === 'room' || to === caller) && knownSeats.has(from);
  });
}

/** 成员变更流内系统行（§1501·IA 对表卷 §二正形：`[成员] X 加入`/`[成员] X 退出`——
 *  prev 空=初始化拍零出（首拍不报全量·变更即记录）。 */
export function memberChangeLines(prev: Set<string>, members: MessageRow[]): string[] {
  const next = new Set(members.map((m) => String(m.seat)));
  const lines: string[] = [];
  for (const s of [...next].sort()) if (!prev.has(s)) lines.push(`[成员] ${s} 加入`);
  for (const s of [...prev].sort()) if (!next.has(s)) lines.push(`[成员] ${s} 退出`);
  return lines;
}

/** 轮询一次（GET /v1/council/messages·REST 现役直用）。 */
export async function pollMessages(deps: MeetingCliDeps): Promise<PollResult> {
  const doFetch = deps.fetchFn ?? fetch;
  const base = (deps.baseUrl ?? process.env.THC_TCOS_BASE_URL ?? process.env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708').replace(/\/$/, '');   // §1625 双读窗
  const token = deps.token ?? process.env.THC_TCOS_TOKEN ?? process.env.THC_TOS_TOKEN ?? '';   // §1625 双读窗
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
      output: `TCOS unreachable (${e instanceof Error ? e.name : 'Error'})——轮询降级态·自动续（ws 订阅缺省开 ws://127.0.0.1:8708 主链·THC_TUI_COUNCIL_WS_URL 显式空串=强制 poll·显式 URL 恒覆盖——§1606 件②缺省语义翻转）`,
    };
  }
}

/** §1597 断网恢复 UX 状态机（纯函数白盒形——poll 流转换提示+连败节流四态：
 *  ok→ok=零提示零噪声·ok→fail=首拍打印一次·fail→fail=轻量计数节流〔每 REPORT_EVERY 拍一报〕·
 *  fail→ok=「连接已恢复」转换提示+计数清零。自动重连语义零改（poll 循环已在——本件=UX 转换提示件
 *  非重连机制件·如实呈 CEO 面）。节流步长=UI 常量非兜底值面（12 拍≈1min@5s poll·非 env 配置域）。 */
export const POLL_FAIL_REPORT_EVERY = 12;

export interface PollFlowState {
  announce: 'none' | 'recovered' | 'first-fail' | 'throttled';
  lastPollOk: boolean;
  failCount: number;
}

export function pollFlowState(prevOk: boolean, prevFailCount: number, pollOk: boolean): PollFlowState {
  if (pollOk) {
    if (!prevOk) return { announce: 'recovered', lastPollOk: true, failCount: 0 };   // fail→ok：转换提示+计数清零
    return { announce: 'none', lastPollOk: true, failCount: 0 };                     // ok→ok：零提示零噪声
  }
  const failCount = prevFailCount + 1;
  if (prevOk) return { announce: 'first-fail', lastPollOk: false, failCount };      // ok→fail：首拍打印一次
  if (failCount % POLL_FAIL_REPORT_EVERY === 0) return { announce: 'throttled', lastPollOk: false, failCount };   // fail→fail：轻量计数节流
  return { announce: 'none', lastPollOk: false, failCount };                        // 连败静默拍
}

/** §1606 件②：TUI ws 缺省语义翻转（env 显式恒覆盖三律照守）——零配(undefined)=缺省
 *  ws://127.0.0.1:8708/v1/council/ws?caller=tui 主链（§1650 线①根因修形：0.9.22 缺省翻转面
 *  零路径铸面=GET / 零 pathname→server upgrade startsWith 判零中→destroy→零 accept 行
 *  →code=1006 零握手循环面坐实——路径+caller query 双面补·caller 可辨识面照 BOD 验收锚·
 *  X-Caller header 面=原生 WebSocket headers 参零面如实注——query 形正形）·
 *  握手失败/断线→poll 兜底指数退避照守（降级路径完备零功能损失）·显式空串=强制 poll（关
 *  ws 面·单调）·显式 URL=恒覆盖。呈现层行为零数据语义变化。 */
export function resolveTuiWsUrl(raw: string | undefined): string {
  return raw === undefined ? 'ws://127.0.0.1:8708/v1/council/ws?caller=tui' : raw;
}

/** §1606 件①：连接模式标注（状态行三态可视——CEO 自判态直解）。ws 在役=〔ws〕·
 *  断线重试中=〔ws 断线重试 N·poll 兜底〕（poll 循环并行照役）·poll=〔poll Ns〕（间隔值）。 */
export type TuiWsState = 'off' | 'connected' | 'reconnecting';

export function connectionLabel(state: TuiWsState, pollMs: number, retryCount = 0): string {
  if (state === 'connected') return '〔ws〕';
  if (state === 'reconnecting') return `〔ws 断线重试 ${retryCount}·poll 兜底〕`;
  return `〔poll ${Math.round(pollMs / 1000)}s〕`;
}

/** §1617 件二：腿态分报四文案（CPO 定形照录·白盒直测形）——ECONNREFUSED=本地隧道断开/
 *  其余（ECONNRESET·握手失败·心跳超时）=ws 会话断开·恢复两态对称（down=断行·up=恢复行·
 *  retried=重试次数可视）。 */
export function wsLegStateLine(errCode: string, kind: 'down' | 'up', retried = 0): string {
  const refused = errCode === 'ECONNREFUSED';
  if (kind === 'down') return refused ? '〔连接〕本地隧道断开（重试中·poll 兜底）' : '〔连接〕ws 会话断开（重试中·poll 兜底）';
  return refused ? `〔连接〕本地隧道恢复（重试 ${retried} 次后·poll 兜底并存）` : `〔连接〕ws 已恢复（重试 ${retried} 次后·poll 兜底并存）`;
}

/** §1617 件三（DEM-062）+ activity 跨仓裁③：席位活动简述 label（thinking=真实摘要·旧占位 '思考中' 不重复拼·tool_use=Bash(cmd) 等摘要直显）。 */
export function activityLabel(seat: string, phase: string, summary: string): string {
  const trimmed = summary.trim();
  if (phase === 'thinking') {
    return trimmed && trimmed !== '思考中' ? `${seat} 思考中… ${trimmed}` : `${seat} 思考中…`;
  }
  return `${seat} ${trimmed || '工具调用'}`;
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
  const base = (deps.baseUrl ?? process.env.THC_TCOS_BASE_URL ?? process.env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708').replace(/\/$/, '');   // §1625 双读窗
  const token = deps.token ?? process.env.THC_TCOS_TOKEN ?? process.env.THC_TOS_TOKEN ?? '';   // §1625 双读窗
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

/** TUI 主循环（交互壳·§1512 合一区形：入会首绘一次全量（历史段+活跃段+状态条·seen 全量入集）
 *  →append-only 增量→readline 输入面；/quit/EOF 退出——尾段区废除（journal 尾段独立区
 *  摘除·双区复显+历史信 [新] 误标实锚根除·CLI join 单命令面照役另行消费）。 */
export async function startMeetingTui(deps: MeetingCliDeps = {}): Promise<MeetingCliResult> {
  const pollMs = resolvePollMs();
  const out = (s: string): void => { process.stdout.write(`${s}\n`); };
  // 0.9.40 activity `❯` 前缀 bug 修形：追踪 readline 提示符是否在当前行可见，所有异步写屏出口经 emitLine
  // 先清行首 `❯ ` 再打印内容并在下一行重绘干净 `❯ `（preserveCursor=true 保留未提交输入缓冲）。
  let promptVisible = false;
  const showPrompt = (): void => { promptVisible = true; rl.prompt(true); };
  const emitLine = (s: string, reprompt = false): void => {
    process.stdout.write(`${formatPromptClearPrefix(promptVisible)}${s}\n`);
    promptVisible = false;
    if (reprompt) showPrompt();
  };
  // 0.9.43 §1771 件②（回合终态指示 A 一期·CTO 硬约束②③）：独立状态机模块，看门狗经 emitLine 保 ❯ 缓冲，close 必 dispose
  const turnTracker = createSeatTurnTracker({
    ...resolveTurnWatchdogConfig(),
    onWatchdog: (line) => { emitLine(line, true); },
  });
  // 0.9.40 DEM-039 自回显裁 b 形：缓存最新已读游标供 poll 与 ws 两入口共享 selfViewOpts（caller+readCursors）
  let latestReadCursors: Map<string, string> | undefined;
  const selfViewOpts = () => ({ caller: deps.fromSeat ?? 'ceo', readCursors: latestReadCursors });

  // 合一区消息流面：首绘一次全量（=入会恢复历史面·§1512 尾段区废除）+轮询 append-only 增量
  // （seen diff 新到标注·0.9.10 形照役）·成员视图=在册名录优先（§1458 b 件·推导形降降级态）
  // §1489 件②：alias/knownSeats 运行时缓存（members 端点真源覆盖缺省表·零硬编码——输入三态解析消费）
  // §1501：成员变更 diff（上拍 seat 集 vs 本拍→流内系统行+状态条翻新——IA §二三处同源一拍）
  let aliasMap = new Map(DEFAULT_ALIAS_MAP);
  let knownSeats = new Set(DEFAULT_KNOWN_SEATS);
  const seen = new Set<string>();
  const prevSeats = new Set<string>();
  let memberInit = false;
  let firstDraw = true;
  let lastPollOk = true;   // §1597 ①：断网恢复 UX 态（pollFlowState 纯函数消费面）
  let pollFailCount = 0;
  // §1606 件①：连接模式态（首绘状态行消费·ws 段写入——初值 off=首绘 poll 兜底标注·握手成转 connected）
  let tuiWsState: TuiWsState = 'off';
  let tuiWsRetryCount = 0;
  const draw = async (): Promise<void> => {
    const [r, rm] = await Promise.all([
      pollMessages(deps),
      pollMembers(deps),
    ]);
    if (rm.exitCode === 0 && rm.rows) {
      latestReadCursors = new Map(rm.rows.map((m) => [String(m.seat), m.last_received ? String(m.last_received) : '']));
      aliasMap = new Map((rm.rows ?? []).flatMap((m) => (Array.isArray(m.alias) ? (m.alias as string[]).map((a) => [a, String(m.seat)] as const) : [])));
      knownSeats = new Set((rm.rows ?? []).map((m) => String(m.seat)));
      const changes = memberChangeLines(prevSeats, rm.rows);   // 首拍 prevSeats 空=全量「加入」候选——memberInit 拦零报
      if (memberInit && changes.length) { for (const line of changes) emitLine(`${C_GRAY}${line}${C_RESET}`, true); }   // 0.9.13+0.9.40：清 ❯ 后追加并重绘
      prevSeats.clear();                                       // 每拍无条件更新（次拍起 diff=真增量）
      for (const row of rm.rows) prevSeats.add(String(row.seat));
      memberInit = true;
    }
    if (r.exitCode === 0 && r.rows) {
      // §1597 ①：失败→恢复转换提示（连败 N 拍后成功=「连接已恢复」一行·成功→成功零提示零噪声照守）
      const flow = pollFlowState(lastPollOk, pollFailCount, true);
      lastPollOk = flow.lastPollOk;
      pollFailCount = flow.failCount;
      if (flow.announce === 'recovered') { emitLine(`${C_GRAY}〔消息流〕连接已恢复（中断 ${flow.failCount} 拍后自动续）${C_RESET}`, true); }
      // §1426 键修：服务端行主键=msg_id（id=过渡兜底）——防自造键假读数
      const keyOf = (row: MessageRow): string => String(row.msg_id ?? row.id ?? '');
      // §1504 件一+§1506 第四件：群聊语义视图滤（to∈{room,caller} ∧ from∈名录——caller=本席 fromSeat·名录=运行时缓存零硬编码）
      const viewRows = filterGroupView(r.rows, deps.fromSeat ?? 'ceo', knownSeats);
      // §1508 第五件：事件驱动 append-only——入会首绘一次全量（历史段+活跃段+状态条）·后续拍只追加新到行（renderNewRows 增量·旧行零触·历史段零重绘）
      if (firstDraw) {
        // §1537 件二：latest room 信基线（wire DESC 首个 to=room·滤 smoke/kind 后同源 renderMessages 消费面）
        const latestRoomId = viewRows.find((r) => String(r.to_seat ?? '') === 'room' && !isSmokeTitle(r.subject) && !isTestKind(r.kind));
        const memberView = rm.exitCode === 0 && rm.rows
          ? renderRoster(rm.rows, latestRoomId ? String(latestRoomId.msg_id ?? latestRoomId.id ?? '') : undefined)
          : `${renderMembers(r.rows)}（members 端点降级·${rm.output.slice(0, 60)}）`;
        // 首绘=历史恢复面零 [新]（§1512 seen 全局单集）·§1550 视角 opts+0.9.40 自回显 b 形（caller+readCursors）
        out(`${C_GRAY}〔消息流〕${connectionLabel(tuiWsState, pollMs, tuiWsRetryCount)}·/list 刷新·/quit 退出${C_RESET}\n${renderMessages(viewRows, undefined, undefined, selfViewOpts())}\n${memberView}`);
      } else {
        // 0.9.31 工①+0.9.40：增量拍同过定稿对滤+自回显 b 形（caller 同构）
        const increment = renderNewRows(partitionFinalRows(viewRows, seen, finalByRef, seenFinalByRef), seen, undefined, selfViewOpts());
        if (increment) { emitLine(increment, true); }   // 0.9.13+0.9.40：清 ❯ 后追加重绘
        capRefMap(seenFinalByRef, FINAL_REF_CAP);
      }
      for (const row of viewRows) { const k = keyOf(row); if (k) seen.add(k); }
      firstDraw = false;
    } else {
      // §1597 ②：连败节流——首拍打印一次·后续静默·每 POLL_FAIL_REPORT_EVERY 拍轻量计数一报（CEO 刷屏痛点直治）
      const flow = pollFlowState(lastPollOk, pollFailCount, false);
      lastPollOk = flow.lastPollOk;
      pollFailCount = flow.failCount;
      if (flow.announce === 'first-fail') emitLine(`〔消息流〕轮询失败（exit ${r.exitCode}）·${r.output.slice(0, 120)}`);
      else if (flow.announce === 'throttled') emitLine(`${C_GRAY}〔消息流〕已失败 ${flow.failCount} 拍（恢复后自动续·零逐拍刷屏）${C_RESET}`);
    }
  };

  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: MEETING_PROMPT });
  const timer = setInterval(() => { void draw(); }, pollMs);
  timer.unref();

  rl.on('line', (line) => {
    promptVisible = false;   // 用户回车后 readline 已换行，光标位于新行行首
    const t = line.trim();
    if (t === '/quit' || t === '/q') { rl.close(); return; }
    if (t === '/list') { void draw().then(() => showPrompt()); return; }
    const slash = handleSlashCommand(t);   // §1501 ④：治理斜杠占位拦（不进广播流）
    if (slash) { out(`${C_GRAY}${slash}${C_RESET}`); showPrompt(); return; }
    if (!t) { showPrompt(); return; }
    const m = mapNaturalToAction(t, aliasMap, knownSeats);   // §1489 三态（@alias 单发/裸词 room 广播/未知名教名册·运行时缓存零硬编码）
    if (!m.ok) out(`〔拒〕${m.reason}`);
    else {
      void runMeetingAction(m.action, deps).then((r) => {
        // §1508+§1771 件①急修：先原子认领 msg_id——若 wss/poll 已抢先渲染过该自消息则跳过防同文暗色双行
        const mid = r.exitCode === 0 && m.action.action === 'send' ? (r.doc?.message as MessageRow | undefined)?.msg_id : undefined;
        if (claimSendReceipt(seen, mid)) {
          // §1550 件②+0.9.40 DEM-039 b 形：单行回执（✓ 已发送→…·<40列预览>）暗色输出，先清行首 ❯ 再重绘
          const isReceipt = r.output.startsWith('✓ 已发送') || r.output.startsWith('已发送') || r.output.startsWith('已裁') || r.output.startsWith('流转');
          const alreadyStyled = r.output.startsWith(C_DIM) || r.output.startsWith(C_GRAY);
          emitLine(isReceipt && !alreadyStyled ? `${C_GRAY}${r.output}${C_RESET}` : r.output, true);
        }
      });
    }
    showPrompt();
  });
  rl.on('close', () => {
    promptVisible = false;
    clearInterval(timer);
    turnTracker.dispose();   // CTO 硬约束②：退出必清全部看门狗定时器防泄漏
    out('── 会议退出（journal 留痕·离线补投=重连读史即补投·§1408 ws 两态二期）──');
  });

  await draw();
  showPrompt();
  // §1558 拍③：TUI ws 订阅通道（§1606 件②缺省语义翻转：零配=缺省 ws://127.0.0.1:8708 主链·
  // 显式空串=强制 poll·显式 URL=恒覆盖——握手失败/断线→poll 兜底指数退避照守零破零硬编码同族——
  // ws 推 council_message 事件→增量管道直喂（seen 同集去重·renderNewRows 形照守·append-only 语义保持）
  const tuiWsUrl = resolveTuiWsUrl(process.env.THC_TUI_COUNCIL_WS_URL);
  const chunkLive = new Map<string, string>();   // 0.9.19：chunk 活行态（ref_msg_id→buffer·done 清——单活行最新流照 CC 形态）
  // 0.9.31 工①：chunk 定稿行↔正式信双向去重对（refs 结构化对应零启发式——partitionFinalRows 消费）
  const finalByRef = new Map<string, string>();       // done 已落定稿行待正式信（ref_msg_id→from_seat·正式信到达跳渲染）
  const seenFinalByRef = new Map<string, string>();   // 正式信已显待 done（ref_msg_id→msg_id·done 到达零再落行——poll 窄窗反向双行防）
  const FINAL_REF_CAP = 200;   // 软上限 FIFO（键残留防·capRefMap 消费）
  const activityLive = new Map<string, string>();   // §1617 件三：席位活动简述态（seat→label·chunk 达清——即焚零落史）
  // §1645 0.9.28：ws 腿=原生 WebSocket（node 22 内置——自动 pong/缓冲/协议面全交内置·
  // 自研裸 socket/帧层退役〔encodePongFrame/parseWsFrames 粘包循环净删〕——TUI 自研 pong
  // 路径死根因终局〔server 观测 92s 踢零 pong 实锚〕·重连退避+腿态分报照役）
  if (tuiWsUrl) {
    let wsRetry = 0;
    let lastErrCode = '';    // §1617 件二：腿态分报（error code 记忆→close 分报——原生面 errno 零出候选如实注）
    let prevWasRefused = false;   // 断线腿态记忆（恢复对称行消费·件二四文案）
    tuiWsState = 'reconnecting';   // §1606 件①：连接中归重试族（首绘后态转换行补示真态）
    const wsStateLine = (s: string): void => { emitLine(`${C_GRAY}${s}${C_RESET}`, true); };
    const connectWs = (): void => {
      tuiWsState = 'reconnecting';
      let ws: WebSocket;
      try {
        ws = createMeetingWebSocket(tuiWsUrl, { caPath: process.env.THC_TUI_WSS_CA });   // 工④：wss+CA=undici 显式 dispatcher 校验照开·ws:// 照役零动
      } catch (e) {
        if (e instanceof Error && e.name === 'WssCaLoadError') {
          // 工④：CA 载入败=fail-closed 停腿零重连（配置错显性化——反复重连零意义）
          tuiWsState = 'reconnecting'; tuiWsRetryCount = wsRetry + 1;
          wsStateLine(wsLegStateLine('CA_LOAD_FAILED', 'down'));
          process.stdout.write(`${C_GRAY}· ${e.message}${C_RESET}\n`);
          return;
        }
        lastErrCode = String((e as { code?: string })?.code ?? '');
        tuiWsState = 'reconnecting'; tuiWsRetryCount = wsRetry + 1;
        wsStateLine(wsLegStateLine(lastErrCode, 'down'));
        prevWasRefused = lastErrCode === 'ECONNREFUSED';
        lastErrCode = '';
        const wait = Math.min(2000 * 2 ** wsRetry, 60_000);
        wsRetry++;
        setTimeout(connectWs, wait);
        return;
      }
      ws.onopen = () => {
        wsRetry = 0;
        tuiWsState = 'connected'; tuiWsRetryCount = 0;   // §1606 件①：态转 ws 在役
        // §1617 件一+件二：恢复对称形（「恢复」词面族统一·重试次数可视）
        wsStateLine(prevWasRefused ? wsLegStateLine('ECONNREFUSED', 'up', tuiWsRetryCount) : wsLegStateLine('', 'up', tuiWsRetryCount));
        prevWasRefused = false;
      };
      ws.onmessage = (msgEvent: MessageEvent) => {
        try {
              const ev = JSON.parse(String(msgEvent.data)) as { type?: string; message?: Record<string, unknown>; ref_msg_id?: unknown; delta?: unknown; done?: unknown; seat?: unknown; phase?: unknown; summary?: unknown };
              if (ev.type === 'council_activity') {
                // §1617 件三（DEM-062）：席位活动简述行（daemon 相位级上报→等待期可视）
                // 0.9.38 工⑤三修①②（CEO 实窗设计令）：activity 行落屏留痕（即时 out 一行·零 \r 活行——
                // 与回复分行视觉分层照 CEO 样例「● seat bash 一行→seat> [新] 一行→正文缩进卡」）——
                // 零入 journal 零落 seen 照守（屏面留痕非存储面·零新增存储面令不违）·同 seat 同 label 防重照守
                const seat = String(ev.seat ?? '');
                const phase = String(ev.phase ?? '');
                // CTO 裁③（activity 跨仓窗）：截断放宽 80→180 与 TriCompany server.ts 对齐（零增删 wire 字段）
                const summary = String(ev.summary ?? '').slice(0, 180);
                if (seat && (phase === 'thinking' || phase === 'tool_use')) {
                  const label = activityLabel(seat, phase, summary);
                  if (activityLive.get(seat) !== label) {   // 同 seat 同 label 防重（相位/摘要变才落屏）
                    activityLive.set(seat, label);
                    // 0.9.37：相位分符（● 语义归位——thinking=∴ 照 ThinkingLine·tool_use=● 照 ToolCallLine 工具动作行）
                    const phaseMark = phase === 'tool_use' ? '●' : '∴';
                    // 0.9.40：emitLine 先清当前行残留 ❯ 再打印 activity 行并重绘干净 ❯（根治 `❯ ● ...` 前缀 bug）
                    emitLine(`${C_GRAY}${phaseMark} ${label}${C_RESET}`, true);
                    // 0.9.43 §1771 件②：登记席位活动并重置静默看门狗（判据=静默非总时长）
                    turnTracker.onActivity(seat, summary);
                  }
                }
              } else if (ev.type === 'council_chunk') {
                // 0.9.19：chunk 流式活行（daemon chunk 事件→活行 \r 重绘打字机质感——零入史零落 seen/journal
                // 照 renderChunkLive 形注·正式信照役 council_message 落史行零双行；done=活行清+prompt 恢复；
                // 活行期 prompt 被覆盖=秒级短窗瞬态如实注·零过度工程）
                const rid = String(ev.ref_msg_id ?? '');
                const cSeat = String(ev.seat ?? '');
                if (cSeat) activityLive.delete(cSeat);   // §1617 件三：chunk 达=该席活动简述终（打字机流接管活行）
                if (rid) {
                  if (ev.done === true) {
                    // 0.9.31 工①：定稿行落行（buffer 过 renderMarkdownAnsi——活行 raw 照守·定稿行渲染照 BOD 派工锚；
                    // 空应答零落行照守·正式信已显（seenFinalByRef）零再落行=双向零双行照守）
                    const acc = chunkLive.get(rid) ?? '';
                    chunkLive.delete(rid);
                    process.stdout.write(`\r${C_CLEAREOL}`);
                    promptVisible = false;
                    const hasBody = Boolean(acc.trim() && !seenFinalByRef.has(rid));
                    if (hasBody) {
                      const fSeat = cSeat || 'daemon';
                      emitLine(renderChunkFinal({ msgId: rid, buffer: acc, from: fSeat }), true);
                      finalByRef.set(rid, fSeat);   // 正式信到达 refs 双对跳渲染（零双行）
                      capRefMap(finalByRef, FINAL_REF_CAP);
                    }
                    // 0.9.43 §1771 件②：回合收束行（有正文且已由 council_message 收束则返回 null 零双行；
                    // 无回复空应答/0 activity 静默止链必出 ○ 行——CPO 正交例外条款）
                    const turnEndLine = turnTracker.onChunkDone(cSeat || 'daemon', hasBody);
                    if (turnEndLine) emitLine(turnEndLine, true);
                    else showPrompt();
                  } else {
                    const acc = (chunkLive.get(rid) ?? '') + String(ev.delta ?? '');
                    chunkLive.set(rid, acc);
                    process.stdout.write(`\r${C_CLEAREOL}${renderChunkLive({ msgId: rid, buffer: acc, from: cSeat || 'daemon' })}`);
                    promptVisible = false;
                    if (cSeat) turnTracker.onChunkDelta(cSeat);   // 流式正文吐字刷新静默基准，零误报
                  }
                }
              } else if (ev.type === 'council_message' && ev.message) {
                const id = String(ev.message.msg_id ?? ev.message.id ?? '');
                if (id && !seen.has(id)) {
                  // 0.9.31 工①+0.9.40：定稿对滤+selfViewOpts 透传 caller（ws 推自消息同走单行回执 b 形·他席卡零变）
                  const increment = renderNewRows(partitionFinalRows([ev.message], seen, finalByRef, seenFinalByRef), seen, undefined, selfViewOpts());
                  if (increment) { emitLine(increment, true); }
                  // 0.9.43 §1771 件②：他席正式回复落史后跟回合收束行（activity>=1 出 ✓/⚠，0 activity 快回复免行）
                  const msgFrom = String(ev.message.from_seat ?? '');
                  if (msgFrom && msgFrom !== (deps.fromSeat ?? 'ceo')) {
                    const turnEndLine = turnTracker.onMessage(msgFrom);
                    if (turnEndLine) emitLine(turnEndLine, true);
                  }
                  capRefMap(seenFinalByRef, FINAL_REF_CAP);
                  seen.add(id);
                }
              }
            } catch { /* 非法事件零炸照守 */ }
      };
      ws.onerror = (ev: Event) => {
        // §1617 件二适配：原生面 error 事件——ErrorEvent.error.code 面（undici 形·零在=零 code=会话断族照守·隧道/会话二分降级如实注）
        const err = (ev as unknown as { error?: { code?: string } }).error;
        lastErrCode = String(err?.code ?? '');
      };
      ws.onclose = (ev: CloseEvent) => {
        console.error(`[tcos] TUI ws onclose——code=${ev.code}·reason=${JSON.stringify(ev.reason)}·wasClean=${ev.wasClean}`);   // §1650 三读③：断行触发源直证面（server close 帧 code=1001=server 发起·TCP idle 断=code 1006/零 wasClean——TABLET 位推装随窗读数）
        // §1617 件二：腿态分报四文案照役（wsLegStateLine 纯函数消费）+重连退避照役
        tuiWsState = 'reconnecting'; tuiWsRetryCount = wsRetry + 1;
        prevWasRefused = lastErrCode === 'ECONNREFUSED';
        wsStateLine(wsLegStateLine(lastErrCode, 'down'));
        lastErrCode = '';
        const wait = Math.min(2000 * 2 ** wsRetry, 60_000);
        wsRetry++;
        setTimeout(connectWs, wait);
      };
    };
    connectWs();
  }
  // 循环壳交还 readline/事件环——EOF（Ctrl-D）或 /quit 触发 close 后本 Promise 随进程面收敛
  return new Promise<MeetingCliResult>((resolve) => {
    process.stdin.once('end', () => resolve({ exitCode: 0, output: 'meeting TUI 退出' }));
    rl.on('close', () => resolve({ exitCode: 0, output: 'meeting TUI 退出' }));
  });
}
