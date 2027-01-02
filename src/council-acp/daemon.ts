// ── council-acp 守护壳（§1530·双席两连接+council 轮询+应答回收）──
// 形=独立守护件（CTO 两面认裁·TriRLC src/council-acp/·构建产物落河源装设=SDE 排程面）——
// 零触 TCOS server 现役链·独立进程持席 fd（断管孤转态=server 内嵌形复发风险位·独立进程隔离正解）。
// 链路：council messages 轮询（to∈{room,自己} ∧ from∈名录·filterGroupView 同族+kind 双滤——
// 0.9.10/0.9.12 件面同族）→seen 去重→acp prompt 喂入河源席（COUNCIL_SEAT_BINDING 映射·身份/
// 实体两层分立：council 应答 from=c-duty-cos 身份·执行实体=r-duty-cos 河源 DS 值班席）→
// agent_message_chunk 拼接→POST /v1/council/messages 回收（from=c-duty-xxx·to='room'·
// kind='chat'——0.9.6 群聊协议照守）。
// 守护生命周期：断线重连+指数退避（兜底三律 env 配置化·零码内硬编码）。
// 测试面：runCouncilPollOnce 单拍纯函数族（轮询/滤/喂/回收四段注入缝）——白盒三族照 §1530。
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { AcpClient, parseSeatBinding, type SeatBinding, type FeedMessage } from './acp-client.js';
import { DEFAULT_KNOWN_SEATS } from '../cli/thc-meeting.js';

/** chunk 事件载荷（流式增量面·0.9.19 回收链接线——seat=回收席·ref_msg_id=原信 id·seq=增量序·done=收口标）。 */
export interface CouncilChunkPayload {
  seat: string;
  ref_msg_id: string;
  delta: string;
  seq: number;
  done: boolean;
}

/** 守护配置（env 形·零硬编码照守——缺省保守小值·显式恒覆盖·非法落缺省）。 */
export interface CouncilAcpConfig {
  /** council API base（缺省 http://127.0.0.1:8708——河源视角=TCOS 调度位（时名 TOS·12-24 正名）·SDE 部署面注入）。 */
  baseUrl: string;
  /** council 双头 token（CFO/部署面注入·值面零进包零进 log——D-46 照守）。 */
  token: string;
  /** 调用席身份（轮询 x-tos-caller 头·缺省 c-duty-cos）。 */
  callerSeat: string;
  /** 本守护喂入的 council 身份（from=回收 POST 面·缺省 c-duty-cos）。 */
  feedSeat: string;
  /** council 身份→(profile, cwd/session) 两元映射（§1558 件一·COUNCIL_SEAT_BINDING 拆形）。 */
  seatBinding: Map<string, SeatBinding>;
  /** dsh 可执行路径（spawn 对端·缺省 'dsh'——河源装设位 SDE 注入）。 */
  dshBin: string;
  /** dsh 会话工作区（session resume cwd 面·缺省段自持零传=空）。 */
  dshCwd: string;
  /** council 轮询间隔 ms（缺省 5000·下限 1s 防打爆——兜底三律）。 */
  pollMs: number;
  /** 重连退避基值 ms（缺省 2000·指数倍增封顶 60s）。 */
  retryMs: number;
  /** caller 键名面（TCOS_CALLER_TOKENS JSON env 键名集——席名白名单扩面·token 值面零消费零进 log D-46 照守）。 */
  callerSeatNames: Set<string>;
}

/** caller 键名面解析（TCOS_CALLER_TOKENS JSON 形 keys()——0.9.13 件一·563b 零应答根因销证：
 *  knownSeats 白名单简形缺 TCOS 席名（时名 TOS）（m-cos 等）→席信零入喂面→零应答——键名面注入销证。
 *  值面零消费零进 log（D-46）·非法 JSON 零炸降级（缺省名录兜底照守）。 */
export function parseCallerSeatNames(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    return new Set(Object.keys(obj).filter((k) => typeof obj[k] === 'string' && (obj[k] as string).length > 0));
  } catch {
    return new Set();
  }
}

/** pid 锁守卫（0.9.19 双实例并发排清码面化——同 feedSeat 活 pid 锁在=第二实例拒起（部署面双拉防线）；
 *  死 pid/锁缺=接管写锁；clear=清锁（幂等·只清自己 pid 面）。白盒注入缝=lockPath/pidAlive。 */
export function acquireDaemonPidLock(cfg: CouncilAcpConfig, deps: CouncilAcpDeps = {}, log: (s: string) => void): { ok: boolean; clear(): void } {  const lockFile = deps.lockPath ?? path.join(os.tmpdir(), `council-acp-${cfg.feedSeat}.lock`);
  const pidAlive = deps.pidAlive ?? ((pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } });
  try {
    const oldPid = Number(fs.readFileSync(lockFile, 'utf8').trim());
    if (Number.isFinite(oldPid) && oldPid > 0 && oldPid !== process.pid && pidAlive(oldPid)) {
      log(`〔council-acp〕双实例并发拒起（feedSeat=${cfg.feedSeat}·活 pid=${oldPid} 锁在 ${lockFile}）——本实例退出（单实例正形·排清部署面）`);
      return { ok: false, clear: (): void => { /* 拒起面零锁零清 */ } };
    }
  } catch { /* 锁缺=首启正形 */ }
  fs.writeFileSync(lockFile, String(process.pid));
  const clear = (): void => { try { if (fs.readFileSync(lockFile, 'utf8').trim() === String(process.pid)) fs.unlinkSync(lockFile); } catch { /* 已清照守 */ } };
  return { ok: true, clear };
}

/** 喂入串行链工厂（0.9.19 治本②基元——poll/ws 双通道共链·链内串行=进程内单 in-flight，
 *  ACP per-session 单请求拒/挂挤占根因销证。白盒直测形：并发深度恒 ≤1 断言面。 */
export function createFeedChain(): <T>(task: () => Promise<T>) => Promise<T> {
  let chain: Promise<void> = Promise.resolve();
  return <T,>(task: () => Promise<T>): Promise<T> => {
    const p = chain.then(task);
    chain = p.then(() => undefined, () => undefined);
    return p;
  };
}

