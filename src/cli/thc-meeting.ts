// ── thc 会议室接入（T1·§1314② V 线 CLI 会议室接入·CEO 大令 09:51·CTO 合流令 10:04）──
// 「最高会议」CLI 命令族——挂 TCOS council API V1 五端点（127.0.0.1:8708·零后端新码·
// supreme-council.ts 现役五端点直挂·CV1 smoke 实锚）。
// 入口形定谳=THC 命令形（§1405 顶层化第五模式+§1409 词面终定+§1416 过配裁全摘·终定正形卡=
// thc --meeting --supreme·**别名表全摘只认 supreme 正形**——tophigh/hightop/summit 输入=无效词
// 报错非开门）；定形卷 §六① 对表：API 为正身·thc 为入口增强。
// 鉴权：env THC_TOS_TOKEN（x-tos-caller: ceo + x-tos-caller-token 双头·token 配置
// 指引零值面进包——D-46 照守）；base URL：env THC_TOS_BASE_URL 缺省 127.0.0.1:8708。
// HTTP client 注入缝（fetchFn·测试面 mock 形）；单命令族=今日必达锚（CEO 手测=验收
// 主线）；REPL 极简对话形=尽力档候随。

export interface MeetingSendArgs {
  action: 'send';
  title: string;
  objective?: string;
  type: string;              // kind 语义类别（--type 承载·§1405 补令③ --tophigh 词面收编入会族后 kind 标注全走 --type）
  toSeat: string;            // --to（缺省 m-cos·成员最小集 COS+COO）
  body?: string;             // --body（缺省=title+objective 拼形）
  /** 词面收编后 parse 恒不产（refs.tophigh 附带面退役·服务端 refs 原样存零消费零涟漪）——结构保留防消费面涟漪。 */
  tophigh?: boolean;
}

export interface MeetingListArgs {
  action: 'list';
  state?: string;
  toSeat?: string;
}

export interface MeetingRulingArgs {
  action: 'ruling';
  msgId: string;
  decision: string;
  note?: string;
}

export interface MeetingStateArgs {
  action: 'state';
  msgId: string;
  to: string;
  note?: string;
  brief?: string;
}

/** §1405 令②：入会动作=journal 尾段先吐（tail 20 缺省边界）即恢复缺省内建。 */
export interface MeetingJoinArgs {
  action: 'join';
}

export type MeetingAction = MeetingSendArgs | MeetingListArgs | MeetingRulingArgs | MeetingStateArgs | MeetingJoinArgs;

export interface MeetingCommand {
  mode: 'meeting';
  domain: 'tcos' | 'tos';   // 正形=tcos（CEO 10:38 域面词勘正·元认知面）·旧形 tos=过渡期别名照通；顶层形域省略隐含 tcos
  action: MeetingAction;
  /** 入会旗族在（§1405·入会即恢复 journal 尾段前置内建——动作前先吐尾段）。 */
  joinFlag?: boolean;
}

export interface MeetingParseError {
  ok: false;
  reason: string;
}

export interface MeetingParseOk {
  ok: true;
  action: MeetingAction;
  /** 入会旗族在（动作前 journal 尾段前置·join-only 时 action 即 join）。 */
  joinFlag?: boolean;
}

export type MeetingParseResult = MeetingParseOk | MeetingParseError;

// §1416 过配裁改铸·别名表全摘（帮助文本只写 supreme 照 §1409 一致向）：
//   入会词面只认 --supreme 正形——tophigh/hightop/summit 输入=无效词报错（非开门·fail-closed）·
//   报错文本教正形（CPO 建议·裁纳：错误消息即教学防同错复发）。
export const MEETING_JOIN_FLAGS = ['--supreme'] as const;
/** 退役别名词表（§1416 全摘·教学拒语承载面）。 */
export const MEETING_JOIN_ALIAS_RETIRED = ['--tophigh', '--hightop', '--summit'] as const;
export const MEETING_JOIN_TEACHING_HINT = '未知会型 {arg}·正形=thc --meeting --supreme（§1416 别名全摘）';

