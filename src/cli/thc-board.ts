// ── thc board 读写入口（§1581 board 独立构件·CLI 面②）──
// 形=thc --board get/set 顶层族（照 --meeting 顶层化先例·域隐含 tcos）——DEM-061 第三屏读写底座
// （TUI 第三屏投影候 CPO keys 定形·CLI 通道先行）。server 侧零代写（seat 恒取 caller 双头）——
// CLI 交互面 seat=--seat 旗缺省 ceo（现役 meeting 面 from_seat 同族·env THC_TCOS_CALLER 覆写）。
// entry=set 动作 JSON 字串参数（CLI 面预校验合法 JSON+对象形——零 422 盲发）·size 限 server 侧
// 照役（TCOS_COUNCIL_BOARD_ENTRY_MAX_BYTES 缺省 4096）。
// 鉴权/env：THC_TCOS_TOKEN（x-tos-caller-token 值面·零值面进包 D-46 照守）·THC_TCOS_BASE_URL
// （缺省 http://127.0.0.1:8708）——与 thc-meeting 同 env 键族零第二真源。
// 测试面：parseBoardArgs/runBoardAction 注入缝（fetchFn·白盒零真网）。

/** board 动作形（get=快照投影读·set=per-seat 槽 upsert 写）。 */
export type BoardAction =
  | { type: 'get'; room: string }
  | { type: 'set'; room: string; seat: string; entry: Record<string, unknown> };

export interface BoardCommand {
  mode: 'board';
  action: BoardAction;
}

export interface BoardParseOk { ok: true; command: BoardCommand }
export interface BoardParseError { ok: false; reason: string }

export const BOARD_USAGE = [
  '用法: thc --board get [--room <room>]',
  '      thc --board set <entry-json> [--room <room>] [--seat <seat>]',
  '',
  '动作:',
  '  get               全席槽快照投影（DEM-061 第三屏数据源·每槽一行渲染）',
  '  set <entry-json>  本席槽 upsert 覆盖写（entry=对象 JSON 字串·CLI 预校验）',
  '',
  '旗:',
  '  --room <room>     房间名（缺省 room）',
  '  --seat <seat>     写入席名（缺省 ceo·server 零代写=seat 恒取 caller 双头）',
  '',
  'Env: THC_TCOS_TOKEN（必配·零值面进包照守）·THC_TCOS_BASE_URL（缺省 http://127.0.0.1:8708）',
  '     THC_TCOS_CALLER（seat 缺省覆写·缺省 ceo）',
].join('\n');

/** 参数旗取（--room/--seat 重复旗末值胜·零未知旗硬拒照 meeting 族形）。 */
function flagValue(argv: string[], name: string): string | undefined {
  const i = argv.lastIndexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

export function parseBoardArgs(argv: string[]): BoardParseOk | BoardParseError {
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--room' || a === '--seat') { i++; continue; }   // 带值旗跳值
    positional.push(a);
  }
  const verb = positional[0] ?? '';
  const room = flagValue(argv, '--room')?.trim() || 'room';
  if (verb === 'get') {
    if (positional.length > 1) return { ok: false, reason: `get 零位置参数（余词: ${positional.slice(1).join(' ')}）` };
    return { ok: true, command: { mode: 'board', action: { type: 'get', room } } };
  }
  if (verb === 'set') {
    const raw = positional[1];
    if (!raw) return { ok: false, reason: 'set 缺 entry JSON 字串参数' };
    if (positional.length > 2) return { ok: false, reason: `set 余词: ${positional.slice(2).join(' ')}` };
    let entry: unknown;
    try { entry = JSON.parse(raw); } catch (e) { return { ok: false, reason: `entry 非合法 JSON（${e instanceof Error ? e.name : 'Error'}）——零 422 盲发照守` }; }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { ok: false, reason: 'entry 须为对象形 JSON（server 422 同判据预校验）' };
    const seat = flagValue(argv, '--seat')?.trim() || process.env.THC_TCOS_CALLER?.trim() || process.env.THC_TOS_CALLER?.trim() || 'ceo';   // §1625 双读窗
    return { ok: true, command: { mode: 'board', action: { type: 'set', room, seat, entry: entry as Record<string, unknown> } } };
  }
  return { ok: false, reason: `未知动作「${verb || '(空)'}」——get|set 二族\n\n${BOARD_USAGE}` };
}