/** env 解析（兜底三律形）。 */
export function resolveCouncilAcpConfig(env: NodeJS.ProcessEnv = process.env): CouncilAcpConfig {
  const pollRaw = Number(env.TCOS_COUNCIL_ACP_POLL_MS ?? 5000);
  const retryRaw = Number(env.TCOS_COUNCIL_ACP_RETRY_MS ?? 2000);
  return {
    baseUrl: env.THC_TCOS_BASE_URL ?? env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708',   // §1625 修形：双读窗（新键恒覆盖·旧键兜底零硬切）
    token: env.THC_TCOS_TOKEN ?? env.THC_TOS_TOKEN ?? '',   // §1625 修形：双读窗（401 改半边根因勘正面·旧 env 位机兼容）
    callerSeat: env.TCOS_COUNCIL_ACP_CALLER ?? 'c-duty-cos',
    feedSeat: env.TCOS_COUNCIL_ACP_FEED_SEAT ?? 'c-duty-cos',
    seatBinding: parseSeatBinding(env.COUNCIL_SEAT_BINDING),
    dshBin: env.TCOS_COUNCIL_ACP_DSH_BIN ?? 'dsh',
    dshCwd: env.TCOS_COUNCIL_ACP_DSH_CWD ?? '',
    pollMs: Number.isFinite(pollRaw) && pollRaw >= 1000 ? pollRaw : 5000,
    retryMs: Number.isFinite(retryRaw) && retryRaw >= 500 ? retryRaw : 2000,
    callerSeatNames: parseCallerSeatNames(env.TCOS_CALLER_TOKENS),
  };
}

export interface CouncilAcpDeps {
  fetchFn?: typeof fetch;
  /** ACP client 工厂注入缝（白盒连接态机案·缺省真 AcpClient）。 */
  clientFactory?: (cfg: CouncilAcpConfig, dshSession: string) => AcpClientLike;
  log?: (s: string) => void;
  /** chunk 事件注入缝（白盒流式面案·缺省=POST /v1/council/chunk fire-and-forget——失败零阻主链照守）。 */
  chunkPost?: (payload: CouncilChunkPayload) => void;
  /** 席位活动注入缝（§1617 件三·缺省=POST /v1/council/activity fire-and-forget 即焚——失败零阻主链照守）。 */
  activityPost?: (payload: CouncilActivityPayload) => void;
  /** seen 持久化路径注入缝（§1622 急修 A·缺省 os.tmpdir()/council-acp-<feedSeat>-seen.json）。 */
  seenPath?: string;
  /** pid 锁文件路径注入缝（白盒双实例案·缺省 os.tmpdir()/council-acp-<feedSeat>.lock）。 */
  lockPath?: string;
  /** pid 存活断言注入缝（白盒双实例案·缺省 process.kill(pid,0) 探活）。 */
  pidAlive?: (pid: number) => boolean;
  /** 0.9.44 三层硬断路器共享上下文注入缝（ws 与 poll 双入口共用同一闸链与同一熔断器实例）。 */
  gateCtx?: FeedGateContext;
}

// ── 0.9.44 P0 三层硬断路器（CTO 20:52 急件裁形·§1789 §1611 环病活体复发根治）──

export const DEFAULT_DUTY_SEATS: ReadonlyArray<string> = [
  'c-duty-cos', 'c-duty-coo', 'c-duty-cto',
  'm-duty-cos', 'm-duty-coo',
  'r-duty-cos', 'r-duty-coo',
];
const DUTY_SEAT_PATTERN = /^(c|m|r)-duty-/i;

export const DEFAULT_FEED_MAX_PER_MIN = 6;
export const DEFAULT_CIRCUIT_COOLDOWN_MS = 300_000;   // 5min
export const CIRCUIT_WINDOW_MS = 60_000;              // 60s 滑窗

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 硬闸 A①：判定是否自动值席（兜底三律：COUNCIL_DUTY_SEATS 逗号串可覆；未配/全空段=缺省七席 ∪ /^(c|m|r)-duty-/；
 *  人席 ceo/m-cos/m-cto 等恒 false）。 */
export function isDutySeat(
  seat: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const s = seat.trim();
  if (!s) return false;
  const raw = (env.COUNCIL_DUTY_SEATS ?? '').trim();
  if (raw) {
    const configured = raw.split(',').map((x) => x.trim()).filter(Boolean);
    if (configured.length > 0) {
      return configured.includes(s) || DUTY_SEAT_PATTERN.test(s);
    }
  }
  return DEFAULT_DUTY_SEATS.includes(s) || DUTY_SEAT_PATTERN.test(s);
}

/** 硬闸 A②：严格词边界匹配 `@${feedSeat}`（防 `@c-duty-cos` 误伤 `@c-duty-cos-v2` 前缀）。 */
export function isExplicitlyMentioned(subject: string, feedSeat: string): boolean {
  const target = feedSeat.trim();
  if (!subject || !target) return false;
  const re = new RegExp(`@${escapeRegExp(target)}(?![A-Za-z0-9_-])`);
  return re.test(subject);
}

/** 硬闸 A③：值席↔值席 `re:` 互答硬闸判定（非显式 `@${feedSeat}` 点名一律拒喂）。 */
export function isDutyCrossReplyBlocked(
  fromSeat: string,
  feedSeat: string,
  subject: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isDutySeat(fromSeat, env)
    && isDutySeat(feedSeat, env)
    && /^re[:：]/i.test(subject.trim())
    && !isExplicitlyMentioned(subject, feedSeat);
}

export interface CircuitBreakerConfig {
  maxPerMin: number;
  cooldownMs: number;
}

/** 硬闸 B 配置解析（兜底三律：COUNCIL_ACP_FEED_MAX_PER_MIN 缺省 6 + COUNCIL_ACP_CIRCUIT_COOLDOWN_MS 缺省 300_000）。 */
export function resolveCircuitBreakerConfig(
  env: Record<string, string | undefined> = process.env,
): CircuitBreakerConfig {
  const maxRaw = Number(env.COUNCIL_ACP_FEED_MAX_PER_MIN);
  const maxPerMin = Number.isFinite(maxRaw) && maxRaw >= 1 ? Math.floor(maxRaw) : DEFAULT_FEED_MAX_PER_MIN;
  const cdRaw = Number(env.COUNCIL_ACP_CIRCUIT_COOLDOWN_MS);
  const cooldownMs = Number.isFinite(cdRaw) && cdRaw >= 1000 ? Math.floor(cdRaw) : DEFAULT_CIRCUIT_COOLDOWN_MS;
  return { maxPerMin, cooldownMs };
}

