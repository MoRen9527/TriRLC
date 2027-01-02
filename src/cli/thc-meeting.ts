// ── thc 会议室接入（T1·§1314② V 线 CLI 会议室接入·CEO 大令 09:51·CTO 合流令 10:04）──
// 「最高会议」CLI 命令族——挂 TCOS council API V1 五端点（127.0.0.1:8708·零后端新码·
// supreme-council.ts 现役五端点直挂·CV1 smoke 实锚）。
// 入口形定谳=THC 命令形（§1405 顶层化第五模式+§1409 词面终定+§1416 过配裁全摘·终定正形卡=
// thc --meeting --supreme·**别名表全摘只认 supreme 正形**——tophigh/hightop/summit 输入=无效词
// 报错非开门）；定形卷 §六① 对表：API 为正身·thc 为入口增强。
// 鉴权：env THC_TCOS_TOKEN（x-tos-caller: ceo + x-tos-caller-token 双头·token 配置
// 指引零值面进包——D-46 照守）；base URL：env THC_TCOS_BASE_URL 缺省 127.0.0.1:8708。
// HTTP client 注入缝（fetchFn·测试面 mock 形）；单命令族=今日必达锚（CEO 手测=验收
// 主线）；REPL 极简对话形=尽力档候随。

import { readFileSync } from 'node:fs';
import { eastAsianWidth } from 'get-east-asian-width';
import { Agent, WebSocket as UndiciWebSocket, type Dispatcher } from 'undici';

/** 显示宽（中文全角=2·半角=1——bug④ 列错位实锚修：padEnd 按 length 算=中文宽差·EAW 修正形）。 */
function displayWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined) w += eastAsianWidth(cp);
  }
  return w;
}

/** 按 EAW 显示宽截断单行文本（0.9.40 DEM-039 自回显 b 形预览兜底·CTO 预注①——复用 displayWidth，
 *  绝不按 .length 截断中文）。宽度 <= maxWidth 原样返回；超出时截断至 <= maxWidth-1 列并追加 '…'
 *  （保证含省略号总显示宽 <= maxWidth，且绝不劈半宽字符）。 */
export function truncateDisplayWidth(text: string, maxWidth = 40): string {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (!clean || maxWidth <= 0) return '';
  if (displayWidth(clean) <= maxWidth) return clean;
  const budget = Math.max(0, maxWidth - 1);   // 留 1 列给 '…'
  let out = '';
  let used = 0;
  for (const ch of clean) {
    const cp = ch.codePointAt(0);
    const w = cp !== undefined ? eastAsianWidth(cp) : 1;
    if (used + w > budget) break;
    out += ch;
    used += w;
  }
  return `${out}…`;
}

/** 自消息单行回执形（0.9.40 DEM-039 CPO 裁 b 形+预览兜底·ae8ef01d0·CTO 预注③）：
 *  `✓ 已发送→<toSeat>·#<msgId>·<HH:MM>·<正文首行截断约 40 全角列>`
 *  合并现「已发送」行与自消息正文卡——正文整段不重显，#id 可查全量，数据面零变；他席卡零变。 */
export function formatSelfMessageReceipt(row: MessageRow): string {
  const to = String(row.to_seat ?? 'room');
  const id = String(row.msg_id ?? row.id ?? '?');
  const bodyStr = row.body ? String(row.body) : '';
  const subjStr = row.subject ? String(row.subject) : '';
  const firstNonEmpty = (s: string): string => s.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  const rawFirst = firstNonEmpty(bodyStr) || firstNonEmpty(subjStr);
  const preview = truncateDisplayWidth(rawFirst, 40);
  const head = `✓ 已发送→${to}·#${id}·${hhmm(row.created_at)}`;
  return preview ? `${head}·${preview}` : head;
}

