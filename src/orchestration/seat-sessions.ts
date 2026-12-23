// ── R 本地域席位常驻会话管理器（TOS M4.5·CEO 令 2026-12-12 02:33） ──
// bridge 把 `trirlc chat --headless`（自研 stream-json 常驻 CLI）作为常驻子进程
// 跑起来（claude agent sdk 方式自研形），替代 claude code 临时席接线：
//   - 名册：<dataDir>/seats-rlocal.json（缺省自动落 14 席：r-cos + 13 席）
//   - 生命周期：懒拉起（首次 deliver 时 spawn）·崩溃后下次 deliver 自动 --resume 重连
//     （非 fork=续写原盘档·会话历史 agent-core session-history JSONL）
//   - 协议：stdin user 信封 → stdout system/init·assistant·result（非 JSON 行容忍跳过）
//   - 回执：result 行的 result 字段=本回合 reply（assistant 最终文本）
// B4·BN1（2026-12-13 TOS-b4 派工）：会话可靠性四件——①sessionId 落盘续档（T-01）
// ②单飞闸 seat_busy（T-02·管理器层第二道·CLI 内层 busy 拒为第一道）③waiter 绑定本轮
// （T-03·广播形退役）④超时 interrupt→宽限→kill 硬清（T-04）。
// v1 范围外：主动健康巡检（等 TOS watcher）。

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { parseSeatUpstreamFrame, buildUserEnvelope, buildInterruptEnvelope } from '../contracts/seat-contract.js';
import { MessageJournalIndex } from '../contracts/message-journal.js';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { SessionHistoryStore } from '@tricompany/agent-core';
import { SeatSessionStore, type SessionMeta, type SessionModelProfile } from './seat-session-store.js';

export interface SeatDefinition {
  seat: string;
  agent: string;
  model?: string;
  /** 席级工作目录覆盖（CEO 22:47 定谳·per-seat cwd 可设置）：seats-rlocal.json 配置面
   * 可编辑；缺省走域默认根（TRILC_PROJECT_ROOT）——优先级链 def.cwd ?? 域根 ?? daemon cwd。 */
  cwd?: string;
  /** TD-005 写面白名单（per-seat 卡片配置面·与 cwd 同族）：Write/Edit 允许写入的
   * 路径域根；缺省 → env TRILC_SEAT_WRITE_ALLOWLIST → 未配置=fail-closed 受控拒写。 */
  writeAllowlist?: string[];
  /** TD-005 允许工具集（per-seat 卡片配置面）：仅注册所列工具；缺省 →
   * env TRILC_SEAT_ALLOWED_TOOLS → 未配置=全工具照旧。 */
  allowedTools?: string[];
}

export interface SeatRuntimeState {
  seat: string;
  agent: string;
  status: 'running' | 'stopped';
  pid?: number;
  sessionId?: string;
  startedAt?: string;
  lastReplyAt?: string;
  restarts: number;
  lastError?: string;
  // ── A1 会话字段组投影（CTO 定形卷 fbb354db5 §二·真源=SeatSessionStore 单向投影禁回写）──
  configVersion?: string;
  modelProfile?: SessionModelProfile;
  turnBoundaryAt?: string;
}

/** attach 消息来源：daemon=holder/TOS 投递；tui=本 TUI；system=席回复/系统事件。 */
export type SeatOrigin = 'daemon' | 'tui' | 'system';

/** 中间过程态（B10 四点修②）：协议流 type=assistant 中间 content/tool_use 事件透传形。
 * 瞬态不落 sidecar（emitSeatEvent 只持久化 type='message'），attach 重开不回放。 */
export interface SeatProgressInfo {
  kind: 'text_delta' | 'tool_call' | 'tool_result';
  /** text_delta：增量文本段（CLI stream_event 行）。 */
  delta?: string;
  /** tool_call：工具名。 */
  name?: string;
  /** tool_call 参数摘要 / tool_result 内容摘要（daemon 侧已截断）。 */
  summary?: string;
  /** tool_result 错误标。 */
  isError?: boolean;
  /** agent loop 回合计数（协议行自带 turn）。 */
  turn?: number;
}
export interface SeatStreamEvent {
  id: string;
  type: 'message' | 'session' | 'turn_end' | 'error' | 'progress';
  seat: string;
  at: string;
  origin: SeatOrigin;
  sessionId?: string;
  role?: 'user' | 'assistant' | 'system';
  content?: string;
  /** 席回复对应的输入来源；TUI 用以区分「回 holder」与「回我」。 */
  replyTo?: 'daemon' | 'tui';
  turnId?: string;
  /** P1.2 message journal：投递帧 message_id（全链审计键）。 */
  messageId?: string;
  ok?: boolean;
  error?: string;
  /** type='progress' 时的中间过程载荷。 */
  progress?: SeatProgressInfo;
}
export type SeatEventListener = (event: SeatStreamEvent) => void;