export interface CircuitAcquireResult {
  allowed: boolean;
  reason: 'ok' | 'half_open_recovered' | 'rate_limit_tripped' | 'circuit_cooldown';
  count: number;
  limit: number;
  cooldownUntil?: number;
  justTripped?: boolean;
}

/** 硬闸 B：进程内 60s 滑窗频控硬熔断器（ws 与 poll 双入口共用唯一实例，零漏网）。 */
export class SlidingWindowCircuitBreaker {
  readonly maxPerMin: number;
  readonly cooldownMs: number;
  private readonly nowFn: () => number;
  private timestamps: number[] = [];
  private cooldownUntil = 0;

  constructor(opts: Partial<CircuitBreakerConfig> & { nowFn?: () => number } = {}) {
    this.maxPerMin = opts.maxPerMin !== undefined && Number.isFinite(opts.maxPerMin) && opts.maxPerMin >= 1
      ? Math.floor(opts.maxPerMin)
      : DEFAULT_FEED_MAX_PER_MIN;
    this.cooldownMs = opts.cooldownMs !== undefined && Number.isFinite(opts.cooldownMs) && opts.cooldownMs >= 1000
      ? Math.floor(opts.cooldownMs)
      : DEFAULT_CIRCUIT_COOLDOWN_MS;
    this.nowFn = opts.nowFn ?? (() => Date.now());
  }

  tryAcquire(nowMs?: number): CircuitAcquireResult {
    const t = nowMs ?? this.nowFn();
    // 清理 60s 滑窗外记录
    while (this.timestamps.length > 0 && t - this.timestamps[0]! >= CIRCUIT_WINDOW_MS) {
      this.timestamps.shift();
    }
    if (this.cooldownUntil > 0) {
      if (t < this.cooldownUntil) {
        return {
          allowed: false,
          reason: 'circuit_cooldown',
          count: this.timestamps.length,
          limit: this.maxPerMin,
          cooldownUntil: this.cooldownUntil,
          justTripped: false,
        };
      }
      // 冷却期满：半开恢复并计本次为窗口首条
      this.cooldownUntil = 0;
      this.timestamps = [t];
      return {
        allowed: true,
        reason: 'half_open_recovered',
        count: 1,
        limit: this.maxPerMin,
        justTripped: false,
      };
    }
    if (this.timestamps.length >= this.maxPerMin) {
      // 达上限（如 6/min 后的第 7 次）：硬熔断并进入冷却期
      this.cooldownUntil = t + this.cooldownMs;
      return {
        allowed: false,
        reason: 'rate_limit_tripped',
        count: this.timestamps.length,
        limit: this.maxPerMin,
        cooldownUntil: this.cooldownUntil,
        justTripped: true,
      };
    }
    this.timestamps.push(t);
    return {
      allowed: true,
      reason: 'ok',
      count: this.timestamps.length,
      limit: this.maxPerMin,
      justTripped: false,
    };
  }

  snapshot(nowMs?: number): { count: number; limit: number; open: boolean; cooldownUntil: number } {
    const t = nowMs ?? this.nowFn();
    return {
      count: this.timestamps.filter((ts) => t - ts < CIRCUIT_WINDOW_MS).length,
      limit: this.maxPerMin,
      open: this.cooldownUntil > t,
      cooldownUntil: this.cooldownUntil,
    };
  }
}

/** ws 与 poll 双入口共享的统一闸链上下文（startCouncilAcpDaemon 建唯一实例）。 */
export interface FeedGateContext {
  subjectMap: Map<string, string>;
  /** 同原信 refId 下已见值席 re: 消息 id 集（refId → Set<msgId>，防星形互答 >2）。 */
  dutyRepliesByRef: Map<string, Set<string>>;
  circuitBreaker: SlidingWindowCircuitBreaker;
  env?: Record<string, string | undefined>;
  nowFn?: () => number;
  log?: (s: string) => void;
}

export function createFeedGateContext(opts: {
  env?: Record<string, string | undefined>;
  nowFn?: () => number;
  log?: (s: string) => void;
  circuitBreaker?: SlidingWindowCircuitBreaker;
} = {}): FeedGateContext {
  const env = opts.env ?? process.env;
  const cbCfg = resolveCircuitBreakerConfig(env);
  return {
    subjectMap: new Map<string, string>(),
    dutyRepliesByRef: new Map<string, Set<string>>(),
    circuitBreaker: opts.circuitBreaker ?? new SlidingWindowCircuitBreaker({ ...cbCfg, nowFn: opts.nowFn }),
    env,
    nowFn: opts.nowFn,
    log: opts.log,
  };
}

/** 从 refs_json / refs 对象或 subject `#id` 提取原信 refId（refs.reply_to 优先）。 */
export function extractRefId(subject: string, refsRaw?: unknown): string {
  if (refsRaw !== undefined && refsRaw !== null) {
    try {
      const parsed = typeof refsRaw === 'string'
        ? (JSON.parse(refsRaw) as Record<string, unknown>)
        : (refsRaw as Record<string, unknown>);
      const rt = String(parsed?.reply_to ?? '').trim();
      if (rt) return rt;
    } catch { /* 解析败回落 subject 抽 #id */ }
  }
  const m = /#(\S+)/.exec(subject);
  return m ? m[1]!.trim() : '';
}

/** 补盲④（CTO 0.9.44 并窗裁形）：静默回收判定（空/空白 + NO_REPLY/[NO_REPLY] 哨兵 + 严格单行 ≤80 字纯括号静默旁白兜底）。
 *  严防误杀正常多行或长带括号正文，命中返回 true → feedAndCollect 零 POST /v1/council/messages 且 emit done（与 0.9.43 TUI ○ 无回复契合）。 */