export interface MeetingSendArgs {
  action: 'send';
  title: string;
  objective?: string;
  type: string;              // kind 语义类别（--type 承载·§1405 补令③ --tophigh 词面收编入会族后 kind 标注全走 --type）
  toSeat: string;            // --to 显式点名旗（缺省=进房广播 room·§1489 缺省 m-cos 摘除——room 信 kind=chat 正交）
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

/** @席名解析（§1489 件②·alias 词汇表注入形零硬编码——aliasMap/knownSeats=名录运行时缓存·TUI 缺省=缺省名录正形随改）。 */
export function resolveAtSeat(
  raw: string,
  aliasMap: Map<string, string> = DEFAULT_ALIAS_MAP,
  knownSeats?: Set<string>,
): { ok: true; seat: string; viaAlias?: string } | { ok: false; reason: string } {
  const seat = raw.startsWith('@') ? raw.slice(1) : raw;
  const hit = aliasMap.get(seat);
  if (hit) return { ok: true, seat: hit, viaAlias: seat };   // @alias 单发（alias 真源断言面）
  // §1489 判据③：@未知名（形状合但名录无）=报错教名册
  if (knownSeats && !knownSeats.has(seat)) {
    return { ok: false, reason: `未知席位 ${raw}·在册名录：${[...knownSeats].sort().join(' · ')}（alias 词汇面=CPO 语义域·名录真源=GET /v1/council/members）` };
  }
  if (SEAT_SHAPE_RE.test(seat)) return { ok: true, seat };
  return { ok: false, reason: `席位形不合规 ${raw}·名录真源=GET /v1/council/members（council-members.json·server 侧零第二事实源）` };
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
  'Env: THC_TCOS_TOKEN（必配·x-tos-caller-token 值面·零值面进包照守）·',
  '     THC_TCOS_BASE_URL（缺省 http://127.0.0.1:8708）·from_seat=ceo（CLI 交互面）',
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
        // §1489：--to 显式旗=直传形（@剥前缀·权威校验在服务端收信面——名录拦收归 @ 自然语三态面）
        toSeat = v.startsWith('@') ? v.slice(1) : v;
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
    // §1489 件②：缺省 'm-cos' 摘除（CTO 实锚 :182·裸词=进房广播 to='room'）——room 信 kind='chat' 强制（裁决链正交·③件）
    const target = toSeat ?? 'room';
    if (!type) type = target === 'room' ? 'chat' : '流转';
    else if (target === 'room') type = 'chat';   // room 信 kind 恒 chat（零误入裁决语义面）
    return okWrap({
      action: 'send', title, ...(objective ? { objective } : {}),
      type: type!,
      toSeat: target, ...(body ? { body } : {}),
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

/** smoke 标题字面判（§1476 判②过渡形 0.9.5·kind 滤并存零冲突——存量信 kind=验锚/流转滤不及·标题携 SMOKE TEST 字面即滤。
 *  判面=核心词面（存量形【SMOKE TEST 候清】非闭词括注——includes 核心词零【】依赖）。过渡形定性：存量 closed 归档后自然退化·
 *  字面护栏=治理信标题面不携 SMOKE 字样（误报面低如实注）。 */
export function isSmokeTitle(title: unknown): boolean {
  return typeof title === 'string' && title.includes('SMOKE TEST');
}

/** kind 滤扩（§1506 第四件·新立条款随卷注）：kind∈{smoke,test} 用户面零出——test=施工自测信
 *  封面标注惯例·smoke=探针信（§1475 线并存零冲突）。 */
export function isTestKind(kind: unknown): boolean {
  const k = String(kind ?? '');
  return k === 'smoke' || k === 'test';
}

/** 消息流视图基元（§1501 呈现层重铸=CC 聊天流惯例线性文本流——三层线性：发言人行/正文行/系统行
 *  混排·零卡片零盒子零表格（IA 对表卷 c73d7f44d 四栏对号）——● 状态行流形 §1476 色语义照守
 *  （pending 黄/推进态绿）·[新]=seen diff·到达≠已读·smoke 标题滤 0.9.5 照守。
 *  老信分层不混排（§1504 件二改铸=自然日界——CEO 直觉「昨天的=老」语义对齐；原 §1501 24h 窗
 *  随改）：created_at 非今日=往期段折叠置底 `── 往期（昨日及更早·N 件）──` 计数形·今日=活跃段
 *  （无时戳信=活跃面零误判照守）。kind=chat 词面摘除照守。
 *  §1504 件三质感全链：发言人 per-seat 色分（seatColor 稳定映射零硬编码）/正文主色 white/
 *  dim 元数据全链/信间空行排版节奏（CC 对表）。 */
/** §1544 件① markdown ANSI 渲染（零依赖轻量三形·照 r-ink-tui components/Markdown.tsx 三形行为
 *  对表——React/ink 组件形不适 readline 直出环境·ANSI 直出形=工程实现注·毕报候 CTO 勘差）。
 *  三形：代码块（``` 等宽保形零渲染原样行）+加粗（**text**→ANSI bold）+表格（|a|b| 等宽列对齐）。
 *  边界照卷：解析失败兜底=降级裸文（宁裸文不错排·try/catch 全包裹）·范围=发言正文（系统消息
 *  纯文本零渲染照 §1408）。
 *  工⑤（0.9.34·CTO 方向裁）：卡片形升级——结构块前 ● 符号微标（纯视觉符号·色分类型=code dim cyan/
 *  table dim yellow·照 r-ink-tui ToolCallLine ● 族形态；**类型名词面零进用户面**——bug① CEO 实锚回修）
 *  +符号后内容两空格缩进=卡实现；正文段零符号（卡文字主体·● 刷屏防）。
 *  bug④（CEO 实锚）：表格列宽修正=EAW 显示宽算（padEnd 按 length=中文宽差列错位实锚修）。
 *  0.9.36 回修（CEO 实窗拍板·CTO 裁）：①● 不孤行——块符号并入块首行行首②卡形分行——renderOne/
 *  renderChunkFinal `from>` 头行+正文块全缩进两空格（AgentPanel 头行+正文块对标）。
 *  0.9.37 回修（CEO 语义实锚批·● 语义错位）：**消息流 ● 全撤**——● 在 CC/r-ink-tui=工具动作行标记
 *  （agent loop UI·● Bash(...) 形）非 markdown 块装饰符——聊天消息流无工具循环=● 元素不适用（裁 a）；
 *  ● 归位=activity 行 tool_use 相位（裁 b·语义实锚形）。缩进卡/EAW 列宽/分行形三项窗①过项照守不回退。 */
export function renderMarkdownAnsi(content: string): string {
  try {
    const lines = content.split('\n');
    const out: string[] = [];
    let inCode = false;
    const tableBuf: string[][] = [];
    const flushTable = (): void => {
      if (!tableBuf.length) return;
      const cols = Math.max(...tableBuf.map((r) => r.length));
      const widths: number[] = [];
      for (let c = 0; c < cols; c++) widths.push(Math.max(...tableBuf.map((r) => displayWidth(String(r[c] ?? '')))));
      for (const row of tableBuf) {
        out.push('  ' + row.map((cell, c) => {
          const s = String(cell ?? '');
          return s + ' '.repeat(Math.max(0, (widths[c] ?? 0) - displayWidth(s)));   // bug④：显示宽 pad（EAW 修正·照守）
        }).join('  '));
      }
      tableBuf.length = 0;
    };
    for (const raw of lines) {
      const line = raw;
      if (line.trim().startsWith('```')) {
        flushTable();
        inCode = !inCode;
        continue;   // 围栏行零出（等宽保形=内容原样）
      }
      if (inCode) {
        out.push('  ' + line);   // 代码块=原样行缩进保形（0.9.37 ● 撤·缩进照守）
        continue;
      }
      if (inCode) { out.push('  ' + line); continue; }   // 代码块=原样行缩进保形（终端缺省等宽）
      // 表格行（|a|b| 形·分隔行 |---|---| 零出）
      if (/^\s*\|.+\|\s*$/.test(line) && !/^\s*\|[\s:|-]+\|\s*$/.test(line)) {
        tableBuf.push(line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
        continue;
      }
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue;   // 表头分隔行零出
      flushTable();
      // 加粗 **text** →ANSI bold（\x1b[1m..\x1b[22m）
      out.push(line.replace(/\*\*([^*]+)\*\*/g, '\x1b[1m$1\x1b[22m'));
    }
    flushTable();
    return out.join('\n');
  } catch {
    return content;   // 解析失败兜底=降级裸文（宁裸文不错排照卷）
  }
}

/** §1550 件①②渲染视角 options（向后兼容缺省形）：caller=本席（定向信当事人判）·
 *  readCursors=席→游标 map（已读态行判——§1537 同族暗色·零逐信）。 */
export interface RenderViewOptions {
  caller?: string;
  readCursors?: Map<string, string>;
}

export function renderMessages(rows: MessageRow[], seen?: Set<string>, now: number = Date.now(), opts?: RenderViewOptions): string {
  const live = rows.filter((r) => !isSmokeTitle(r.subject) && !isTestKind(r.kind));   // §1506：kind∈{smoke,test} 滤随扩
  if (!live.length) return '（消息流空·0 条）';
  const caller = opts?.caller ?? '';
  const cursors = opts?.readCursors;
  const renderOne = (r: MessageRow): string => {
    const id = String(r.msg_id ?? r.id ?? '?');
    const state = String(r.state ?? 'pending');
    const fresh = seen && !seen.has(id) ? ' [新]' : '';
    const from = String(r.from_seat ?? '?');
    const to = String(r.to_seat ?? '?');
    // §1550 件①：定向信（to 非空≠room）非当事人（from≠caller 且 to≠caller）视图收敛=
    // 一行暗色知悉态 `· from→to 已发送/已读`（最小知情零正文摘录——当事人全卡照守；
    // 密度面与 §1506 准入上墙面两层零冲突照守）。已读态=to 席游标≥该信 msg_id（字典序
    // =时间序照守·§1537 同族暗色零逐信）。零点击展开（细节走 journal 审计面 §1508）。
    if (caller && to !== 'room' && from !== caller && to !== caller) {
      const toCursor = cursors?.get(to) ?? '';
      const readFace = toCursor && id <= toCursor ? '已读' : '已发送';
      return `${C_DIM}· ${from}→${to} ${readFace}${C_RESET}`;
    }
    // 0.9.40 DEM-039 自回显裁 b 形+预览兜底（CPO ae8ef01d0·CTO 预注③）：
    // 流内自消息（from_seat===caller）合并为单行回执（正文整段不重显·#id 可查全量·重连/刷新/历史回放全同构）；
    // 数据面零变（wire payload 与库全文不动）；他席卡（from!==caller 或未传 caller）100% 零变化。
    if (caller && from === caller) {
      return `${C_DIM}${formatSelfMessageReceipt(r)}${C_RESET}`;
    }
    // §1550 件③：引用回显行（subject=re: 前缀·daemon 回信形）=状态类——换行分离+暗色
    // （保持 re: 前缀记号自标识·与 §1544 件③信卡自身头行已废两物分清照卷）——
    // 序列=`re: @席 #msg_id`（暗色）→换行→`席> 正文`（正常色）
    const subjectRaw = String(r.subject ?? '');
    const bodyRaw = r.body ? String(r.body) : '';
    if (subjectRaw.startsWith('re:')) {
      const quoteFace = `${C_DIM}${subjectRaw}${C_RESET}${fresh}`;
      // 0.9.39 P0 急修（CTO 裁形②）：re: 分支同文首行剥重（与非 re: 分支同构——防 re: 无正文时 body===subject 双行）
      let reBodyRaw = bodyRaw;
      if (reBodyRaw && subjectRaw && reBodyRaw.split('\n')[0]?.trim() === subjectRaw.trim()) {
        reBodyRaw = reBodyRaw.split('\n').slice(1).join('\n');
      }
      const bodyCard = reBodyRaw ? renderMarkdownAnsi(reBodyRaw) : '';
      const bodyBlock = bodyCard.split('\n').map((l) => (l === '' ? '' : '  ' + l)).join('\n');   // 0.9.36：头行+正文块全缩进（⑤ AgentPanel 对标）
      const meta = `\n  ${C_DIM}#${id}·${state}·${hhmm(r.created_at)}${C_RESET}`;
      return `${quoteFace}\n${seatColor(from)}${from}${C_RESET}>\n${bodyBlock}${meta}`;
    }
    // §1544 三件形（dim 尾注照守）·0.9.36：卡形分行——`from>` 头行+正文块全缩进两空格
    // 0.9.38 bug③ 渲染侧兼容：旧信 body 首行=subject 同文→剥首行（双文防——发信侧已修新信零双文·旧信在库兼容渲染）
    let bodyFace = bodyRaw;
    if (bodyFace && subjectRaw && bodyFace.split('\n')[0]?.trim() === subjectRaw.trim()) {
      bodyFace = bodyFace.split('\n').slice(1).join('\n');
    }
    const bodyMd = renderMarkdownAnsi(subjectRaw + (bodyFace ? '\n' + bodyFace : ''));
    const bodyBlock = bodyMd.split('\n').map((l) => (l === '' ? '' : '  ' + l)).join('\n');
    const head = `${seatColor(from)}${from}${C_RESET}>${fresh}`;
    const meta = `\n  ${C_DIM}#${id}·${state}·${hhmm(r.created_at)}${C_RESET}`;
    return `${head}\n${bodyBlock}${meta}`;
  };
  // §1536 正序统一（CPO 定形卷 698b586ae）：wire DESC（最新在前）→视图 **ASC 旧上新下**（与 journal
  // 同构·倒序+混搭形同废）——折叠是空间管理不是顺序例外：段内一律正序
  const asc = [...live].reverse();
  // 自然日界分层（§1504 件二·本地日历日·今日=活跃/昨日及更早=往期折叠计数·无时戳信=活跃面照守）
  const nowDay = new Date(now).toDateString();
  const active: string[] = [];
  const past: string[] = [];
  for (const r of asc) {
    const t = Date.parse(String(r.created_at ?? ''));
    const isToday = Number.isFinite(t) ? new Date(t).toDateString() === nowDay : true;
    (isToday ? active : past).push(renderOne(r));
  }
  const parts: string[] = [];
  if (active.length) parts.push(active.join('\n\n'));
  if (past.length) {
    // 折叠段标题=日期+条数摘要（§1536 照 CPO 卷·§1512 分层行照守——日期=昨日日历日 MM-DD 形）
    const yd = new Date(now - 86_400_000);
    const dateFace = `${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}`;
    parts.push(`${C_DIM}── 往期（${dateFace} 及更早·${past.length} 件）──${C_RESET}\n${past.join('\n\n')}`);
  }
  return parts.join('\n\n');
}

/** 新到行增量渲染（§1508 第五件·append-only 拆形）：seen diff 新到行块（照 renderMessages 单信块形
 *  +自然日界分段+质感全链）·旧行零触（历史段首绘后零重绘·门判据③）·空新到=零出（空串零打印）。
 *  同信零二次显（seen 语义保持·门判据②）——seen.add 后下拍零出。 */
export function renderNewRows(rows: MessageRow[], seen?: Set<string>, now: number = Date.now(), opts?: RenderViewOptions): string {
  const freshRows = rows.filter((r) => {
    const id = String(r.msg_id ?? r.id ?? '');
    return !id || !seen?.has(id);
  });
  if (!freshRows.length) return '';
  return renderMessages(freshRows, new Set<string>(), now, opts);   // 新到=全 [新] 标注·视角 opts 透传（§1550）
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

/** 失败响应视图（exit 2 拒行·exit 3 照役 unreachable 文本）+debug 附 raw·doc 透传（0.9.12 实锚修——视图包装曾丢 doc→TUI 预 seen 链断=双行根因）。 */
function viewOfFailure(deps: MeetingCliDeps, r: MeetingCliResult): MeetingCliResult {
  if (r.exitCode === 3 || !r.doc) return { exitCode: r.exitCode, output: r.output };
  const err = String((r.doc as Record<string, unknown>).error ?? (r.doc as Record<string, unknown>).reason ?? 'rejected');
  const line = `拒（${err}）`;
  return { exitCode: r.exitCode, output: debugOn(deps) ? `${line}\n── raw（debug）──\n${r.output}` : line, doc: r.doc };
}

/** 成功响应视图包装（一行卡片/视图+debug 开关附 raw·缺省 raw 零进用户面·doc 透传照守——0.9.12 实锚修）。 */
function viewOf(deps: MeetingCliDeps, r: MeetingCliResult, line: string): MeetingCliResult {
  return { exitCode: r.exitCode, output: debugOn(deps) ? `${line}\n── raw（debug）──\n${r.output}` : line, doc: r.doc };
}

export interface MeetingCliDeps {
  /** debug 开关显式注入（测试缝·缺省读 env THC_MEETING_DEBUG·缺省 off）。 */
  debug?: boolean;
  fetchFn?: typeof fetch;
  baseUrl?: string;              // 缺省 env THC_TCOS_BASE_URL ?? http://127.0.0.1:8708
  token?: string;                // 缺省 env THC_TCOS_TOKEN（值面零进包·双头鉴权）
  fromSeat?: string;             // 缺省 'ceo'（CLI 交互面）
}

export interface MeetingCliResult {
  exitCode: number;
  output: string;
  /** 响应 doc（§1426 视图化承载·视图层读键面；unreachable=无）。 */
  doc?: Record<string, unknown>;
}

function headers(deps: MeetingCliDeps): Record<string, string> {
  const token = deps.token ?? process.env.THC_TCOS_TOKEN ?? process.env.THC_TOS_TOKEN ?? '';   // §1625 双读窗
  return {
    'content-type': 'application/json',
    'x-tos-caller': deps.fromSeat ?? 'ceo',
    'x-tos-caller-token': token,
  };
}

function baseUrl(deps: MeetingCliDeps): string {
  return (deps.baseUrl ?? process.env.THC_TCOS_BASE_URL ?? process.env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708').replace(/\/$/, '');   // §1625 双读窗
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

// ── CC-compatible ANSI token（§1476 渲染 UX 重做·§1501 theme 单源收敛·§1504 件三色族扩——
// 风格基准=r-ink-tui theme.ts token 对表映射（warning=yellow/success=green/error=red/
// info=cyan/dimText=gray/text=white），零依赖 ANSI 直出·本件=唯一 ANSI 字面定义位
// （TUI 面一律 import 消费——零第二色源·门判据①）──
export const C_YELLOW = '\x1b[33m';   // ● pending/运行态（CC toolUse token）
export const C_GREEN = '\x1b[32m';    // ● done/推进态（CC toolUseDone）
export const C_RED = '\x1b[31m';      // ● error（CC toolUseError）
export const C_DIM = '\x1b[2m';       // 往期/候命 dim（CC dimText）
export const C_GRAY = '\x1b[90m';     // 次要文本（CC secondaryText）
export const C_CYAN = '\x1b[36m';     // per-seat 色分族（§1504 件三·CC info 位扩展）
export const C_BLUE = '\x1b[34m';     // per-seat 色分族（§1504 件三·ANSI 标准位）
export const C_MAGENTA = '\x1b[35m';  // per-seat 色分族（§1504 件三·ANSI 标准位）
export const C_WHITE = '\x1b[37m';    // 正文主色（CC text token·§1504 件三质感全链）
export const C_CLEAREOL = '\x1b[K';   // 清行尾（chunk 活行 \r 重绘残尾清·0.9.19 流式面——活行长度缩退残尾照防）
export const C_RESET = '\x1b[0m';

/** per-seat 色分池（§1504 件三·名录驱动零硬编码——色值照 r-ink-tui theme 对表位+ANSI 标准位扩展·六色循环）。 */
export const SEAT_COLOR_POOL = [C_CYAN, C_GREEN, C_MAGENTA, C_YELLOW, C_BLUE, C_RED] as const;

/** seat→色稳定映射（§1504 件三·djb2 稳定散取模——同 seat 恒同色·零 seat 名字面语义硬编码）。 */
export function seatColor(seat: unknown): string {
  const s = String(seat ?? '');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (((h << 5) + h + s.charCodeAt(i)) >>> 0);
  return SEAT_COLOR_POOL[h % SEAT_COLOR_POOL.length]!;
}

/** journal 事件行（§1476 渲染 UX 重做·● 行流形——机制事件滤除返回 null：notify_leg 整型+failed 态+render_only 零出用户面·smoke kind 零出）。 */
export function renderJournalEvent(row: MessageRow, msgCard?: MessageRow): string | null {
  const event = String(row.event ?? '');
  const msgId = String(row.msg_id ?? '?');
  const ts = hhmm(row.ts);
  let detail: MessageRow = {};
  try { detail = JSON.parse(String(row.detail_json ?? '{}')) as MessageRow; } catch { /* detail 解析降级=raw 注 */ }
  // ②机制事件滤除（§1476 细则②·notify_leg=投递机制面/failed=机制失败态/render_only=零出用户面）
  if (event === 'notify_leg' || event === 'render_only') return null;
  if (String(detail.status ?? '') === 'failed') return null;
  if (event === 'receive') {
    // smoke 滤（§1475 件 c·探针信零出用户面·§1506 扩 kind∈{smoke,test}）
    if (isTestKind(detail.kind)) return null;
    if (msgCard) return renderMessages([msgCard]);
    return `● ${C_GRAY}${String(detail.from ?? '?')}→${String(detail.to ?? '?')}·${String(detail.kind ?? '')}·${ts}${C_RESET}`;
  }
  if (event === 'ruling') return `● ${C_GREEN}已裁 ${msgId}→${String(detail.decision ?? '?')}·${ts}${C_RESET}`;
  if (event.startsWith('advance:')) return `● ${C_GREEN}${msgId} 流转→${event.slice('advance:'.length)}·${ts}${C_RESET}`;
  return `· ${C_DIM}${event} ${msgId}·${ts}（未知型如实注）${C_RESET}`;
}

/** journal 尾段读形（§1476 渲染 UX 重做：● 行流+①msg_id 合并一行+②机制滤除+③时间分层（§1504 件二改铸=自然日界照 renderMessages 同判据）·方案 Z 两拍照守）。
 *  切片向（§1458 勘正形照守）：listLog=DESC 序（最新在前）取前 tail 条。 */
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
    // 方案 Z 二拍：messages 全量一拍拉（消息型行卡片化·拉败=降级摘要不阻）
    const mr = await callTos(deps, 'GET', '/v1/council/messages');
    const byId = new Map<string, MessageRow>();
    if (mr.exitCode === 0 && Array.isArray(mr.doc?.messages)) {
      for (const m of mr.doc!.messages as MessageRow[]) byId.set(String(m.msg_id ?? m.id ?? ''), m);
    }
    // ①msg_id 合并（同信多事件=单行·DESC 序首现=最新事件行）+②滤除+③时间分层（§1504 件二=自然日界·无时戳=活跃面照守）
    const seenIds = new Set<string>();
    const active: string[] = [];
    const past: string[] = [];
    const nowMs = Date.now();
    const nowDay = new Date(nowMs).toDateString();
    for (const row of rows) {
      const mid = String(row.msg_id ?? '');
      if (mid && seenIds.has(mid)) continue;   // 同信已显（最新行）——合并
      const line = renderJournalEvent(row, String(row.event ?? '') === 'receive' ? byId.get(mid) : undefined);
      if (line === null || line === '') continue;   // 机制/smoke 滤除（含标题滤空串行·不占合并位——同信后续事件行仍可显）
      if (mid) seenIds.add(mid);
      const t = Date.parse(String(row.ts ?? ''));
      const isToday = Number.isFinite(t) ? new Date(t).toDateString() === nowDay : true;
      (isToday ? active : past).push(line);
    }
    const head = `${C_GRAY}── 最高会议 journal（最近 ${rows.length} 事件·● 活跃/往期分层·tail ${tail} 缺省边界）──${C_RESET}`;
    if (rows.length === 0) return { text: `${head}\n（journal 空·0 条）`, failed: false };
    const parts: string[] = [head];
    if (active.length) parts.push(active.join('\n'));
    if (past.length) parts.push(`${C_DIM}── 往期（昨日及更早·${past.length} 条）──${C_RESET}\n${past.join('\n')}`);
    if (!active.length && !past.length) parts.push('（用户面零事件——机制面滤除后）');
    return { text: parts.join('\n'), failed: false };
  } catch {
    return { text: `── journal 尾段解析降级（原始读数）──\n${r.output}`, failed: false };
  }
}

/** 单动作分派（命令族 MVP·§1405 前提取名·§1426 回执视图化——raw JSON 不进用户面 debug 除外）。 */
async function dispatchAction(action: MeetingAction, deps: MeetingCliDeps): Promise<MeetingCliResult> {
  const from = deps.fromSeat ?? 'ceo';
  if (action.action === 'send') {
    // 0.9.39 P0 急修（CTO 裁形①·supreme-council.ts:301,333-334 checkStr(b.body,'body',8000) 必填契约照守）：
    // 恒发非空 body——`action.body ?? (action.objective ? action.objective : action.title)`（0.9.38 省略 body
    // 违约致自然语言发信被 server 拒 body_required 回归销）；双文渲染由 renderOne 剥首行（普通+re: 同构）承。
    const bodyText = action.body ?? (action.objective ? action.objective : action.title);
    const r = await callTos(deps, 'POST', '/v1/council/messages', {
      from_seat: from, to_seat: action.toSeat, kind: action.type,
      subject: action.title, body: bodyText,
      ...(action.objective ? { refs: { objective: action.objective } } : {}),
    });
    if (r.exitCode !== 0) return viewOfFailure(deps, r);
    const m = (r.doc?.message ?? {}) as MessageRow;
    // 0.9.40 DEM-039 自回显裁 b 形+预览兜底：即时回执与 renderMessages/renderNewRows 自消息完全同构；
    // wire payload（上行 POST /v1/council/messages）100% 零动，严守 0.9.39 body 必填契约与数据面全文落库。
    const receiptRow: MessageRow = {
      subject: action.title,
      to_seat: String(m.to_seat ?? action.toSeat),
      ...m,
      body: typeof m.body === 'string' && m.body.trim() ? m.body : bodyText,
    };
    return viewOf(deps, r, formatSelfMessageReceipt(receiptRow));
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
/** 缺省 alias 词汇表（§1489 件②·照缺省名录正形随改——运行时 TUI=members 端点缓存覆盖·词汇面=CPO 语义域零硬编码语义）。 */
export const DEFAULT_ALIAS_MAP = new Map<string, string>([
  ['cos', 'c-duty-cos'],
  ['coo', 'c-duty-coo'],
]);
/** 缺省在册席集（照缺省名录正形·运行时=members 端点缓存覆盖）。 */
export const DEFAULT_KNOWN_SEATS = new Set<string>(['ceo', 'c-duty-cos', 'c-duty-coo']);

/** REPL/TUI 输入三态映射（§1489 件②·①@alias 单发②裸词=进房广播 to=room③@未知名报错教名册——aliasMap/knownSeats 注入零硬编码）。 */
export function mapNaturalToAction(
  input: string,
  aliasMap: Map<string, string> = DEFAULT_ALIAS_MAP,
  knownSeats: Set<string> = DEFAULT_KNOWN_SEATS,
): MeetingParseResult {
  const t = input.trim();
  if (!t) return { ok: false, reason: 'empty input' };
  // 最小映射：/list=列表·「批」「准」起=裁决 pending 首封·@席名 起=点名单发·其余=裸词进房广播（to=room·缺省 m-cos 摘除 §1489）
  if (t === '/list') return parseMeetingArgs(['--list']);
  if (t.startsWith('批 ') || t.startsWith('准 ')) {
    const id = t.slice(2).trim();
    return parseMeetingArgs(['--ruling', id, '--decision', 'approve']);
  }
  const at = t.match(/^@(\S+)\s+(.+)/);   // MVP 单 @（只认首个·余文再含 @ 不展开）
  if (at) {
    const seat = resolveAtSeat(`@${at[1]}`, aliasMap, knownSeats);
    if (!seat.ok) return seat;
    return parseMeetingArgs(['--title', at[2]!.slice(0, 180), '--to', seat.seat]);
  }
  return parseMeetingArgs(['--title', t.slice(0, 180), '--to', 'room']);
}

// ── §1558 拍③流式 chunk 逐显渲染器形（chunk 源接线随 daemon chunk 推实装·渲染器形预铸白盒照守）──

/** 流式 chunk 状态（同 msg_id chunk 缓冲拼接——行内增长基元）。 */
export interface ChunkStreamState { msgId: string; buffer: string; from: string }

/** chunk 追加（同 msg_id 缓冲拼接·零重绘旧行基元——append-only 行内增长照守）。 */
export function chunkStreamAppend(state: ChunkStreamState, delta: string): ChunkStreamState {
  return { msgId: state.msgId, from: state.from, buffer: state.buffer + delta };
}

/** 活行指示形（\r 重绘消费面·零入史零落 seen/journal——流式活动指示照守。
 *  0.9.37：`·` 回形（chunk 流=回复文本流非工具动作——● 语义不适用·dim 流式指示照守）。 */
export function renderChunkLive(state: ChunkStreamState): string {
  return `${C_DIM}· daemon> ${state.buffer}${C_RESET}`;
}

/** 定稿形（chunk 终=stopReason 达→身份> 形 append-only 落史——活行零污染照守。
 *  §1660 0.9.31：buffer 过 renderMarkdownAnsi（定稿行渲染——daemon 长回复表格/加粗/代码块
 *  生效面照 BOD 派工锚·普通消息链 renderMessages 面同源零损）。
 *  0.9.36：卡形分行——`from>` 头行+正文块全缩进两空格（renderOne 同构）。
 *  0.9.37：● 前缀撤（消息流无工具动作语义·语义实锚回修——分行形照守）。 */
export function renderChunkFinal(state: ChunkStreamState): string {
  const card = renderMarkdownAnsi(state.buffer);
  const bodyBlock = card.split('\n').map((l) => (l === '' ? '' : '  ' + l)).join('\n');
  return `${seatColor(state.from)}${state.from}${C_RESET}>\n${bodyBlock}`;
}

// ── 0.9.31 工①：chunk 定稿行↔正式信双向去重对（refs 结构化对应·零启发式白盒形）──

/** 正式信引用键解析（refs_json wire 字符串或 refs 对象→reply_to·解析败=空串零去重照守——
 *  宁史行照渲染零丢行·feedAndCollect 正式信 refs={reply_to, via} 形实锚）。 */
export function finalRefOf(row: Record<string, unknown>): string {
  const refsRaw = row.refs_json ?? row.refs;
  try {
    const refs = typeof refsRaw === 'string'
      ? (JSON.parse(refsRaw) as Record<string, unknown>)
      : (refsRaw as Record<string, unknown> | null);
    return String(refs?.reply_to ?? '');
  } catch {
    return '';
  }
}

/** 定稿行已落对判定（finalByRef: Map<ref_msg_id, from_seat>——refs.reply_to+from_seat 双对
 *  才跳渲染：同 ref 异席零误跳·正式信到达消费面）。 */
export function skipMessageForFinal(row: Record<string, unknown>, finalByRef: ReadonlyMap<string, string>): boolean {
  const replyTo = finalRefOf(row);
  if (!replyTo) return false;
  return finalByRef.get(replyTo) === String(row.from_seat ?? '');
}

/** ws/poll 两渲染入口统一滤形（partition 白盒——双向零双行照守）：
 *  ①定稿行已落（finalByRef 命中）→seen 记账+消键+行滤出（跳渲染）；
 *  ②透传行（将渲染）带 reply_to→seenFinalByRef 记对（正式信已显·后续 done 零落定稿行——
 *  poll 拍恰在正式信广播后 done 收口前窄窗的反向双行防）；
 *  ③id 空/seen 已含行透传（renderNewRows 同判行为等价零双滤照守）。 */
export function partitionFinalRows(
  rows: Record<string, unknown>[],
  seen: Set<string>,
  finalByRef: Map<string, string>,
  seenFinalByRef: Map<string, string>,
): Record<string, unknown>[] {
  const kept: Record<string, unknown>[] = [];
  for (const m of rows) {
    const id = String(m.msg_id ?? m.id ?? '');
    if (!id || seen.has(id)) { kept.push(m); continue; }
    const replyTo = finalRefOf(m);
    if (skipMessageForFinal(m, finalByRef)) {
      seen.add(id);
      finalByRef.delete(replyTo);
      continue;
    }
    if (replyTo) seenFinalByRef.set(replyTo, id);
    kept.push(m);
  }
  return kept;
}

/** 软上限 FIFO 裁头（finalByRef/seenFinalByRef 共用——正式信永不到达/lost done 的键残留防·
 *  照 SEEN_PERSIST_MAX 族先例形）。 */
export function capRefMap(map: Map<string, string>, cap: number): void {
  while (map.size > cap) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}

// ── 工④：wss 建连工厂（undici 显式 dispatcher·A 案最后一块·CTO 主案 APPROVE 2027-01-02）──

/** wss CA 载入败显式错（fail-closed·tui connectWs catch 识别=停腿零重连照守）。 */
export class WssCaLoadError extends Error {
  constructor(path: string, cause: string) {
    super(`wss CA 载入失败（${path}）：${cause}——wss 腿 fail-closed 停（修路径后重连）`);
    this.name = 'WssCaLoadError';
  }
}

let wssNoCaWarned = false;   // 零配错信一次性 flag（重连循环防刷屏）

export interface MeetingWsCreateOpts {
  /** 自签 CA 证书文件路径（env THC_TUI_WSS_CA 消费·wss 面专用）。 */
  caPath?: string;
}

export interface MeetingWsCreateDeps {
  /** CA 读取注入缝（测试 mock·缺省 readFileSync）。 */
  caReader?: (path: string) => string;
  /** dispatcher 构造注入缝（测试 mock·断言 ca 透传面）。 */
  dispatcherFactory?: (caPem: string) => Dispatcher;
}

/** 会议室 ws/wss 建连工厂（工④·CTO 主案裁形）：
 *  ws://=内建 WebSocket 照役零动（8708 隧道面·0.9.28 换腿语义照守）；
 *  wss://+THC_TUI_WSS_CA=undici 显式 dispatcher（`Agent({connect:{ca,rejectUnauthorized:true}})`——
 *  校验照开·链+hostname 验证·NODE_TLS_REJECT_UNAUTHORIZED 不回退照 §1659 两裁）——根因=
 *  内建全局 WebSocket 构造零 dispatcher 透传（BOD 探针链实锚·undici 包版 WebSocket 支持 options）；
 *  wss:// 零 CA 配=内建默认链照真（自签必拒·错信可读化一次性提示）；
 *  CA 配置存在而载入败=WssCaLoadError throw（fail-closed 显性化·调用侧停腿零重连）。
 *  undici WebSocket=node 内建同源实现·on* 事件面同族（§1654 病线不触照守）。 */
export function createMeetingWebSocket(
  url: string,
  opts: MeetingWsCreateOpts = {},
  deps: MeetingWsCreateDeps = {},
): WebSocket {
  if (!url.startsWith('wss://')) return new WebSocket(url);   // ws:// 隧道面照役零动
  if (!opts.caPath || !opts.caPath.trim()) {
    if (!wssNoCaWarned) {
      console.error('[tcos] wss 面零 CA 配置（THC_TUI_WSS_CA 未设）——内建默认信任链·自签证书必拒（错信可读化注）');
      wssNoCaWarned = true;
    }
    return new WebSocket(url);
  }
  let caPem: string;
  try {
    caPem = deps.caReader ? deps.caReader(opts.caPath) : readFileSync(opts.caPath, 'utf-8');
  } catch (e) {
    throw new WssCaLoadError(opts.caPath, e instanceof Error ? e.message.slice(0, 120) : String(e));
  }
  const dispatcher = deps.dispatcherFactory
    ? deps.dispatcherFactory(caPem)
    : new Agent({ connect: { ca: [caPem], rejectUnauthorized: true } });
  // undici WebSocket 结构兼容全局形（onopen/onmessage/onerror/onclose+close·同源实现）——类型桥如实注
  return new UndiciWebSocket(url, { dispatcher }) as unknown as WebSocket;
}
