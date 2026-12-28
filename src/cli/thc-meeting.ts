// ── thc 会议室接入（T1·§1314② V 线 CLI 会议室接入·CEO 大令 09:51·CTO 合流令 10:04）──
// 「最高会议」CLI 命令族——挂 TCOS council API V1 五端点（127.0.0.1:8708·零后端新码·
// supreme-council.ts 现役五端点直挂·CV1 smoke 实锚）。
// 入口形定谳=THC 命令形（§1405 顶层化第五模式+§1409 并线改铸·终定正形卡=thc --meeting --supreme
// ·别名表终态四枚=supreme canonical/summit 同义级永久/hightop·tophigh deprecated 容错）；定形卷
// §六① 对表：API 为正身·thc 为入口增强。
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
  /** 入会旗族在（§1405 补令③·入会即恢复 journal 尾段前置内建——动作前先吐尾段）。 */
  joinFlag?: boolean;
  /** --tophigh deprecated 降级提示面（canonical=--supreme·词面终定 CPO 评审线）。 */
  joinDeprecated?: boolean;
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
  /** --tophigh deprecated 降级（输出提示面）。 */
  joinDeprecated?: boolean;
}

export type MeetingParseResult = MeetingParseOk | MeetingParseError;

// §1405 补令③+§1409 并线改铸·别名表终态四枚（帮助文本只写 supreme·新文档禁用别名形）：
//   --supreme = canonical（终定正形）
//   --summit  = 同义级永久别名（唯一同义级·永保）
//   --hightop = deprecated 容错（§1405 旧固定旗值改铸 supreme 随并线·照通+降级提示）
//   --tophigh = deprecated 容错（CEO 旧示例词面·照通+降级提示）
export const MEETING_JOIN_FLAGS = ['--supreme', '--hightop', '--summit', '--tophigh'] as const;
export const MEETING_JOIN_CANONICAL = '--supreme';
export const MEETING_JOIN_PERMANENT_ALIAS = '--summit';
export const MEETING_JOIN_DEPRECATED_FLAGS = ['--hightop', '--tophigh'] as const;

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
  let join = false;             // 入会旗族在（§1405 补令③）
  let joinDeprecated = false;   // --tophigh 降级提示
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
    else if (arg === '--to') toSeat = value();
    else if (arg === '--body') body = value();
    else if (arg === '--supreme' || arg === '--summit') join = true;   // canonical/同义级永久（§1409 终态）
    else if (arg === '--hightop' || arg === '--tophigh') { join = true; joinDeprecated = true; }   // deprecated 容错降级（§1409 终态四枚·照通+提示）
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
    ...(joinDeprecated ? { joinDeprecated: true } : {}),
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

export interface MeetingCliDeps {
  fetchFn?: typeof fetch;
  baseUrl?: string;              // 缺省 env THC_TOS_BASE_URL ?? http://127.0.0.1:8708
  token?: string;                // 缺省 env THC_TOS_TOKEN（值面零进包·双头鉴权）
  fromSeat?: string;             // 缺省 'ceo'（CLI 交互面）
}

export interface MeetingCliResult {
  exitCode: number;
  output: string;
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
    // council API 形：ok:true→200 系·rejected→4xx（exitCode=resp.ok?0:2·防静默假成功）
    return { exitCode: resp.ok ? 0 : 2, output: out };
  } catch (e) {
    return {
      exitCode: 3,
      output: `thc meeting: TCOS unreachable (${e instanceof Error ? e.name : 'Error'}: ${String(e instanceof Error ? e.message : e).slice(0, 120)})——TCOS 8708 活性候查（healthz 面）`,
    };
  }
}

/** journal 尾段缺省边界（§1405 令②·tail 20 默认·语义边界候 CPO 定技术默认形）。 */
export const MEETING_JOURNAL_TAIL_DEFAULT = 20;

/** journal 尾段读形（GET /v1/council/log 现役端点直挂零后端码·tail 切片 CLI 侧）。 */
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
    const rows = log.slice(-tail);
    const head = `── 最高会议 journal 尾段（最近 ${rows.length} 条·GET /v1/council/log·tail ${tail} 缺省边界）──`;
    if (rows.length === 0) return { text: `${head}\n（journal 空·0 条）`, failed: false };
    return { text: `${head}\n${rows.map((e) => JSON.stringify(e)).join('\n')}`, failed: false };
  } catch {
    return { text: `── journal 尾段解析降级（原始读数）──\n${r.output}`, failed: false };
  }
}

/** 单动作分派（命令族 MVP·§1405 前提取名）。 */
async function dispatchAction(action: MeetingAction, deps: MeetingCliDeps): Promise<MeetingCliResult> {
  const from = deps.fromSeat ?? 'ceo';
  if (action.action === 'send') {
    const bodyText = action.body ?? [action.title, action.objective].filter(Boolean).join(' —— ');
    return callTos(deps, 'POST', '/v1/council/messages', {
      from_seat: from, to_seat: action.toSeat, kind: action.type,
      subject: action.title, body: bodyText,
      ...(action.objective ? { refs: { objective: action.objective } } : {}),
    });
  }
  if (action.action === 'list') {
    const q = new URLSearchParams();
    if (action.state) q.set('state', action.state);
    if (action.toSeat) q.set('to_seat', action.toSeat);
    const qs = q.toString();
    return callTos(deps, 'GET', `/v1/council/messages${qs ? `?${qs}` : ''}`);
  }
  if (action.action === 'ruling') {
    return callTos(deps, 'POST', `/v1/council/messages/${encodeURIComponent(action.msgId)}/ruling`, {
      decision: action.decision, ...(action.note ? { note: action.note } : {}),
    });
  }
  if (action.action === 'state') {
    return callTos(deps, 'POST', `/v1/council/messages/${encodeURIComponent(action.msgId)}/state`, {
      to: action.to, ...(action.note ? { note: action.note } : {}), ...(action.brief ? { brief: action.brief } : {}),
    });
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

/** REPL 命令映射最小集（尽力档·今日必达=单命令族——本函数窗内有余力随）。 */
export function mapNaturalToAction(input: string): MeetingParseResult {
  const t = input.trim();
  if (!t) return { ok: false, reason: 'empty input' };
  // 最小映射：/list=列表·「批」「准」起=裁决 pending 首封·其余=收件（subject=整句）
  if (t === '/list') return parseMeetingArgs(['--list']);
  if (t.startsWith('批 ') || t.startsWith('准 ')) {
    const id = t.slice(2).trim();
    return parseMeetingArgs(['--ruling', id, '--decision', 'approve']);
  }
  return parseMeetingArgs(['--title', t.slice(0, 180)]);
}