const SILENT_PAREN_CUE_RE = /静默|旁观|不进房|不回复|不回执|不发信|零进房|零房内发信|不发房内|无动作|无需回复|零应答|不复执|NO_REPLY/i;
const STRIP_OUTER_PUNCT_RE = /^[\s\-—–·•"'`【】[\]()（）.,，。!！:：]+|[\s\-—–·•"'`【】[\]()（）.,，。!！:：]+$/g;

export function isSilentReply(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  const stripped = trimmed.replace(STRIP_OUTER_PUNCT_RE, '').trim();
  if (/^(?:\[?NO_REPLY\]?)$/i.test(stripped)) return true;
  // 严格单行纯括号静默旁白兜底：仅 1 行 + 长度 <= 80 字 + 首尾成对 （...）/(...)/【...】 + 含静默词 + 无问号/代码块/表格
  if (trimmed.includes('\n') || trimmed.includes('\r')) return false;
  if (trimmed.length > 80) return false;
  const wrapped = (trimmed.startsWith('（') && trimmed.endsWith('）'))
    || (trimmed.startsWith('(') && trimmed.endsWith(')'))
    || (trimmed.startsWith('【') && trimmed.endsWith('】'));
  if (!wrapped) return false;
  if (trimmed.includes('?') || trimmed.includes('？')) return false;
  if (trimmed.includes('```') || /\|.+\|/.test(trimmed)) return false;
  return SILENT_PAREN_CUE_RE.test(trimmed);
}

/** 构造 knownSeats 集（ws 与 poll 双入口同构，补盲⑤）。 */
export function buildKnownSeats(cfg: CouncilAcpConfig): Set<string> {
  return new Set<string>([
    'room',
    ...DEFAULT_KNOWN_SEATS,
    cfg.callerSeat,
    ...cfg.seatBinding.keys(),
    ...cfg.callerSeatNames,
  ]);
}

/** ACP client 最小面（白盒桩形——真形=AcpClient）。 */
/** 席位活动载荷（§1617 件三 DEM-062·相位级简述——实时广播即焚零落库）。 */
export interface CouncilActivityPayload {
  seat: string;
  phase: 'thinking' | 'tool_use';
  summary: string;
}

export interface AcpClientLike {
  connect(sessionName: string): Promise<string>;
  prompt(msg: FeedMessage, onChunk?: (delta: string) => void, onActivity?: (info: { phase: 'thinking' | 'tool_use'; summary: string }) => void): Promise<{ sessionId: string; text: string; stopReason: string }>;
  close(): Promise<void>;
}

/** council headers（双头鉴权照守·0.9.6 形）。 */
function councilHeaders(cfg: CouncilAcpConfig): Record<string, string> {
  return { 'content-type': 'application/json', 'x-tos-caller': cfg.callerSeat, 'x-tos-caller-token': cfg.token };
}

/** 群聊滤面（0.9.10 filterGroupView 同族+kind 双滤——本席=caller 收信+room·from∈名录形）。 */
export function filterFeedView(rows: Record<string, unknown>[], caller: string, knownSeats: ReadonlySet<string>): Record<string, unknown>[] {
  return rows.filter((r) => {
    const to = String(r.to_seat ?? '');
    const from = String(r.from_seat ?? '');
    const kind = String(r.kind ?? '');
    if (kind === 'smoke' || kind === 'test') return false;   // kind 双滤（0.9.12 同族）
    const subj = String(r.subject ?? '');
    if (subj.includes('SMOKE TEST')) return false;           // smoke 标题滤（0.9.5 线同族）
    return (to === 'room' || to === caller) && knownSeats.has(from);
  });
}

/** chunk 事件 POST 内建形（POST /v1/council/chunk——fire-and-forget 零阻主链·失败零重试零阻·流式增量=体验面正式信照役）。 */
function postChunk(cfg: CouncilAcpConfig, doFetch: typeof fetch, payload: CouncilChunkPayload): void {
  const base = cfg.baseUrl.replace(/\/$/, '');
  void doFetch(`${base}/v1/council/chunk`, {
    method: 'POST',
    headers: councilHeaders(cfg),
    body: JSON.stringify(payload),
  }).catch(() => { /* chunk 面=体验增量·失败零阻（正式信回收照役零依赖） */ });
}

/** 席位活动 POST 内建形（§1617 件三 DEM-062·POST /v1/council/activity——fire-and-forget 即焚·
 *  失败零阻主链·零落库零重试——等待期可视面非可靠传输面）。 */
function postActivity(cfg: CouncilAcpConfig, doFetch: typeof fetch, payload: CouncilActivityPayload): void {
  const base = cfg.baseUrl.replace(/\/$/, '');
  void doFetch(`${base}/v1/council/activity`, {
    method: 'POST',
    headers: councilHeaders(cfg),
    body: JSON.stringify(payload),
  }).catch(() => { /* activity 面=即焚体验增量·失败零阻（零重试零落库照令） */ });
}

/** 单信喂入+回收（poll/ws 双通道共用形·0.9.19 抽取统一——prompt(onChunk→chunk 逐段 POST)→游标上报→
 *  空应答零回收+done 收口→正式信回收+done 收口。返回回收成数（1=回收·0=空应答/拒）。 */
export async function feedAndCollect(
  cfg: CouncilAcpConfig,
  client: AcpClientLike,
  msg: FeedMessage,
  deps: CouncilAcpDeps = {},
): Promise<number> {
  const doFetch = deps.fetchFn ?? fetch;
  const base = cfg.baseUrl.replace(/\/$/, '');
  const emit = (payload: CouncilChunkPayload): void => {
    if (deps.chunkPost) deps.chunkPost(payload);
    else postChunk(cfg, doFetch, payload);
  };
  const emitActivity = (payload: CouncilActivityPayload): void => {
    if (deps.activityPost) deps.activityPost(payload);
    else postActivity(cfg, doFetch, payload);
  };
  let seq = 0;
  const reply = await client.prompt(msg, (delta) => {
    seq += 1;
    emit({ seat: cfg.feedSeat, ref_msg_id: msg.msgId, delta, seq, done: false });
  }, (info) => {
    // §1617 件三（DEM-062）：席位活动相位级上报（等待期可视·即焚零落库·失败零阻）
    emitActivity({ seat: cfg.feedSeat, phase: info.phase, summary: info.summary });
  });
  // §1537 件二：喂入成功=技术到达——游标上报（fire-and-forget 零阻主链·已读≠已办零考核挂钩）
  void doFetch(`${base}/v1/council/read-cursor`, {
    method: 'POST',
    headers: councilHeaders(cfg),
    body: JSON.stringify({ last_received: msg.msgId }),
  }).catch(() => { /* 上报败=下拍再报·零阻 */ });
  if (isSilentReply(reply.text)) {
    // 补盲④：空应答 / NO_REPLY 哨兵 / 严格单行 <=80 字纯括号静默旁白均零 POST（与 0.9.43 TUI ○ 无回复契合）
    emit({ seat: cfg.feedSeat, ref_msg_id: msg.msgId, delta: '', seq, done: true });
    return 0;
  }
  const resp = await doFetch(`${base}/v1/council/messages`, {
    method: 'POST',
    headers: councilHeaders(cfg),
    body: JSON.stringify({
      from_seat: cfg.feedSeat,
      to_seat: 'room',
      kind: 'chat',
      subject: `re: @${msg.from} #${msg.msgId}`.slice(0, 120),   // §1550 件③：引用行记号（暗色降档消费面·re: 前缀自标识）
      body: reply.text,
      refs: { reply_to: msg.msgId, via: 'council-acp' },
    }),
  });
  emit({ seat: cfg.feedSeat, ref_msg_id: msg.msgId, delta: '', seq, done: true });   // 收口标（TUI Live→Final 替换面）
  if (resp.ok) return 1;
  deps.log?.(`回收拒（${resp.status}）——msg ${msg.msgId} 应答 ${reply.text.length} 字未进房（下拍零重试·seen 已记）`);
  return 0;
}

/** 单拍轮询（拉新→滤→seen 去重→喂入席→应答回收——纯注入缝白盒主案·feedOne 注入缝=喂入串行链接线形·缺省内建直喂）。 */
/** seen 持久化基元（§1622 急修 A·红检面——落盘 JSON restart 载入·增量基线恢复·cap FIFO 防无限涨）。
 *  非法/缺文件=零载零炸降级·超限=旧头裁尾留（新件保留）。 */
export const SEEN_PERSIST_MAX = 4000;

export function loadSeen(seenPath: string): Set<string> {
  try {
    const arr = JSON.parse(fs.readFileSync(seenPath, 'utf8')) as unknown;
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x): x is string => typeof x === 'string').slice(-SEEN_PERSIST_MAX));
  } catch { return new Set(); }
}