// §1426 件①并入令（CPO 核形·裁纳）：@席名可指定形 MVP 单 @——@前缀=点名承办（to_seat 指定）
// ·消息仍房间可见（journal 全员读现役零动）·错名报错教名册（输出名册提示正形席位）。
// 名册=静态教学表（轻提示面·权威名册候服务端成员端点窗·服务端 SEAT_RE=权威校验兜底）。
// §1458 件 b 名录驱动随改：CLI 零名录硬编码（MEETING_ROSTER 静态表退役）——权威名录=服务端
// GET /v1/council/members（authorized-seats.json 真源·server 侧零第二事实源）·CLI 只做形状轻校+教学指向。
const SEAT_SHAPE_RE = /^[a-z0-9][a-z0-9._-]{1,60}$/;

/** @席名解析（MVP 单 @·@ 剥前缀+形状轻校·权威名录在服务端）。 */
export function resolveAtSeat(raw: string): { ok: true; seat: string } | { ok: false; reason: string } {
  const seat = raw.startsWith('@') ? raw.slice(1) : raw;
  if (SEAT_SHAPE_RE.test(seat)) return { ok: true, seat };
  return { ok: false, reason: `席位形不合规 ${raw}·名录真源=GET /v1/council/members（authorized-seats.json·server 侧零第二事实源）` };
}

export const MEETING_USAGE = [
  'Usage (meeting·最高会议接入·挂 TCOS council API):',
  '  thc --supreme                入会（journal 尾段最近 20 条先吐=恢复缺省内建·继续交互）',
  '  thc --supreme --title <T> [--objective <O>] [--type <kind>] [--to <seat>] [--body <B>]',
  '      入会+收件（journal 尾段先吐·POST /v1/council/messages·kind 标注走 --type）',
  '  thc --meeting --list [--state <pending|ruling_done|executing|reported|closed>] [--to <seat>]',
  '      列表读数（GET /v1/council/messages·对象面过滤）',
  '  thc --meeting --ruling <msg_id> --decision <D> [--note <N>]',
  '      裁决落卷（POST /v1/council/messages/:id/ruling·候裁→已裁）',
  '  thc --meeting --state <msg_id> --state-to <to> [--note <N>] [--brief <B>]',
  '      流转推进（POST /v1/council/messages/:id/state·合法迁移表 fail-closed）',
  '      （域显式形 thc tcos --meeting …照通·旧形 thc tos --meeting …=过渡期别名照守）',
  '',
  'Env: THC_TOS_TOKEN（必配·x-tos-caller-token 值面·零值面进包照守）·',
  '     THC_TOS_BASE_URL（缺省 http://127.0.0.1:8708）·from_seat=ceo（CLI 交互面）',
].join('\n');