// B4·BN1（T-03 系防串轮/T-02 单飞）：waiter 绑定本轮形——任一时刻至多一轮 in-flight
// （busyTurn），waiter 持 turnId 且回复只 resolve 本轮 waiter（广播形退役=串轮结构性消除；
// CLI 内层 busy 拒已是第一道防线·管理器层单飞闸=第二道）。
export interface TurnWaiter {
  turnId: string;
  origin?: SeatOrigin;
  /** 本轮受理时刻（ISO）——seat_busy 排队观感读数源（B10 四点修③）。 */
  startedAt: string;
  resolve: (r: { ok: boolean; reply: string; sessionId?: string; error?: string }) => void;
  timer: NodeJS.Timeout;
  graceTimer?: NodeJS.Timeout;
  settled: boolean;
}

interface SeatProc {
  child: ChildProcessWithoutNullStreams;
  def: SeatDefinition;
  cwd: string;
  sessionId?: string;
  lastAssistant: string;
  lastReplyAt?: string;
  busyTurn: TurnWaiter | null;
  restarts: number;
  /** 本 daemon 生命周期内受理的回合序数（排队观感「在跑第 N 轮」读数源·③）。 */
  turnSeq: number;
  lastError?: string;
}

const DEFAULT_SEATS: SeatDefinition[] = [
  { seat: 'r-cos', agent: 'ceo-chief-of-staff' },
  { seat: 'r-cao', agent: 'chief-administrative-officer' },
  { seat: 'r-cfo', agent: 'chief-financial-officer' },
  { seat: 'r-cho', agent: 'chief-human-resources-officer' },
  { seat: 'r-cmo', agent: 'chief-marketing-officer' },
  { seat: 'r-coo', agent: 'chief-operating-officer' },
  { seat: 'r-cpo', agent: 'chief-product-officer' },
  { seat: 'r-cso', agent: 'customer-success-officer' },
  { seat: 'r-cto', agent: 'chief-technology-officer' },
  { seat: 'r-fsd', agent: 'full-stack-developer' },
  { seat: 'r-pm', agent: 'product-manager' },
  { seat: 'r-rdt', agent: 'rd-trainer' },
  { seat: 'r-sde', agent: 'senior-deployment-engineer' },
  { seat: 'r-ste', agent: 'senior-test-engineer' },
];

function distDir(): string {
  // dist/orchestration/seat-sessions.js → dist/（cli.js 所在层）
  return join(dirname(fileURLToPath(import.meta.url)), '..');
}

function dataDir(): string {
  return process.env.TRILC_DATA_DIR ?? join(process.env.LOCALAPPDATA ?? '/tmp', 'trirlc');
}

function rosterPath(): string {
  return join(dataDir(), 'seats-rlocal.json');
}

// ── B4·BN1①（T-01）：sessionId 落盘续档——daemon 崩溃/重启后 resume 断档防线。
// proc.sessionId 纯内存态的缺陷=重启后 Map 清零→deliver 拿不到 resumeId→--resume 缺席
// 新开会话（历史断档）。落盘形=<dataDir>/daemon/seat-sessions.json {seat: sessionId}；
// 写=init 行到时持久化；读=deliver 拉起时回读。读写全程 try/catch 零阻断（坏档=退化
// 现役形新开会话·不拖垮 deliver）。
function sessionStorePath(): string {
  return join(dataDir(), 'daemon', 'seat-sessions.json');
}

export function loadSessionStore(): Record<string, string> {
  try {
    const doc = JSON.parse(readFileSync(sessionStorePath(), 'utf-8')) as Record<string, string>;
    return doc && typeof doc === 'object' ? doc : {};
  } catch { return {}; }
}

export function persistSessionId(seat: string, sessionId: string): void {
  try {
    const store = loadSessionStore();
    if (store[seat] === sessionId) return;
    store[seat] = sessionId;
    mkdirSync(dirname(sessionStorePath()), { recursive: true });
    writeFileSync(sessionStorePath(), JSON.stringify(store, null, 2) + '\n', 'utf-8');
  } catch { /* 落盘面零阻断（T-01 防线尽力形·失败=退化内存态） */ }
}

