// ── thc 会议室接入（T1·§1314② V 线 CLI 会议室接入·CEO 大令 09:51·CTO 合流令 10:04）──
// 「最高会议」CLI 命令族——挂 TCOS council API V1 五端点（127.0.0.1:8708·零后端新码·
// supreme-council.ts 现役五端点直挂·CV1 smoke 实锚）。
// 入口形定谳=THC 命令形（CEO 修正令 10:02:30·示例 thc tcos --meeting --tophigh·
// 正式名候 CPO 定形卷随到随改）；定形卷 §六① 对表：API 为正身·thc 为入口增强。
// 鉴权：env THC_TOS_TOKEN（x-tos-caller: ceo + x-tos-caller-token 双头·token 配置
// 指引零值面进包——D-46 照守）；base URL：env THC_TOS_BASE_URL 缺省 127.0.0.1:8708。
// HTTP client 注入缝（fetchFn·测试面 mock 形）；单命令族=今日必达锚（CEO 手测=验收
// 主线）；REPL 极简对话形=尽力档候随。

export interface MeetingSendArgs {
  action: 'send';
  title: string;
  objective?: string;
  type: string;              // kind 语义类别（--type·--tophigh 旗在=kind:tophigh 标注·示例名候 CPO）
  toSeat: string;            // --to（缺省 m-cos·成员最小集 COS+COO）
  body?: string;             // --body（缺省=title+objective 拼形）
  tophigh: boolean;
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

export type MeetingAction = MeetingSendArgs | MeetingListArgs | MeetingRulingArgs | MeetingStateArgs;

export interface MeetingCommand {
  mode: 'meeting';
  domain: 'tcos' | 'tos';   // 正形=tcos（CEO 10:38 域面词勘正·元认知面）·旧形 tos=过渡期别名照通
  action: MeetingAction;
}

export interface MeetingParseError {
  ok: false;
  reason: string;
}

export type MeetingParseResult = { ok: true; action: MeetingAction } | MeetingParseError;

export const MEETING_USAGE = [
  'Usage (meeting·最高会议命令族·挂 TCOS council API):',
  '  thc tcos --meeting --title <T> [--objective <O>] [--type <kind>] [--to <seat>] [--body <B>] [--tophigh]',
  '      收件（POST /v1/council/messages·--tophigh=最高会议标注·示例名候 CPO）',
  '      （旧形 thc tos --meeting …=过渡期同义别名照通·CPO 定形卷别名先例形）',
  '  thc tcos --meeting --list [--state <pending|ruling_done|executing|reported|closed>] [--to <seat>]',
  '      列表读数（GET /v1/council/messages·对象面过滤）',
  '  thc tcos --meeting --ruling <msg_id> --decision <D> [--note <N>]',
  '      裁决落卷（POST /v1/council/messages/:id/ruling·候裁→已裁）',
  '  thc tcos --meeting --state <msg_id> <to> [--note <N>] [--brief <B>]',
  '      流转推进（POST /v1/council/messages/:id/state·合法迁移表 fail-closed）',
  '',
  'Env: THC_TOS_TOKEN（必配·x-tos-caller-token 值面·零值面进包照守）·',
  '     THC_TOS_BASE_URL（缺省 http://127.0.0.1:8708）·from_seat=ceo（CLI 交互面）',
].join('\n');

/** --meeting 旗后 argv 解析（命令族 MVP 映射·CTO 合流令 ③）。 */
export function parseMeetingArgs(rest: string[]): MeetingParseResult {
  let title: string | undefined;
  let objective: string | undefined;
  let type: string | undefined;
  let toSeat: string | undefined;
  let body: string | undefined;
  let tophigh = false;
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
    else if (arg === '--tophigh') tophigh = true;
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

  // 互斥判定（fail-closed·一次一动作）
  const actions = [title !== undefined, list, rulingId !== undefined, stateId !== undefined].filter(Boolean).length;
  if (actions === 0) return { ok: false, reason: 'no meeting action (--title | --list | --ruling <id> | --state <id> <to>)' };
  if (actions > 1) return { ok: false, reason: 'multiple meeting actions in one call — 一次一动作（fail-closed）' };

  if (title !== undefined) {
    if (!type && !tophigh) type = '流转';   // 缺省 kind（--tophigh 旗在=kind:tophigh 标注·示例名候 CPO）
    return {
      ok: true,
      action: {
        action: 'send', title, ...(objective ? { objective } : {}),
        type: tophigh ? (type ?? 'tophigh') : type!,
        toSeat: toSeat ?? 'm-cos', ...(body ? { body } : {}), tophigh,
      },
    };
  }
  if (list) {
    return {
      ok: true,
      action: { action: 'list', ...(listState ? { state: listState } : {}), ...(listTo ? { toSeat: listTo } : {}) },
    };
  }
  if (rulingId !== undefined) {
    if (!decision) return { ok: false, reason: '--ruling requires --decision <D>' };
    return {
      ok: true,
      action: { action: 'ruling', msgId: rulingId, decision, ...(rulingNote ? { note: rulingNote } : {}) },
    };
  }
  // state 形：--state <id> --state-to <to>（值形分立·防与 ruling 值位混）
  if (!stateTo) return { ok: false, reason: '--state requires --state-to <pending|ruling_done|executing|reported|closed>' };
  return {
    ok: true,
    action: { action: 'state', msgId: stateId!, to: stateTo, ...(stateNote ? { note: stateNote } : {}), ...(stateBrief ? { brief: stateBrief } : {}) },
  };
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

/** 单命令族执行（今日必达锚·CEO 手测=验收主线）。 */
export async function runMeetingAction(action: MeetingAction, deps: MeetingCliDeps = {}): Promise<MeetingCliResult> {
  const from = deps.fromSeat ?? 'ceo';
  if (action.action === 'send') {
    const bodyText = action.body ?? [action.title, action.objective].filter(Boolean).join(' —— ');
    return callTos(deps, 'POST', '/v1/council/messages', {
      from_seat: from, to_seat: action.toSeat, kind: action.type,
      subject: action.title, body: bodyText,
      ...(action.objective ? { refs: { objective: action.objective } } : {}),
      ...(action.tophigh ? { refs: { tophigh: true } } : {}),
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
  return callTos(deps, 'POST', `/v1/council/messages/${encodeURIComponent(action.msgId)}/state`, {
    to: action.to, ...(action.note ? { note: action.note } : {}), ...(action.brief ? { brief: action.brief } : {}),
  });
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