export interface BoardCliDeps {
  fetchFn?: typeof fetch;
  baseUrl?: string;              // 缺省 env THC_TCOS_BASE_URL ?? http://127.0.0.1:8708
  token?: string;                // 缺省 env THC_TCOS_TOKEN（值面零进包·双头鉴权）
  log?: (s: string) => void;
}

function boardHeaders(deps: BoardCliDeps, seat: string): Record<string, string> {
  const token = deps.token ?? process.env.THC_TCOS_TOKEN ?? process.env.THC_TOS_TOKEN ?? '';   // §1625 双读窗
  return {
    'content-type': 'application/json',
    'x-tos-caller': seat,
    'x-tos-caller-token': token,
  };
}

function baseUrl(deps: BoardCliDeps): string {
  return (deps.baseUrl ?? process.env.THC_TCOS_BASE_URL ?? process.env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708').replace(/\/$/, '');   // §1625 双读窗
}

function hhmm(ts: string | undefined): string {
  const t = ts ? new Date(ts) : null;
  return t && !Number.isNaN(t.getTime()) ? `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '--:--';
}

/** 槽行渲染（get 投影·每槽一行=席位/updated_at/entry 摘要截断——TUI 第三屏投影前 CLI 底座形）。 */
export function renderBoardSnapshot(slots: Array<{ seat: string; entry: unknown; updated_at: string }>): string {
  if (!slots.length) return '〔board〕零槽（各席 set 即现）';
  return slots.map((s) => {
    const summary = JSON.stringify(s.entry) ?? '{}';
    return `[${hhmm(s.updated_at)}] ${s.seat}: ${summary.length > 120 ? `${summary.slice(0, 117)}…` : summary}`;
  }).join('\n');
}

export interface BoardCliResult { exitCode: number; output: string }

/** board 动作执行（get=GET 快照投影渲染·set=POST 槽写——HTTP 注入缝白盒·错误面=exitCode 1 非零零静默）。 */
export async function runBoardAction(action: BoardAction, deps: BoardCliDeps = {}): Promise<BoardCliResult> {
  const doFetch = deps.fetchFn ?? fetch;
  const base = baseUrl(deps);
  if (action.type === 'get') {
    let resp: Response;
    try {
      resp = await doFetch(`${base}/v1/council/board?room=${encodeURIComponent(action.room)}`, { headers: boardHeaders(deps, process.env.THC_TCOS_CALLER?.trim() || process.env.THC_TOS_CALLER?.trim() || 'ceo') });   // §1625 双读窗
    } catch (e) {
      return { exitCode: 1, output: `〔board〕读败（${e instanceof Error ? e.name : 'Error'}）——server 达性候查（${base}）` };
    }
    if (!resp.ok) return { exitCode: 1, output: `〔board〕读拒（${resp.status}）` };
    const doc = (await resp.json()) as { ok?: boolean; slots?: Array<{ seat: string; entry: unknown; updated_at: string }> };
    return { exitCode: 0, output: renderBoardSnapshot(Array.isArray(doc.slots) ? doc.slots : []) };
  }
  // set：seat=动作旗值（caller 一致性=CLI 自报·server 零代写=双头 seat 恒 caller）
  let resp: Response;
  try {
    resp = await doFetch(`${base}/v1/council/board`, {
      method: 'POST',
      headers: boardHeaders(deps, action.seat),
      body: JSON.stringify({ room: action.room, entry: action.entry }),
    });
  } catch (e) {
    return { exitCode: 1, output: `〔board〕写败（${e instanceof Error ? e.name : 'Error'}）——server 达性候查（${base}）` };
  }
  if (!resp.ok) {
    const doc = (await resp.json().catch(() => ({}))) as { error?: string; max_bytes?: number };
    return { exitCode: 1, output: `〔board〕写拒（${resp.status}${doc.error ? `·${doc.error}` : ''}${doc.max_bytes ? `·限 ${doc.max_bytes}B` : ''}）` };
  }
  const doc = (await resp.json()) as { updated_at?: string };
  return { exitCode: 0, output: `〔board〕已写（room=${action.room}·seat=${action.seat}·${hhmm(doc.updated_at)}·覆盖写照役）` };
}