/** --meeting/--supreme 旗后 argv 解析（命令族 MVP 映射·CTO 合流令 ③·§1405 三语义扩形）。 */
export function parseMeetingArgs(rest: string[]): MeetingParseResult {
  let title: string | undefined;
  let objective: string | undefined;
  let type: string | undefined;
  let toSeat: string | undefined;
  let body: string | undefined;
  let join = false;             // 入会旗在（§1405·§1416 后唯 --supreme）
  let list = false;
  let listState: string | undefined;
  let listTo: string | undefined;
  let rulingId: string | undefined;
  let decision: string | undefined;
  let rulingNote: string | undefined;
  let stateId: string | undefined;
  let stateTo: string | undefined;
  let stateNote: string | undefined;
  let stateBrief: string | undefined;

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    const value = (): string | undefined => {
      const v = rest[++i];
      return v && !v.startsWith('--') ? v : undefined;
    };
    if (arg === '--title') title = value();
    else if (arg === '--objective') objective = value();
    else if (arg === '--type') type = value();
    else if (arg === '--to') {
      const v = value();
      if (v !== undefined) {
        const at = resolveAtSeat(v);   // §1426 并入：@前缀剥+错名教学拒（单 @ MVP）
        if (!at.ok) return at;
        toSeat = at.seat;
      }
    }
    else if (arg === '--body') body = value();
    else if (arg === '--supreme') join = true;   // §1416 全摘后唯一正形
    else if (arg === '--tophigh' || arg === '--hightop' || arg === '--summit') {
      // §1416 过配裁：别名词输入=无效词报错（非开门）·报错文本教正形（错误消息即教学）
      return { ok: false, reason: MEETING_JOIN_TEACHING_HINT.replace('{arg}', arg) };
    }
    else if (arg === '--list') list = true;
    else if (arg === '--list-state') listState = value();
    else if (arg === '--list-to') listTo = value();
    else if (arg === '--ruling') rulingId = value();
    else if (arg === '--decision') decision = value();
    else if (arg === '--ruling-note') rulingNote = value();
    else if (arg === '--state') stateId = value();
    else if (arg === '--state-to') stateTo = value();
    else if (arg === '--state-note') stateNote = value();
    else if (arg === '--state-brief') stateBrief = value();
    else return { ok: false, reason: `unknown meeting flag: ${arg}` };
  }

  // 互斥判定（fail-closed·一次一动作；join=入会旗面非动作——join-only 时 action 即 join）
  const actions = [title !== undefined, list, rulingId !== undefined, stateId !== undefined].filter(Boolean).length;
  if (actions === 0 && !join) return { ok: false, reason: 'no meeting action (--supreme 入会 | --title | --list | --ruling <id> | --state <id>)' };
  if (actions > 1) return { ok: false, reason: 'multiple meeting actions in one call — 一次一动作（fail-closed）' };

  const okWrap = (action: MeetingAction): MeetingParseOk => ({
    ok: true, action,
    ...(join ? { joinFlag: true } : {}),
  });

  if (title !== undefined) {
    if (!type) type = '流转';   // 缺省 kind（kind:tophigh 标注走 --type tophigh·词面收编后 §1405 补令③）
    return okWrap({
      action: 'send', title, ...(objective ? { objective } : {}),
      type: type!,
      toSeat: toSeat ?? 'm-cos', ...(body ? { body } : {}),
    });
  }
  if (list) {
    return okWrap({
      action: 'list', ...(listState ? { state: listState } : {}), ...(listTo ? { toSeat: listTo } : {}),
    });
  }
  if (rulingId !== undefined) {
    if (!decision) return { ok: false, reason: '--ruling requires --decision <D>' };
    return okWrap({
      action: 'ruling', msgId: rulingId, decision, ...(rulingNote ? { note: rulingNote } : {}),
    });
  }
  // state 形：--state <id> --state-to <to>（值形分立·防与 ruling 值位混）
  if (stateId !== undefined) {
    if (!stateTo) return { ok: false, reason: '--state requires --state-to <pending|ruling_done|executing|reported|closed>' };
    return okWrap({
      action: 'state', msgId: stateId, to: stateTo, ...(stateNote ? { note: stateNote } : {}), ...(stateBrief ? { brief: stateBrief } : {}),
    });
  }
  return okWrap({ action: 'join' });   // join-only（入会缺省=journal 尾段先吐）
}

// ── HTTP client（TCOS council API 面·注入缝测试形） ──

/** 消息行视图键形（服务端 CouncilMessageRow 主键=msg_id——§1426 键修·id=过渡兜底）。 */
export type MessageRow = Record<string, unknown>;

/** 消息流视图基元（§1414 视图一·自 tui 移居防环·[新]=seen diff·到达≠已读）。 */
export function renderMessages(rows: MessageRow[], seen?: Set<string>): string {
  if (!rows.length) return '（消息流空·0 条）';
  return rows
    .map((r) => {
      const id = String(r.msg_id ?? r.id ?? '?');
      const fresh = seen && !seen.has(id) ? ' [新]' : '';
      return `${String(r.state ?? 'pending')} ${String(r.kind ?? '')} ${id}·${String(r.from_seat ?? '?')}→${String(r.to_seat ?? '?')}·${String(r.subject ?? '')}${fresh}`;
    })
    .join('\n');
}