export function persistSeen(seen: Set<string>, seenPath: string): void {
  try { fs.writeFileSync(seenPath, JSON.stringify([...seen].slice(-SEEN_PERSIST_MAX))); } catch { /* 落盘败零阻主链（bootAt 窗双保险照守） */ }
}

/** §1622 续 0.9.24 修形① + 0.9.44 硬闸 C① 放宽：识别任意 `^re[:：]`（不限 `@x #id`），
 *  沿 `#id`（首跳兼容 refs_json.reply_to）溯 subjectMap 计 re: 层数；visited 环防。 */
export function reChainDepth(
  subject: string,
  subjectMap: ReadonlyMap<string, string>,
  refsRaw?: unknown,
): number {
  let depth = 0;
  let cur = subject.trim();
  const visited = new Set<string>();
  while (/^re[:：]/i.test(cur) && depth <= 3) {
    depth += 1;
    const ref = extractRefId(cur, depth === 1 ? refsRaw : undefined);
    if (!ref || visited.has(ref)) break;   // 无 #id 或谱环堵
    visited.add(ref);
    const next = subjectMap.get(ref);
    if (next === undefined) break;   // 谱缺=链计止（单件自足面）
    cur = next;
  }
  return depth;
}

// 硬闸 C②：剥离否定短语（「无需回复」「不用处理」「不必执行」「静默处理」「零应答」等），防令形动词子串误伤把宣言件当新指令放行
const NEGATED_ORDER_PHRASE_RE =
  /(?:(?:无需|不用|不必|毋须|无须|不再|不需|不要|禁止|禁|零)(?:再)?|静默)(?:回复|回执|确认|应答|处理|执行|处置|办理|进房|发信|动作|旁观|维持)/g;

/** §1622 续 0.9.24 修形② + 0.9.44 硬闸 C②：宣言件判定（先剥离否定短语再判令形动词，防「无需回复/不用处理」自杀放行）。 */
export function isProclamation(subject: string, body: string): boolean {
  const text = `${subject}\n${body ?? ''}`;
  const keywords = ['零动作', '留档', '已阅', '收执不复执', '不回执', '不复执', '零应答', '纯确认', '静默旁观', '静默处理'];
  if (!keywords.some((k) => text.includes(k))) return false;
  if (text.includes('?') || text.includes('？')) return false;
  const scrubbed = text.replace(NEGATED_ORDER_PHRASE_RE, '');
  const orderWords = ['请', '办', '催', '回复', '执行', '处置', '处理'];
  if (orderWords.some((k) => scrubbed.includes(k))) return false;
  return true;
}

export interface FeedCandidate {
  id: string;
  fromSeat: string;
  toSeat: string;
  subject: string;
  body: string;
  refsRaw?: unknown;
  createdAt?: string;
}

export type FeedAdmitDecision =
  | { admit: true }
  | {
      admit: false;
      reason:
        | 'skip_seen_or_self'
        | 'before_boot'
        | 'not_addressed'
        | 'duty_cross_reply_blocked'
        | 're_chain_too_deep'
        | 'ref_duty_reply_limit'
        | 'proclamation'
        | 'circuit_tripped'
        | 'circuit_cooldown';
      recordSeen: boolean;
    };