function loadRoster(): SeatDefinition[] {
  const p = rosterPath();
  if (existsSync(p)) {
    try {
      const doc = JSON.parse(readFileSync(p, 'utf-8')) as { seats?: SeatDefinition[] };
      if (Array.isArray(doc.seats) && doc.seats.length > 0) return doc.seats;
    } catch { /* fallthrough → rewrite default */ }
  }
  // 显式 utf-8（CTO 2026-12-23 RLC 编码双点修①：含中文文案的落盘面一律显式 encoding）
  writeFileSync(p, JSON.stringify({ version: 1, description: 'R 本地域 14 席名册（trirlc chat 常驻形·M4.5）', seats: DEFAULT_SEATS }, null, 2) + '\n', 'utf-8');
  return DEFAULT_SEATS;
}

// ── B10 四点修④(b)（CEO 22:47 定谳补笔并入）：席 cwd 优先级链 ──
// headless 席 cwd 不得落宿主共享域（C:\Users\jedih 实锚=M 面转录/ListAgents 串域根因）。
// 链形=席级显式配置 ?? 域默认根（TRILC_PROJECT_ROOT）?? daemon cwd——per-seat 可设置
// （seats-rlocal.json 配置面），域默认根兜底，代码零硬编码单一根。
export function seatDomainCwd(def: Pick<SeatDefinition, 'seat' | 'cwd'>): string {
  if (def.cwd && def.cwd.trim()) return def.cwd;
  return process.env.TRILC_PROJECT_ROOT ?? process.cwd();
}

export class SeatSessionManager {
  private procs = new Map<string, SeatProc>();
  /** P1.2 message journal index（幂等查重+jsonl 落盘·v1 卷定形 ts/from/to/summary/message_id/outcome）。 */
  private journal = new MessageJournalIndex(dataDir());
  private rosterCache: SeatDefinition[] | null = null;
  private subscribers = new Map<string, Set<SeatEventListener>>();
  // ── A1 会话表（CTO 定形卷 fbb354db5·单飞锁照用不引第二把锁 §五）──
  /** 会话表唯一态面（字段组 {sessionId, configVersion, modelProfile, turnBoundaryAt}·
   * 内存态不落盘本体·transcript 归 SessionHistoryStore 两分）。 */
  readonly sessionStore = new SeatSessionStore();
  /** A3① 段接线位：daemon configVersion 供给器（增补十六 D2·key-cache sha256[:16] 非密字段）。
   * 缺省未接线=轮界不进入比较不翻转（保护形）。 */
  configVersionProvider?: () => string | undefined;
  /** 增补十九接线位：席级 profile 解析器（席级叠加·试点 openai）。
   * 缺省未接线=版本差时保留旧 profile（refreshed:false）。 */
  profileResolver?: (seat: string, def: SeatDefinition) => SessionModelProfile | undefined;

  /** A1 块②轮界检查（turn runner 薄钩·定形卷 §四）：deliver 真受理点调用（journal 幂等
   * 查重之后=重投不算轮界·单飞拒路径不触）。检查自身失败不阻断投递主链。 */
  private runTurnBoundaryCheck(seat: string, proc: SeatProc): void {
    try {
      this.sessionStore.checkTurnBoundary(seat, {
        sessionId: proc.sessionId,
        daemonConfigVersion: this.configVersionProvider?.(),
        resolveProfile: this.profileResolver ? () => this.profileResolver!(seat, proc.def) : undefined,
      });
    } catch { /* 轮界检查失败不阻断 deliver（会话主链零染·同钩子纪律） */ }
  }

  roster(): SeatDefinition[] {
    if (!this.rosterCache) this.rosterCache = loadRoster();
    return this.rosterCache;
  }

  /** attach 订阅：listener 异常隔离，取消订阅只断前端绝不影响 daemon 持有进程。 */
  subscribe(seat: string, listener: SeatEventListener): () => void {
    if (!this.roster().some((d) => d.seat === seat)) throw new Error(`seat_not_found:${seat}`);
    const set = this.subscribers.get(seat) ?? new Set<SeatEventListener>();
    set.add(listener);
    this.subscribers.set(seat, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.subscribers.delete(seat);
    };
  }

  private emitSeatEvent(seat: string, input: Omit<SeatStreamEvent, 'id' | 'seat' | 'at'>): SeatStreamEvent {
    const event: SeatStreamEvent = { ...input, id: randomUUID(), seat, at: new Date().toISOString() };
    // origin sidecar 只补「谁发起/回谁」元数据；会话正本仍在 agent-core transcript。
    if (event.type === 'message' && event.sessionId) {
      try {
        const dir = join(dataDir(), 'daemon');
        mkdirSync(dir, { recursive: true });
        appendFileSync(join(dir, `seat-${seat}-attach.jsonl`), JSON.stringify(event) + '\n', 'utf-8');
      } catch { /* 元数据落盘失败不阻断常驻席 */ }
    }
    for (const listener of this.subscribers.get(seat) ?? []) {
      try { listener(event); } catch { /* 单个前端断开不得影响其他订阅者/席进程 */ }
    }
    return event;
  }