/** HH:MM 渲染（created_at ISO→本地时；无值/非法=本地 now/--:--）。 */
function hhmm(iso?: unknown): string {
  const d = typeof iso === 'string' ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** debug 开关（§1426·raw JSON 不进用户面·开关缺省 off·deps 显式恒覆盖 env=兜底三律）。 */
function debugOn(deps: MeetingCliDeps): boolean {
  if (deps.debug !== undefined) return deps.debug;
  const v = (process.env.THC_MEETING_DEBUG ?? '').toLowerCase();
  return v === '1' || v === 'true' || v === 'on';
}

/** 失败响应视图（exit 2 拒行·exit 3 照役 unreachable 文本）+debug 附 raw。 */
function viewOfFailure(deps: MeetingCliDeps, r: MeetingCliResult): MeetingCliResult {
  if (r.exitCode === 3 || !r.doc) return { exitCode: r.exitCode, output: r.output };
  const err = String((r.doc as Record<string, unknown>).error ?? (r.doc as Record<string, unknown>).reason ?? 'rejected');
  const line = `拒（${err}）`;
  return { exitCode: r.exitCode, output: debugOn(deps) ? `${line}\n── raw（debug）──\n${r.output}` : line };
}

/** 成功响应视图包装（一行卡片/视图+debug 开关附 raw·缺省 raw 零进用户面）。 */
function viewOf(deps: MeetingCliDeps, r: MeetingCliResult, line: string): MeetingCliResult {
  return { exitCode: r.exitCode, output: debugOn(deps) ? `${line}\n── raw（debug）──\n${r.output}` : line };
}

export interface MeetingCliDeps {
  /** debug 开关显式注入（测试缝·缺省读 env THC_MEETING_DEBUG·缺省 off）。 */
  debug?: boolean;
  fetchFn?: typeof fetch;
  baseUrl?: string;              // 缺省 env THC_TOS_BASE_URL ?? http://127.0.0.1:8708
  token?: string;                // 缺省 env THC_TOS_TOKEN（值面零进包·双头鉴权）
  fromSeat?: string;             // 缺省 'ceo'（CLI 交互面）
}

export interface MeetingCliResult {
  exitCode: number;
  output: string;
  /** 响应 doc（§1426 视图化承载·视图层读键面；unreachable=无）。 */
  doc?: Record<string, unknown>;
}

function headers(deps: MeetingCliDeps): Record<string, string> {
  const token = deps.token ?? process.env.THC_TOS_TOKEN ?? '';
  return {
    'content-type': 'application/json',
    'x-tos-caller': deps.fromSeat ?? 'ceo',
    'x-tos-caller-token': token,
  };
}

function baseUrl(deps: MeetingCliDeps): string {
  return (deps.baseUrl ?? process.env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708').replace(/\/$/, '');
}

async function callTos(deps: MeetingCliDeps, method: string, path: string, body?: unknown): Promise<MeetingCliResult> {
  const doFetch = deps.fetchFn ?? fetch;
  try {
    const resp = await doFetch(`${baseUrl(deps)}${path}`, {
      method,
      headers: headers(deps),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const doc = (await resp.json()) as Record<string, unknown>;
    const out = JSON.stringify(doc, null, 2);
    // council API 形：ok:true→200 系·rejected→4xx（exitCode=resp.ok?0:2·防静默假成功）·doc=视图层承载
    return { exitCode: resp.ok ? 0 : 2, output: out, doc };
  } catch (e) {
    return {
      exitCode: 3,
      output: `thc meeting: TCOS unreachable (${e instanceof Error ? e.name : 'Error'}: ${String(e instanceof Error ? e.message : e).slice(0, 120)})——TCOS 8708 活性候查（healthz 面）`,
    };
  }
}

/** journal 尾段缺省边界（§1405 令②·tail 20 默认·语义边界候 CPO 定技术默认形）。 */
export const MEETING_JOURNAL_TAIL_DEFAULT = 20;

/** journal 事件行摘要（§1458 件 a·非消息型一行摘要「[裁决] CV-xxx→席名」形——event 值域勘定=receive·ruling·advance:*·notify_leg·未知型 raw 如实注）。 */
export function renderJournalEvent(row: MessageRow, msgCard?: MessageRow): string {
  const event = String(row.event ?? '');
  const msgId = String(row.msg_id ?? '?');
  const ts = hhmm(row.ts);
  let detail: MessageRow = {};
  try { detail = JSON.parse(String(row.detail_json ?? '{}')) as MessageRow; } catch { /* detail 解析降级=raw 注 */ }
  if (event === 'receive') {
    // 消息型=卡片（messages 集合回查命中·无 subject 全文回查时降级摘要行）
    if (msgCard) return renderMessages([msgCard]);
    return `[收件] ${String(detail.from ?? '?')}→${String(detail.to ?? '?')}·${String(detail.kind ?? '')}·${ts}`;
  }
  if (event === 'ruling') return `[裁决] ${msgId}→${String(detail.decision ?? '?')}（${String(detail.by ?? '?')}）·${ts}`;
  if (event.startsWith('advance:')) return `[流转] ${msgId}→${event.slice('advance:'.length)}·${ts}`;
  if (event === 'notify_leg') return `[投递] ${msgId}·${String(detail.status ?? '?')}·${ts}`;
  return `[事件·raw] ${event}·${msgId}·${String(row.detail_json ?? '').slice(0, 80)}·${ts}（未知型如实注）`;
}

/** journal 尾段读形（§1458 件 a 渲染层：消息型=renderMessages 卡片+非消息型=一行摘要混合形·方案 Z 两拍）。
 *  切片向随勘正：listLog=DESC 序（最新在前）——尾段=数组**前** tail 条（原 slice(-tail) 在 DESC 下取最旧条=切片向真雷随修·假读数族）。 */
export async function fetchJournalTail(
  deps: MeetingCliDeps,
  tail: number = MEETING_JOURNAL_TAIL_DEFAULT,
): Promise<{ text: string; failed: boolean }> {
  const r = await callTos(deps, 'GET', '/v1/council/log');
  if (r.exitCode !== 0) {
    return {
      text: `── journal 尾段读取失败（exit ${r.exitCode}）·入会即恢复降级态·继续交互 ──\n${r.output}`,
      failed: true,
    };
  }
  try {
    const doc = JSON.parse(r.output) as { log?: unknown[] };
    const log = Array.isArray(doc.log) ? doc.log : [];
    const rows = log.slice(0, tail) as MessageRow[];   // DESC 序（最新在前）取前 tail 条=尾段正形
    // 方案 Z 二拍：messages 全量一拍拉（消息型行卡片化——subject 全文面·拉败=降级全摘要不阻）
    const mr = await callTos(deps, 'GET', '/v1/council/messages');
    const byId = new Map<string, MessageRow>();
    if (mr.exitCode === 0 && Array.isArray(mr.doc?.messages)) {
      for (const m of mr.doc!.messages as MessageRow[]) byId.set(String(m.msg_id ?? m.id ?? ''), m);
    }
    const head = `── 最高会议 journal 尾段（最近 ${rows.length} 条·卡片/摘要混合形·tail ${tail} 缺省边界）──`;
    if (rows.length === 0) return { text: `${head}\n（journal 空·0 条）`, failed: false };
    const lines = rows.map((row) =>
      String(row.event ?? '') === 'receive' ? renderJournalEvent(row, byId.get(String(row.msg_id ?? ''))) : renderJournalEvent(row),
    );
    return { text: `${head}\n${lines.join('\n')}`, failed: false };
  } catch {
    return { text: `── journal 尾段解析降级（原始读数）──\n${r.output}`, failed: false };
  }
}

/** 单动作分派（命令族 MVP·§1405 前提取名·§1426 回执视图化——raw JSON 不进用户面 debug 除外）。 */
async function dispatchAction(action: MeetingAction, deps: MeetingCliDeps): Promise<MeetingCliResult> {
  const from = deps.fromSeat ?? 'ceo';
  if (action.action === 'send') {
    const bodyText = action.body ?? [action.title, action.objective].filter(Boolean).join(' —— ');
    const r = await callTos(deps, 'POST', '/v1/council/messages', {
      from_seat: from, to_seat: action.toSeat, kind: action.type,
      subject: action.title, body: bodyText,
      ...(action.objective ? { refs: { objective: action.objective } } : {}),
    });
    if (r.exitCode !== 0) return viewOfFailure(deps, r);
    const m = (r.doc?.message ?? {}) as MessageRow;
    return viewOf(deps, r, `已发送→${String(m.to_seat ?? action.toSeat)}·${String(m.kind ?? action.type)}·${String(m.state ?? 'pending')}·${hhmm(m.created_at)}·#${String(m.msg_id ?? '?')}`);
  }
  if (action.action === 'list') {
    const q = new URLSearchParams();
    if (action.state) q.set('state', action.state);
    if (action.toSeat) q.set('to_seat', action.toSeat);
    const qs = q.toString();
    const r = await callTos(deps, 'GET', `/v1/council/messages${qs ? `?${qs}` : ''}`);
    if (r.exitCode !== 0) return viewOfFailure(deps, r);
    const rows = Array.isArray(r.doc?.messages) ? (r.doc?.messages as MessageRow[]) : [];
    return viewOf(deps, r, `── 会议信箱（${rows.length} 条）──\n${renderMessages(rows)}`);
  }
  if (action.action === 'ruling') {
    const r = await callTos(deps, 'POST', `/v1/council/messages/${encodeURIComponent(action.msgId)}/ruling`, {
      decision: action.decision, ...(action.note ? { note: action.note } : {}),
    });
    if (r.exitCode !== 0) return viewOfFailure(deps, r);
    const m = (r.doc?.message ?? {}) as MessageRow;
    return viewOf(deps, r, `已裁 ${action.msgId}·${action.decision}·${String(m.state ?? 'ruling_done')}`);
  }
  if (action.action === 'state') {
    const r = await callTos(deps, 'POST', `/v1/council/messages/${encodeURIComponent(action.msgId)}/state`, {
      to: action.to, ...(action.note ? { note: action.note } : {}), ...(action.brief ? { brief: action.brief } : {}),
    });
    if (r.exitCode !== 0) return viewOfFailure(deps, r);
    const m = (r.doc?.message ?? {}) as MessageRow;
    return viewOf(deps, r, `流转 ${action.msgId}→${action.to}·${String(m.state ?? action.to)}`);
  }
  // join（§1405 令②）：入会=journal 尾段先吐即恢复缺省内建（零后端码·tail 切片 CLI 侧）
  const tail = await fetchJournalTail(deps);
  return { exitCode: tail.failed ? 3 : 0, output: tail.text };
}

export interface MeetingRunOpts {
  /** 入会旗族在·动作前 journal 尾段前置（先吐尾段+继续交互——§1405 令②内建形）。 */
  journalPrelude?: boolean;
}

/** 单命令族执行（今日必达锚·CEO 手测=验收主线；join 前置形 §1405）。 */
export async function runMeetingAction(
  action: MeetingAction,
  deps: MeetingCliDeps = {},
  opts: MeetingRunOpts = {},
): Promise<MeetingCliResult> {
  if (opts.journalPrelude && action.action !== 'join') {
    const prelude = await fetchJournalTail(deps);   // 尾段读取失败不阻动作（继续交互语义·降级态如实注）
    const r = await dispatchAction(action, deps);
    return { exitCode: r.exitCode, output: `${prelude.text}\n\n${r.output}` };
  }
  return dispatchAction(action, deps);
}

// ── REPL 极简对话形（尽力档候随·自然语→命令映射最小集） ──

/** REPL 命令映射最小集（尽力档·§1426 并入 @席名 MVP 单 @：@<seat> <余文>=点名承办发信）。 */
export function mapNaturalToAction(input: string): MeetingParseResult {
  const t = input.trim();
  if (!t) return { ok: false, reason: 'empty input' };
  // 最小映射：/list=列表·「批」「准」起=裁决 pending 首封·@席名 起=点名发信·其余=收件（subject=整句）
  if (t === '/list') return parseMeetingArgs(['--list']);
  if (t.startsWith('批 ') || t.startsWith('准 ')) {
    const id = t.slice(2).trim();
    return parseMeetingArgs(['--ruling', id, '--decision', 'approve']);
  }
  const at = t.match(/^@(\S+)\s+(.+)/);   // MVP 单 @（只认首个·余文再含 @ 不展开）
  if (at) {
    const seat = resolveAtSeat(`@${at[1]}`);
    if (!seat.ok) return seat;
    return parseMeetingArgs(['--title', at[2]!.slice(0, 180), '--to', seat.seat]);
  }
  return parseMeetingArgs(['--title', t.slice(0, 180)]);
}