/** 统一准入闸链（ws 与 poll 双入口共用同一闸链与同一熔断器实例——零漏网）。 */
export function evaluateFeedAdmission(
  cand: FeedCandidate,
  cfg: CouncilAcpConfig,
  seen: ReadonlySet<string>,
  bootAt: string | undefined,
  gateCtx: FeedGateContext,
): FeedAdmitDecision {
  const id = cand.id.trim();
  if (!id || seen.has(id) || cand.fromSeat === cfg.feedSeat) {
    return { admit: false, reason: 'skip_seen_or_self', recordSeen: false };
  }
  if (bootAt && cand.createdAt && cand.createdAt <= bootAt) {
    return { admit: false, reason: 'before_boot', recordSeen: false };
  }
  // ws 与 poll 定向准入同构：只收 room 广播或明确发给本席的定向件（堵死 ws 漏滤导致跨席抢答定向探针）
  if (cand.toSeat && cand.toSeat !== 'room' && cand.toSeat !== cfg.feedSeat) {
    return { admit: false, reason: 'not_addressed', recordSeen: false };
  }
  const env = gateCtx.env ?? process.env;
  const subj = cand.subject;
  // 谱积累（双入口共享：subjectMap + 同原信值席 re: 集）
  if (id && subj) gateCtx.subjectMap.set(id, subj);
  const isRe = /^re[:：]/i.test(subj.trim());
  const fromIsDuty = isDutySeat(cand.fromSeat, env);
  const refId = isRe ? extractRefId(subj, cand.refsRaw) : '';
  if (id && refId && fromIsDuty) {
    let set = gateCtx.dutyRepliesByRef.get(refId);
    if (!set) {
      set = new Set<string>();
      gateCtx.dutyRepliesByRef.set(refId, set);
    }
    set.add(id);
  }
  // 硬闸 A：值席↔值席 re: 互答硬闸（非显式 @${feedSeat} 点名一律拒喂并落 seen）
  if (isDutyCrossReplyBlocked(cand.fromSeat, cfg.feedSeat, subj, env)) {
    gateCtx.log?.(`〔council-acp〕硬闸 A 拒喂（值席 re: 互答）: seat=${cfg.feedSeat} from=${cand.fromSeat} msg=${id}`);
    return { admit: false, reason: 'duty_cross_reply_blocked', recordSeen: true };
  }
  // 老闸 C①a：re 链深 >2 拒喂（放宽识别任意 ^re[:：]；保持零 seen 记兼容 CA-K3）
  if (reChainDepth(subj, gateCtx.subjectMap, cand.refsRaw) > 2) {
    return { admit: false, reason: 're_chain_too_deep', recordSeen: false };
  }
  // 硬闸 C①b：同原信 ref_msg_id 值席 re: 计数上限 >2 拒喂（彻底堵死星形互答；人席零误伤）
  if (refId && fromIsDuty) {
    const peers = gateCtx.dutyRepliesByRef.get(refId);
    const othersCount = peers ? [...peers].filter((x) => x !== id).length : 0;
    if (othersCount >= 2) {
      gateCtx.log?.(`〔council-acp〕硬闸 C 拒喂（同原信值席 re: 超限）: seat=${cfg.feedSeat} from=${cand.fromSeat} ref=${refId} count=${othersCount + 1}`);
      return { admit: false, reason: 'ref_duty_reply_limit', recordSeen: true };
    }
  }
  // 硬闸 C②：宣言件零喂（已剥离否定短语防「无需回复/不用处理」误放行）
  if (isProclamation(subj, cand.body)) {
    return { admit: false, reason: 'proclamation', recordSeen: true };
  }
  // 硬闸 B：进程内 60s 滑窗频控硬熔断（ws 与 poll 共用同一实例；D-46 日志零敏感值）
  const cb = gateCtx.circuitBreaker.tryAcquire(gateCtx.nowFn?.());
  if (!cb.allowed) {
    const untilIso = cb.cooldownUntil ? new Date(cb.cooldownUntil).toISOString() : '?';
    if (cb.justTripped) {
      gateCtx.log?.(`〔council-acp〕硬闸 B 熔断触发（60s 喂入超限）: seat=${cfg.feedSeat} count=${cb.count}/${cb.limit} cooldownUntil=${untilIso}`);
    } else {
      gateCtx.log?.(`〔council-acp〕硬闸 B 冷却拒喂: seat=${cfg.feedSeat} count=${cb.count}/${cb.limit} cooldownUntil=${untilIso}`);
    }
    return { admit: false, reason: cb.justTripped ? 'circuit_tripped' : 'circuit_cooldown', recordSeen: true };
  }
  return { admit: true };
}

/** ws 通道单条事件统一准入入口（补盲⑤：先走 filterFeedView 定向过滤，再走与 poll 共享的同一 gateCtx 与熔断器实例）。 */
export function handleCouncilWsMessage(
  ev: { type?: string; message?: Record<string, unknown> },
  cfg: CouncilAcpConfig,
  seen: Set<string>,
  bootAt: string | undefined,
  gateCtx: FeedGateContext,
  feedOne: (msg: FeedMessage) => Promise<number>,
  persistSeenNow: () => void,
  knownSeats: ReadonlySet<string> = buildKnownSeats(cfg),
): { admitted: boolean; reason: string } {
  if (ev.type !== 'council_message' || !ev.message) return { admitted: false, reason: 'non_message' };
  const m = ev.message;
  const id = String(m.msg_id ?? m.id ?? '');
  // 补盲⑤（CTO 0.9.44 并窗）：ws.onmessage 补走 filterFeedView 定向过滤——非本席定向私信/smoke/未知发件人直接记 seen 零喂入
  if (filterFeedView([m], cfg.feedSeat, knownSeats).length === 0) {
    if (id && !seen.has(id)) {
      seen.add(id);
      persistSeenNow();
    }
    return { admitted: false, reason: 'filtered_by_feed_view' };
  }
  const cand: FeedCandidate = {
    id,
    fromSeat: String(m.from_seat ?? ''),
    toSeat: String(m.to_seat ?? ''),
    subject: String(m.subject ?? ''),
    body: m.body === undefined || m.body === null ? '' : String(m.body),
    refsRaw: m.refs_json ?? m.refs,
    createdAt: m.created_at ? String(m.created_at) : undefined,
  };
  const decision = evaluateFeedAdmission(cand, cfg, seen, bootAt, gateCtx);
  if (!decision.admit) {
    if (decision.recordSeen && cand.id) {
      seen.add(cand.id);
      persistSeenNow();
    }
    return { admitted: false, reason: decision.reason };
  }
  seen.add(cand.id);
  persistSeenNow();
  void feedOne({
    msgId: cand.id,
    from: cand.fromSeat || '?',
    to: cand.toSeat || '?',
    subject: cand.subject,
    body: m.body === undefined || m.body === null ? undefined : String(m.body),
  }).catch((e: unknown) => gateCtx.log?.(`〔council-acp〕ws 喂入败: ${e instanceof Error ? e.message : 'Error'}`));
  return { admitted: true, reason: 'admitted' };
}