  /** attach 历史：agent-core transcript 为正本，origin sidecar 按 role+content 顺序叠加。 */
  transcript(seat: string, limit = 200): { sessionId?: string; messages: SeatStreamEvent[] } {
    const proc = this.procs.get(seat);
    const sessionId = proc?.sessionId ?? loadSessionStore()[seat];
    if (!sessionId) return { sessionId, messages: [] };
    const cwd = proc?.cwd ?? process.env.TRILC_PROJECT_ROOT ?? process.cwd();
    const originEvents: SeatStreamEvent[] = [];
    try {
      const raw = readFileSync(join(dataDir(), 'daemon', `seat-${seat}-attach.jsonl`), 'utf-8');
      for (const line of raw.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const event = JSON.parse(line) as SeatStreamEvent;
          if (event.type === 'message' && event.sessionId === sessionId) originEvents.push(event);
        } catch { /* 容忍撕裂尾行/旧坏行，继续其他元数据 */ }
      }
    } catch { /* 无 sidecar=旧会话，走 canonical 默认来源 */ }
    let canonical: Array<{ role: string; content: string }> = [];
    try {
      const store = new SessionHistoryStore(join(dataDir(), 'projects'), 'trirlc-0.9.1');
      canonical = store.load(sessionId, cwd).messages
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m) => ({ role: m.role, content: m.content }));
    } catch { /* transcript 不可读时退化 sidecar */ }
    const bounded = Math.max(1, Math.min(500, Math.floor(limit) || 200));
    if (canonical.length === 0) return { sessionId, messages: originEvents.slice(-bounded) };
    let originCursor = 0;
    const takeOrigin = (role: string, content: string): SeatStreamEvent | undefined => {
      for (let i = originCursor; i < originEvents.length; i++) {
        const candidate = originEvents[i]!;
        if (candidate.role === role && candidate.content === content) {
          originCursor = i + 1;
          return candidate;
        }
      }
      return undefined;
    };
    const messages = canonical.map((message, index) => {
      const role = message.role as 'user' | 'assistant';
      const matched = takeOrigin(role, message.content);
      if (matched) return { ...matched, content: message.content };
      return {
        id: `history-${sessionId}-${index}`,
        type: 'message' as const,
        seat,
        at: '',
        origin: role === 'user' ? 'daemon' as const : 'system' as const,
        role,
        content: message.content,
        sessionId,
        ...(role === 'assistant' ? { replyTo: 'daemon' as const } : {}),
      };
    });
    return { sessionId, messages: messages.slice(-bounded) };
  }

  state(): SeatRuntimeState[] {
    return this.roster().map((def) => {
      const p = this.procs.get(def.seat);
      const meta: SessionMeta | undefined = this.sessionStore.get(def.seat);
      const sessionFields = {
        ...(meta?.configVersion !== undefined ? { configVersion: meta.configVersion } : {}),
        ...(meta?.modelProfile !== undefined ? { modelProfile: meta.modelProfile } : {}),
        ...(meta?.turnBoundaryAt !== undefined ? { turnBoundaryAt: meta.turnBoundaryAt } : {}),
      };
      if (!p || p.child.exitCode !== null || p.child.killed) {
        return {
          seat: def.seat, agent: def.agent, status: 'stopped' as const,
          sessionId: p?.sessionId ?? meta?.sessionId,
          restarts: p?.restarts ?? 0, lastError: p?.lastError,
          ...sessionFields,
        };
      }
      return {
        seat: def.seat,
        agent: def.agent,
        status: 'running' as const,
        pid: p.child.pid,
        sessionId: p.sessionId,
        startedAt: new Date((p.child as unknown as { startedAtMs?: number }).startedAtMs ?? Date.now()).toISOString(),
        lastReplyAt: p.lastReplyAt,
        restarts: p.restarts,
        lastError: p.lastError,
        ...sessionFields,
      };
    });
  }

  /** seat_busy 排队观感读数（B10 四点修③）：在途轮受理时刻+回合序数；空闲=null。 */
  busyInfo(seat: string): { busyTurnSeq: number; busyStartedAt: string } | null {
    const proc = this.procs.get(seat);
    if (!proc?.busyTurn) return null;
    return { busyTurnSeq: proc.turnSeq, busyStartedAt: proc.busyTurn.startedAt };
  }

  /** 冷启动修(b)（CEO 2026-12-15 00:08 实测令）：attach 侧懒拉起——照 deliver 同构
   * （proc 缺席/已死→spawnSeat，resumeId=内存态优先·落盘档兜底）。幂等：已 running 零动作。
   * 名册无此席=throw seat_not_found（attach WS 侧转 4004）。 */
  ignite(seat: string): void {
    const def = this.roster().find((d) => d.seat === seat);
    if (!def) throw new Error(`seat_not_found:${seat}`);
    const existing = this.procs.get(seat);
    if (existing && existing.child.exitCode === null && !existing.child.killed) return;
    this.spawnSeat(def, existing?.sessionId ?? loadSessionStore()[seat]);
  }

  /** ④(b) 域认知注入文案：daemon 按现役名册生成，经 spawn env 下发 CLI 追加系统提示。
   * CLI 不自行编造域事实（名册真源=本管理器 roster）。 */
  private domainNote(def: SeatDefinition): string {
    const roster = this.roster();
    const seats = roster.map((d) => d.seat).join(' / ');
    return [
      `你是 ${def.seat}（R 面本地域·TriRLC 域常驻席，agent=${def.agent}）。`,
      `本域名册（${roster.length} 席）= ${seats}；这是你的同僚面，对外自称一律用 ${def.seat}，不用任何 m- 系名。`,
      `工具面若出现 m- 系（M 面服务域）或其他域席名册，那是他域视图，不是你的同僚面，勿对应其中任何一席。`,
    ].join('\n');
  }

  private handleProtocolLine(def: SeatDefinition, proc: SeatProc, line: string): void {
    const t = line.trim();
    if (!t) return;
    // 协议行落 seat 日志（与 stderr 同卷·可见跟窗/诊断面消费）
    try {
      const logDir = join(dataDir(), 'daemon');
      mkdirSync(logDir, { recursive: true });
      appendFileSync(join(logDir, `seat-${def.seat}.log`), `[proto] ${t}\n`, { encoding: 'utf-8' });
    } catch { /* 日志面零阻断 */ }
    // ── P1.1 seat contract 正形（DEM-055 批 1·工单 APPROVE）：帧解析抽 contract 模块 ──
    // 行为零变：非 JSON/空行噪声容忍跳过；未知帧 schema 拒（fail-closed reason 在
    // parseSeatUpstreamFrame·本层静默跳过与现役一致，reason 面供后续观测窗用）。
    const parsed = parseSeatUpstreamFrame(t);
    if (!parsed.ok) return;
    const obj = parsed.frame as unknown as Record<string, unknown>;
    if (obj.type === 'system' && parsed.frame.type === 'system') {
      proc.sessionId = parsed.frame.session_id;
      persistSessionId(def.seat, parsed.frame.session_id); // BN1①：sessionId 落盘续档
      // A1：会话锚落定即同步会话表（store.sessionId=resume 锚读面同源·A4 钩按 sessionId
      // 注册须在会话建立后立即可查——不等下一轮轮界）。
      const existingMeta = this.sessionStore.get(def.seat);
      this.sessionStore.set(def.seat, { ...(existingMeta ?? {}), sessionId: parsed.frame.session_id });
      this.emitSeatEvent(def.seat, { type: 'session', origin: 'system', role: 'system', sessionId: parsed.frame.session_id });
      return;
    }
    if (parsed.frame.type === 'assistant') {
      const text = parsed.frame.message.content;
      if (text.trim()) {
        proc.lastAssistant = text;
        const replyTo = proc.busyTurn?.origin === 'tui' ? 'tui' as const : 'daemon' as const;
        this.emitSeatEvent(def.seat, {
          type: 'message', origin: 'system', role: 'assistant', content: text,
          sessionId: proc.sessionId, replyTo, turnId: proc.busyTurn?.turnId,
        });
      }
      return;
    }
    // ── B10 四点修②：中间过程态透传 ──
    // CLI 协议流已有三路中间事件（chat-headless writeOut）：stream_event=token 增量、
    // tool_call/tool_result=工具行——旧形全部丢弃=投递后只等终态「像死机」根因。
    // progress 瞬态不落 sidecar（只 fanout 在线订阅者），attach 重开不回放。
    if (parsed.frame.type === 'stream_event') {
      this.emitSeatEvent(def.seat, {
        type: 'progress', origin: 'system', role: 'assistant',
        sessionId: proc.sessionId, turnId: proc.busyTurn?.turnId,
        progress: {
          kind: 'text_delta', delta: parsed.frame.delta,
          ...(typeof parsed.frame.turn === 'number' ? { turn: parsed.frame.turn } : {}),
        },
      });
      return;
    }
    if (parsed.frame.type === 'tool_call') {
      this.emitSeatEvent(def.seat, {
        type: 'progress', origin: 'system', role: 'assistant',
        sessionId: proc.sessionId, turnId: proc.busyTurn?.turnId,
        progress: {
          kind: 'tool_call',
          name: parsed.frame.name,
          summary: typeof parsed.frame.arguments === 'string' ? parsed.frame.arguments.slice(0, 200) : undefined,
          ...(typeof parsed.frame.turn === 'number' ? { turn: parsed.frame.turn } : {}),
        },
      });
      return;
    }
    if (parsed.frame.type === 'tool_result') {
      this.emitSeatEvent(def.seat, {
        type: 'progress', origin: 'system', role: 'assistant',
        sessionId: proc.sessionId, turnId: proc.busyTurn?.turnId,
        progress: {
          kind: 'tool_result', isError: parsed.frame.is_error === true,
          summary: typeof parsed.frame.content === 'string' ? parsed.frame.content.slice(0, 200) : undefined,
          ...(typeof parsed.frame.turn === 'number' ? { turn: parsed.frame.turn } : {}),
        },
      });
      return;
    }
    if (parsed.frame.type === 'result') {
      const reply = typeof parsed.frame.result === 'string' ? parsed.frame.result : proc.lastAssistant;
      const isError = parsed.frame.is_error === true;
      const errDetail = (typeof parsed.frame.error === 'string' && parsed.frame.error) || (isError ? proc.lastError : undefined);
      const replyTo = proc.busyTurn?.origin === 'tui' ? 'tui' as const : 'daemon' as const;
      const turnId = proc.busyTurn?.turnId;
      if (!proc.lastAssistant.trim() && reply.trim()) {
        this.emitSeatEvent(def.seat, {
          type: 'message', origin: 'system', role: 'assistant', content: reply,
          sessionId: proc.sessionId, replyTo, turnId,
        });
      }
      proc.lastReplyAt = new Date().toISOString();
      this.emitSeatEvent(def.seat, {
        type: 'turn_end', origin: 'system', role: 'system', ok: !isError,
        sessionId: proc.sessionId, replyTo, turnId,
        ...(isError ? { error: errDetail ?? reply ?? 'turn failed' } : {}),
      });
      settleTurn(proc, { ok: !isError, reply, sessionId: proc.sessionId, error: isError ? (errDetail ?? reply ?? 'turn failed') : undefined });
    }
  }

  /** ④(b) 历史档迁移垫片：cwd 域投影换根后，uuid 唯一档若在旧 slug 目录而新 slug 缺档
   * 则搬档续链——否则 resolveResume 命中旧档、新写入落新档=同 sessionId 双档劈叉。
   * uuid 全域唯一，跨 slug 同名不可能；迁移失败不阻断拉起（resume 全域扫描本就可读，
   * 仅写入劈叉风险，记日志诊断）。 */
  private migrateSeatHistory(resumeId: string, newCwd: string): void {
    try {
      const projectsRoot = join(dataDir(), 'projects');
      if (!existsSync(projectsRoot)) return;
      const target = new SessionHistoryStore(projectsRoot, 'trirlc-0.9.1').sessionPath(resumeId, newCwd);
      if (existsSync(target)) return;
      for (const slug of readdirSync(projectsRoot)) {
        const candidate = join(projectsRoot, slug, `${resumeId}.jsonl`);
        if (!existsSync(candidate) || candidate === target) continue;
        mkdirSync(dirname(target), { recursive: true });
        renameSync(candidate, target);
        try {
          const logDir = join(dataDir(), 'daemon');
          mkdirSync(logDir, { recursive: true });
          appendFileSync(join(logDir, 'seat-migrate.log'), `[migrate] ${resumeId} ${slug} → moved at ${new Date().toISOString()}\n`, 'utf-8');
        } catch { /* 日志面零阻断 */ }
        return;
      }
    } catch { /* 迁移失败不阻断常驻席拉起 */ }
  }

  private spawnSeat(def: SeatDefinition, resumeId?: string): SeatProc {
    const args = [
      join(distDir(), 'cli.js'),
      'chat', '--headless',
      '--agent', def.agent,
      '-n', def.seat,
      '--timeout-ms', '300000',
    ];
    if (def.model) args.push('--model', def.model);
    if (resumeId) args.push('--resume', resumeId); // 非 fork=续写原盘档
    const cwd = seatDomainCwd(def);
    if (resumeId) this.migrateSeatHistory(resumeId, cwd);
    // ④(b)：cwd 域投影 + 子 env 显式钉 TRILC_PROJECT_ROOT（CLI 内部解析同值同源）+
    // TRILC_SEAT_DOMAIN_NOTE 域认知注入（CLI 追加系统提示，CLI 不自造域事实）+
    // TRILC_SEAT_NAME 席身份（TD-005 工具面策略解析键——与 -n 同值双锚）。
    const childEnv = {
      ...process.env,
      TRILC_PROJECT_ROOT: cwd,
      TRILC_SEAT_DOMAIN_NOTE: this.domainNote(def),
      TRILC_SEAT_NAME: def.seat,
    };
    const child = spawn(process.execPath, args, {
      cwd,
      env: childEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    }) as ChildProcessWithoutNullStreams;
    const proc: SeatProc = { child, def, cwd, sessionId: resumeId, lastAssistant: '', busyTurn: null, restarts: resumeId ? 1 : 0, turnSeq: 0 };
    (child as unknown as { startedAtMs?: number }).startedAtMs = Date.now();
    try {
      const logDir = join(dataDir(), 'daemon');
      mkdirSync(logDir, { recursive: true });
      appendFileSync(join(logDir, `seat-${def.seat}.log`), `[lifecycle] spawn pid=${child.pid} resume=${resumeId ?? '(new)'} at ${new Date().toISOString()}\n`, { encoding: 'utf-8' });
    } catch { /* 日志面零阻断 */ }
    const rl = createInterface({ input: child.stdout, terminal: false });
    rl.on('line', (line) => this.handleProtocolLine(def, proc, line));
    child.stderr.on('data', (buf: Buffer) => {
      proc.lastError = ((proc.lastError ?? '') + buf.toString('utf-8')).slice(-8192);
      try {
        const logDir = join(dataDir(), 'daemon');
        mkdirSync(logDir, { recursive: true });
        appendFileSync(join(logDir, `seat-${def.seat}.log`), buf.toString('utf-8'), { encoding: 'utf-8' });
      } catch { /* 日志面零阻断 */ }
    });
    child.on('exit', () => {
      try {
        const logDir = join(dataDir(), 'daemon');
        appendFileSync(join(logDir, `seat-${def.seat}.log`), `[lifecycle] exit at ${new Date().toISOString()}\n`, { encoding: 'utf-8' });
      } catch { /* 日志面零阻断 */ }
      settleTurn(proc, { ok: false, reply: '', sessionId: proc.sessionId, error: `seat ${def.seat} process exited` });
      this.emitSeatEvent(def.seat, {
        type: 'error', origin: 'system', role: 'system', sessionId: proc.sessionId,
        error: `seat ${def.seat} process exited`,
      });
      // 归属判（冷启动修竞态补）：仅当 Map 仍持本 proc 才删——旧席迟到 exit 事件
      // 不得误删 ignite/deliver 刚换上的新 proc（否则新席被幽灵删除=状态闪 stopped）。
      // 懒重连语义不变：下次 deliver/attach 时 --resume 重拉（sessionId 已落盘·续档不丢）。
      if (this.procs.get(def.seat) === proc) this.procs.delete(def.seat);
    });
    this.procs.set(def.seat, proc);
    return proc;
  }

  /** 投递一回合（懒拉起·单飞闸·超时 interrupt→kill 梯）。 */
  async deliver(seat: string, message: string, timeoutMs = 300_000, origin: SeatOrigin = 'daemon', messageIdArg?: string): Promise<{ ok: boolean; reply: string; sessionId?: string; error?: string }> {
    const def = this.roster().find((d) => d.seat === seat);
    if (!def) return { ok: false, reply: '', error: `seat_not_found:${seat}` };
    // BN1①（T-01）：崩溃重连 resumeId=内存态优先·落盘档兜底——懒拉起逻辑收敛 ignite
    // （冷启动修(b) attach 侧同构复用）
    this.ignite(seat);
    let proc = this.procs.get(seat)!;
    // BN1②（T-02）：单飞闸——在途轮未结清=显式拒（不排队不写 stdin；CLI 内层 busy 拒
    // 是第一道防线·此处管理器层拒=第二道·双层）。并发第二请求即回 seat_busy。
    if (proc.busyTurn) {
      return { ok: false, reply: '', sessionId: proc.sessionId, error: `seat_busy:${seat}` };
    }
    proc.lastAssistant = '';
    const turnId = randomUUID();
    proc.turnSeq += 1; // ③：受理即计数（busyInfo「在跑第 N 轮」读数源）
    // ── P1.2 message journal（DEM-055 批 1·v1 卷定形）：message_id 全链+幂等双投抑制 ──
    // 调用方可显式传 messageId（HTTP 端点链）——缺省本进程生成；重投同 id=抑制（不写 stdin）。
    const messageId = messageIdArg ?? randomUUID();
    if (this.journal.has(messageId)) {
      this.journal.record(dataDir(), { from: origin, to: seat, summary: message.slice(0, 120), message_id: messageId, outcome: 'duplicate_suppressed' });
      return { ok: false, reply: '', sessionId: proc.sessionId, error: `duplicate_message_id:${messageId}` };
    }
    // ── A1 轮界检查点（定形卷 fbb354db5 §三·轮界快照）：过幂等查重=真受理新轮——
    // 此处一次 configVersion 内存比较（供给器缺省未接线=零行为）；轮内恒定由结构保证
    // （本检查点为本 store 唯一调用入口·轮中无被动触发）。重投不算轮界（查重已前置）。
    this.runTurnBoundaryCheck(seat, proc);
    // P1.1 seat contract：下行 user envelope 经 contract 构造（schema 正形·1.1.0 增 message_id 全链）
    const envelope = buildUserEnvelope(message, proc.sessionId ?? '', messageId);
    this.journal.record(dataDir(), { from: origin, to: seat, summary: message.slice(0, 120), message_id: messageId, outcome: 'delivered' });
    return await new Promise((resolve) => {
      const waiter: TurnWaiter = { turnId, origin, startedAt: new Date().toISOString(), resolve, timer: undefined as unknown as NodeJS.Timeout, settled: false };
      waiter.timer = setTimeout(() => onTurnTimeout(proc!, waiter, timeoutMs), timeoutMs);
      proc.busyTurn = waiter; // BN1③（T-03）：本轮唯一绑定
      // 显式字节形（CTO 2026-12-23 RLC 编码双点修①：stdin 传递链禁依赖默认编码——UTF-8 字节直写）
      proc.child.stdin.write(Buffer.from(envelope, 'utf-8'));
      this.emitSeatEvent(seat, {
        type: 'message', origin, role: 'user', content: message,
        sessionId: proc.sessionId, turnId, messageId,
      } as SeatStreamEvent);
    });
  }

  /** 停某席（优雅：stdin end → CLI 自退）。 */
  stop(seat: string): void {
    const p = this.procs.get(seat);
    if (!p) return;
    try { p.child.stdin.end(); } catch { /* already closed */ }
    setTimeout(() => { try { p.child.kill(); } catch { /* gone */ } }, 5000);
  }
}

// ── B4·BN1③/T-03：本轮唯一 waiter 结清（幂等·清 timer/grace·释放 busyTurn）。
// 无 busyTurn 时的迟到 result（旧轮残响/CLI 主动 error）=无主→忽略不广播（串轮防线）。
export type TurnResult = { ok: boolean; reply: string; sessionId?: string; error?: string };
export function settleTurn(proc: SeatProc, result: TurnResult): void {
  const w = proc.busyTurn;
  if (!w || w.settled) return;
  w.settled = true;
  clearTimeout(w.timer);
  if (w.graceTimer) clearTimeout(w.graceTimer);
  proc.busyTurn = null;
  w.resolve(result);
}

// ── B4·BN1④/T-04：超时 interrupt→宽限→kill 硬清梯。
// 1) timer 到→stdin 写 interrupt 帧（CLI turnAbortRef.abort()·control_response success 回）
// 2) 宽限窗 5s：interrupt 后 CLI 不保证回 result（abort 直退形）——仍 in-flight=kill 进程
//    （卡死会话硬清·exit handler 兜底续档懒重连）+waiter 显式结清（不依赖 exit 时序）。
const INTERRUPT_GRACE_MS = 5_000;
export function onTurnTimeout(proc: SeatProc, waiter: TurnWaiter, timeoutMs: number, graceMs: number = INTERRUPT_GRACE_MS): void {
  if (proc.busyTurn !== waiter || waiter.settled) return;
  try {
    proc.child.stdin.write(Buffer.from(buildInterruptEnvelope(waiter.turnId), 'utf-8'));
  } catch { /* stdin 已闭→宽限 kill 兜底 */ }
  waiter.graceTimer = setTimeout(() => {
    if (proc.busyTurn !== waiter || waiter.settled) return;
    try { proc.child.kill(); } catch { /* gone */ }
    settleTurn(proc, { ok: false, reply: '', sessionId: proc.sessionId, error: `seat_interrupt_timeout_killed:${proc.def.seat} (turn exceeded ${timeoutMs}ms+${INTERRUPT_GRACE_MS}ms grace)` });
  }, graceMs);
}

let _instance: SeatSessionManager | null = null;
export function getSeatSessionManager(): SeatSessionManager {
  if (!_instance) _instance = new SeatSessionManager();
  return _instance;
}

export function newSeatSessionId(): string {
  return randomUUID();
}