export async function runCouncilPollOnce(
  cfg: CouncilAcpConfig,
  client: AcpClientLike,
  seen: Set<string>,
  deps: CouncilAcpDeps = {},
  feedOne?: (msg: FeedMessage) => Promise<number>,
  bootAt?: string,
  onSeenAdd?: (id: string) => void,
  subjectMap?: Map<string, string>,
  gateCtx?: FeedGateContext,
): Promise<{ polled: number; fed: number; replied: number; error?: string }> {
  const doFetch = deps.fetchFn ?? fetch;
  const base = cfg.baseUrl.replace(/\/$/, '');
  let rows: Record<string, unknown>[] = [];
  try {
    const resp = await doFetch(`${base}/v1/council/messages`, { method: 'GET', headers: councilHeaders(cfg) });
    const doc = (await resp.json()) as { ok?: boolean; messages?: Record<string, unknown>[] };
    rows = Array.isArray(doc.messages) ? doc.messages : [];
    if (!resp.ok) return { polled: 0, fed: 0, replied: 0, error: `council 拉取拒（${resp.status}）` };
  } catch (e) {
    return { polled: 0, fed: 0, replied: 0, error: `council unreachable (${e instanceof Error ? e.name : 'Error'})` };
  }
  const effectiveGateCtx: FeedGateContext = gateCtx ?? deps.gateCtx ?? {
    subjectMap: subjectMap ?? new Map<string, string>(),
    dutyRepliesByRef: new Map<string, Set<string>>(),
    circuitBreaker: new SlidingWindowCircuitBreaker(),
    env: process.env,
    log: deps.log,
  };
  // 名录=knownSeats 注入形（0.9.13 件一·563b 销证）
  const knownSeats = new Set<string>(['room', ...DEFAULT_KNOWN_SEATS, cfg.callerSeat, ...cfg.seatBinding.keys(), ...cfg.callerSeatNames]);
  const view = filterFeedView(rows, cfg.feedSeat, knownSeats);
  // 全谱先入 subjectMap 与 dutyRepliesByRef（保证 poll 拉到的历史祖先/已有值席 re: 计数对后续判定可见）
  for (const r of rows) {
    const rid = String(r.msg_id ?? r.id ?? '');
    const rsubj = String(r.subject ?? '');
    if (rid && rsubj) effectiveGateCtx.subjectMap.set(rid, rsubj);
    if (rid && isDutySeat(String(r.from_seat ?? ''), effectiveGateCtx.env) && /^re[:：]/i.test(rsubj.trim())) {
      const refId = extractRefId(rsubj, r.refs_json ?? r.refs);
      if (refId) {
        let set = effectiveGateCtx.dutyRepliesByRef.get(refId);
        if (!set) { set = new Set<string>(); effectiveGateCtx.dutyRepliesByRef.set(refId, set); }
        set.add(rid);
      }
    }
  }
  const fresh = view.filter((r) => {
    const id = String(r.msg_id ?? r.id ?? '');
    if (!id || seen.has(id)) return false;
    if (String(r.from_seat ?? '') === cfg.feedSeat) return false;
    if (bootAt) {
      const createdAt = String(r.created_at ?? '');
      if (createdAt && createdAt <= bootAt) return false;   // ISO 字典序=时序（历史件堵）
    }
    if (reChainDepth(String(r.subject ?? ''), effectiveGateCtx.subjectMap, r.refs_json ?? r.refs) > 2) return false;
    return true;
  });
  let fed = 0;
  let replied = 0;
  for (const r of fresh) {
    const id = String(r.msg_id ?? r.id ?? '');
    const fromSeat = String(r.from_seat ?? '?');
    const toSeat = String(r.to_seat ?? '?');
    const subject = String(r.subject ?? '');
    const body = r.body === undefined || r.body === null ? '' : String(r.body);
    const decision = evaluateFeedAdmission(
      { id, fromSeat, toSeat, subject, body, refsRaw: r.refs_json ?? r.refs, createdAt: r.created_at ? String(r.created_at) : undefined },
      cfg,
      seen,
      bootAt,
      effectiveGateCtx,
    );
    if (!decision.admit) {
      if (decision.recordSeen) {
        seen.add(id);
        onSeenAdd?.(id);
      }
      continue;
    }
    seen.add(id);
    onSeenAdd?.(id);   // §1622 急修 A：add 即持久化（崩安最大化·200 重放=200 小写可容）
    const msg: FeedMessage = {
      msgId: id,
      from: fromSeat,
      to: toSeat,
      subject,
      body: r.body === undefined || r.body === null ? undefined : String(r.body),
    };
    fed++;
    try {
      replied += await (feedOne ?? ((m: FeedMessage) => feedAndCollect(cfg, client, m, deps)))(msg);
    } catch (e) {
      deps.log?.(`喂入/应答失败（msg ${id}）: ${e instanceof Error ? e.message : 'Error'}——下拍零重试（seen 已记·守护继续）`);
    }
  }
  return { polled: rows.length, fed, replied };
}

/** 守护主循环（双席两连接=按 feedSeat 单连接形×两实例部署——进程内单席·systemd 双 unit=SDE 面）。 */
export async function startCouncilAcpDaemon(cfg: CouncilAcpConfig, deps: CouncilAcpDeps = {}): Promise<void> {
  const log = deps.log ?? ((s: string): void => { console.log(s); });
  const binding = cfg.seatBinding.get(cfg.feedSeat) ?? null;
  if (!binding) {
    log(`〔council-acp〕COUNCIL_SEAT_BINDING 零绑定（feedSeat=${cfg.feedSeat}）——守护退出（零硬编码兜底·env 注入候查）`);
    return;
  }
  const dshSession = binding.session;
  // pid 锁守卫（0.9.19 双实例并发排清码面化·acquireDaemonPidLock 正形——拒起退出/接管写锁/SIGTERM·SIGINT·exit 清锁）
  const lock = acquireDaemonPidLock(cfg, deps, log);
  if (!lock.ok) return;
  process.once('SIGTERM', () => { lock.clear(); process.exit(0); });
  process.once('SIGINT', () => { lock.clear(); process.exit(0); });
  process.once('exit', lock.clear);
  log(`〔council-acp〕pid 锁守卫就位（${deps.lockPath ?? path.join(os.tmpdir(), `council-acp-${cfg.feedSeat}.lock`)}·pid=${process.pid}）`);
  // §1622 急修 A：seen 持久化（落盘 JSON restart 载入·增量基线恢复——restart 后历史零重放基线面）
  const seenFile = deps.seenPath ?? path.join(os.tmpdir(), `council-acp-${cfg.feedSeat}-seen.json`);
  const seen = loadSeen(seenFile);
  if (seen.size) log(`〔council-acp〕seen 基线恢复（${seen.size} 件·${seenFile}）`);
  const persistSeenNow = (): void => persistSeen(seen, seenFile);
  // §1622 急修 B：bootAt 时间戳窗（daemon 启动时刻——tick 候选滤 created_at>bootAt·历史零重放独立止血面）
  const bootAt = new Date().toISOString();
  // 0.9.44 三层硬断路器共享上下文 + knownSeats（ws 与 poll 双入口共用同一闸链与同一熔断器实例，零漏网）
  const gateCtx = deps.gateCtx ?? createFeedGateContext({ log });
  const knownSeats = buildKnownSeats(cfg);
  let retry = 0;
  let client = deps.clientFactory?.(cfg, dshSession) ?? new AcpClient(cfg.dshBin, binding.cwd || cfg.dshCwd, binding.profile);
  // 连接态机（连/断/重连·指数退避封顶 60s）
  const ensureConnected = async (): Promise<boolean> => {
    while (true) {
      try {
        await client.connect(dshSession);
        log(`〔council-acp〕连接成（${cfg.feedSeat}→${dshSession}·session=${(client as AcpClient).sessionId ?? dshSession}）`);
        retry = 0;
        return true;
      } catch (e) {
        const wait = Math.min(cfg.retryMs * 2 ** retry, 60_000);
        log(`〔council-acp〕连接败（${e instanceof Error ? e.message : 'Error'}）——${wait}ms 后重连（第 ${retry + 1} 拍）`);
        retry++;
        await new Promise((r) => setTimeout(r, wait));
        client = deps.clientFactory?.(cfg, dshSession) ?? new AcpClient(cfg.dshBin, binding.cwd || cfg.dshCwd, binding.profile);   // 重连=新进程（旧 proc 已 closed·per-seat profile 照守）
      }
    }
  };
  await ensureConnected();
  // 喂入串行链（0.9.19 三因治本②：poll/ws 双通道统一挂链=createFeedChain 工厂形——
  // 链内串行=进程内单 in-flight；拍互斥（③：tick in-flight 超拍周期=跳拍零丢——
  // seen 零 add 下拍重拉重喂）双保险照守）
  let ticking = false;
  const feedChain = createFeedChain();
  const feedOne = (msg: FeedMessage): Promise<number> => feedChain(() => feedAndCollect(cfg, client, msg, deps));
  const tick = async (): Promise<void> => {
    if (ticking) return;   // 拍互斥：上拍喂入未完=跳拍（信零丢——seen 未记下拍重拉）
    ticking = true;
    try {
      const r = await runCouncilPollOnce(cfg, client, seen, deps, feedOne, bootAt, persistSeenNow, gateCtx.subjectMap, gateCtx);
      if (r.error) log(`〔council-acp〕拍错（${r.error}）`);
      else if (r.fed || r.replied) log(`〔council-acp〕拍读数：拉 ${r.polled}·喂 ${r.fed}·回 ${r.replied}`);
    } finally { ticking = false; }
  };
  const timer = setInterval(() => { void tick(); }, cfg.pollMs);
  timer.unref?.();
  await tick();
  log(`〔council-acp〕守护就绪（poll ${cfg.pollMs}ms·feedSeat=${cfg.feedSeat}→${dshSession}）`);
  // §1558 拍②b：ws 订阅通道（THC_COUNCIL_WS_URL env·零配=poll 照役零破——ws 推 council_message 事件→seen 去重→统一闸链→喂入面直喂·断线重连退避照守）
  const wsUrl = process.env.THC_COUNCIL_WS_URL ?? '';
  if (wsUrl) {
    // §1654 0.9.29：ws 腿=node 22 原生 WebSocket（与 TUI 0.9.28 同病同药——自研 ws 退役线第二处·
    // pong 缺位实证〔server ping→零 pong 回→90s 踢循环〕·自动 pong/缓冲/协议面全交内置·
    // 0.9.44：onmessage 经 handleCouncilWsMessage 统一走 filterFeedView + 三层硬断路器，与 poll 共用 gateCtx）
    let wsRetry = 0;
    const connectWs = (): void => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch (e) {
        log(`〔council-acp〕ws 建连败: ${e instanceof Error ? e.message : 'Error'}——退避重连`);
        const wait = Math.min(cfg.retryMs * 2 ** wsRetry, 60_000);
        wsRetry++;
        setTimeout(connectWs, wait);
        return;
      }
      ws.onopen = () => {
        wsRetry = 0;
        log(`〔council-acp〕ws 订阅通道开（原生面·poll 兜底并存照守）`);
      };
      ws.onmessage = (msgEvent: MessageEvent) => {
        try {
          const ev = JSON.parse(String(msgEvent.data)) as { type?: string; message?: Record<string, unknown> };
          handleCouncilWsMessage(ev, cfg, seen, bootAt, gateCtx, feedOne, persistSeenNow, knownSeats);
        } catch { /* 非法事件零炸照守 */ }
      };
      ws.onerror = () => { /* error 面=close 接管 */ };
      ws.onclose = () => {
        const wait = Math.min(cfg.retryMs * 2 ** wsRetry, 60_000);
        wsRetry++;
        log(`〔council-acp〕ws 断——${wait}ms 后重连（第 ${wsRetry} 拍）`);
        setTimeout(connectWs, wait);
      };
    };
    connectWs();
  } else log(`〔council-acp〕THC_COUNCIL_WS_URL 零配=ws 通道零开（poll 兜底照守·零硬编码）`);
  // 常驻（守护形·进程退出=SDE systemd 面管）
  await new Promise<void>(() => { /* 常驻 */ });
}
