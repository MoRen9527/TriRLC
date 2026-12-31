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
  if (!reply.text.trim()) {
    emit({ seat: cfg.feedSeat, ref_msg_id: msg.msgId, delta: '', seq, done: true });   // 空应答亦收口（TUI Live 态清面）
    return 0;   // 空应答零回收（席零噪声照守）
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

/** §1622 续 0.9.24 修形①：re 链深判定（机器可判零语义——subject「re: @x #id」谱溯源递归）。
 *  链深=沿 ref id 溯 subjectMap 计 re: 层数（非 re: 形=0·ref 谱缺=1·>2=re-of-re 递归链拒喂面）。
 *  visited=环防（谱自指堵）。 */
export function reChainDepth(subject: string, subjectMap: ReadonlyMap<string, string>): number {
  let depth = 0;
  let cur = subject.trim();
  const visited = new Set<string>();
  while (/^re: @[^#]+ #(.+)$/.test(cur) && depth <= 3) {
    depth += 1;
    const m = /^re: @[^#]+ #(.+)$/.exec(cur)!;
    const ref = m[1]!.trim();
    if (visited.has(ref)) break;   // 谱环堵
    visited.add(ref);
    const next = subjectMap.get(ref);
    if (next === undefined) break;   // 谱缺=链计止（单件自足面）
    cur = next;
  }
  return depth;
}

/** §1622 续 0.9.24 修形②：宣言件判定（机器可判特征·零语义——纯确认/留档特征件零喂值席 agent loop）。
 *  三判据：①特征词面∈（四词面 CPO 照录：零动作/留档/已阅/收执不复执）②无问号（「?」「？」——有问=非宣言）
 *  ③无令形动词词面（请/办/催/回复/执行/处置——机器可判词面集·候 CTO 认）。 */
export function isProclamation(subject: string, body: string): boolean {
  const text = `${subject}\n${body ?? ''}`;
  const keywords = ['零动作', '留档', '已阅', '收执不复执'];
  if (!keywords.some((k) => text.includes(k))) return false;
  if (text.includes('?') || text.includes('？')) return false;
  const orderWords = ['请', '办', '催', '回复', '执行', '处置', '处理'];
  if (orderWords.some((k) => text.includes(k))) return false;
  return true;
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
  // 名录=knownSeats 注入形（0.9.13 件一·563b 销证）：缺省名录正形（DEFAULT_KNOWN_SEATS 三席）
  // +绑定席+caller 键名面（TCOS_CALLER_TOKENS 席名集——m-cos/m-cto 等 TCOS 席名信通路·值面零消费）
  // ——名录真源=council-members.json（缺省正形）·caller 键名面=写入面席名（authorized-seats 同形）
  const knownSeats = new Set<string>(['room', ...DEFAULT_KNOWN_SEATS, cfg.callerSeat, ...cfg.seatBinding.keys(), ...cfg.callerSeatNames]);
  const view = filterFeedView(rows, cfg.feedSeat, knownSeats);
  // §1622 续 0.9.24：subject 谱积累（链深判定谱源——poll rows 全谱每拍刷）
  if (subjectMap) for (const r of rows) { const id = String(r.msg_id ?? r.id ?? ''); const subj = String(r.subject ?? ''); if (id && subj) subjectMap.set(id, subj); }
  // §1622 急修 B：bootAt 时间戳窗（daemon 启动时刻后=候选·历史零重放——restart 风暴止血独立面；
  // 零 created_at 件照入（真新件后到必带时戳·过渡零时戳件零堵）·缺省 bootAt 零滤（测试面现役零破））
  // §1622 续 0.9.24 修形①：re 链深滤（>2=re-of-re 递归链·拒喂零 seen 记可容照令——正反馈环阻断）
  const fresh = view.filter((r) => {
    const id = String(r.msg_id ?? r.id ?? '');
    if (!id || seen.has(id)) return false;
    if (bootAt) {
      const createdAt = String(r.created_at ?? '');
      if (createdAt && createdAt <= bootAt) return false;   // ISO 字典序=时序（历史件堵）
    }
    if (subjectMap && reChainDepth(String(r.subject ?? ''), subjectMap) > 2) return false;
    return true;
  });
  let fed = 0;
  let replied = 0;
  for (const r of fresh) {
    const id = String(r.msg_id ?? r.id ?? '');
    seen.add(id);
    onSeenAdd?.(id);   // §1622 急修 A：add 即持久化（崩安最大化·200 重放=200 小写可容）
    // §1622 续 0.9.24 修形②：宣言件零喂（seen 记·零处理照令——纯确认/留档件不进 agent loop=零膨胀源）
    if (isProclamation(String(r.subject ?? ''), String(r.body ?? ''))) continue;
    if (String(r.from_seat ?? '') === cfg.feedSeat) continue;   // 自己发的零回喂（回环守卫）
    const msg: FeedMessage = {
      msgId: id,
      from: String(r.from_seat ?? '?'),
      to: String(r.to_seat ?? '?'),
      subject: String(r.subject ?? ''),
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
  // §1622 续 0.9.24：subject 谱（链深判定谱源——poll rows+ws 事件双源积累·daemon 级单源）
  const subjectMap = new Map<string, string>();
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
      const r = await runCouncilPollOnce(cfg, client, seen, deps, feedOne, bootAt, persistSeenNow, subjectMap);
      if (r.error) log(`〔council-acp〕拍错（${r.error}）`);
      else if (r.fed || r.replied) log(`〔council-acp〕拍读数：拉 ${r.polled}·喂 ${r.fed}·回 ${r.replied}`);
    } finally { ticking = false; }
  };
  const timer = setInterval(() => { void tick(); }, cfg.pollMs);
  timer.unref?.();
  await tick();
  log(`〔council-acp〕守护就绪（poll ${cfg.pollMs}ms·feedSeat=${cfg.feedSeat}→${dshSession}）`);
  // §1558 拍②b：ws 订阅通道（THC_COUNCIL_WS_URL env·零配=poll 照役零破——ws 推 council_message 事件→seen 去重→喂入面直喂·断线重连退避照守）
  const wsUrl = process.env.THC_COUNCIL_WS_URL ?? '';
  if (wsUrl) {
    const u = new URL(wsUrl);
    let wsRetry = 0;
    const wsConnect = (): void => {
      const key = Buffer.from(String(Date.now())).toString('base64');
      const sock = net.connect(Number(u.port || 80), u.hostname, () => {
        sock.write(`GET ${u.pathname || '/v1/council/ws'} HTTP/1.1\r\nHost: ${u.hostname}:${u.port || 80}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
        log(`〔council-acp〕ws 握手发（${wsUrl}）`);
      });
      let buf = Buffer.alloc(0);
      let wsOn = false;
      sock.on('data', (c: Buffer) => {
        buf = Buffer.concat([buf, c]);
        if (!wsOn) {
          const headEnd = buf.indexOf('\r\n\r\n');
          if (headEnd < 0) return;
          const head = buf.subarray(0, headEnd).toString('latin1');
          if (!head.includes(' 101 ')) { log(`〔council-acp〕ws 握手拒——退避重连`); sock.destroy(); return; }
          wsOn = true; wsRetry = 0;
          buf = buf.subarray(headEnd + 4);
          log(`〔council-acp〕ws 订阅通道开（poll 兜底并存照守）`);
        }
        // server 帧（零掩码·126 扩展形——RFC6455 解码照 ws.ts 同族）
        for (;;) {
          if (buf.length < 2) break;
          let len = buf[1]! & 0x7f;
          let off = 2;
          if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); off = 4; }
          if (buf.length < off + len) break;
          if ((buf[0]! & 0x0f) === 0x1) {
            try {
              const ev = JSON.parse(buf.subarray(off, off + len).toString('utf8')) as { type?: string; message?: Record<string, unknown> };
              if (ev.type === 'council_message' && ev.message) {
                const m = ev.message;
                const id = String(m.msg_id ?? m.id ?? '');
                if (id && !seen.has(id) && String(m.from_seat ?? '') !== cfg.feedSeat) {
                  const subj = String(m.subject ?? '');
                  if (id && subj) subjectMap.set(id, subj);   // §1622 续 0.9.24：谱积累（ws 源）
                  // §1622 续 0.9.24 修形①②：链深>2 拒喂+宣言件零喂（seen 记·零处理照令——ws 面零重推=add 记零重试可容）
                  if (reChainDepth(subj, subjectMap) > 2 || isProclamation(subj, String(m.body ?? ''))) {
                    seen.add(id); persistSeenNow();
                    continue;
                  }
                  seen.add(id);   // ws 通道 seen 同集（poll 兜底零重复喂）
                  persistSeenNow();   // §1622 急修 A：ws add 即持久化（崩安同族）
                  void feedOne({ msgId: id, from: String(m.from_seat ?? '?'), to: String(m.to_seat ?? '?'), subject: subj, body: m.body === undefined || m.body === null ? undefined : String(m.body) }).catch((e: unknown) => log(`〔council-acp〕ws 喂入败: ${e instanceof Error ? e.message : 'Error'}`));   // 挂喂入串行链（与 poll 同链零并发喂·回收形统一 feedAndCollect——0.9.19 双通道共链）
                }
              }
            } catch { /* 非法事件零炸照守 */ }
          }
          buf = buf.subarray(off + len);
        }
      });
      sock.on('error', () => { /* error 面=close 接管 */ });
      sock.on('close', () => {
        wsOn = false;
        const wait = Math.min(cfg.retryMs * 2 ** wsRetry, 60_000);
        wsRetry++;
        log(`〔council-acp〕ws 断——${wait}ms 后重连（第 ${wsRetry} 拍）`);
        setTimeout(wsConnect, wait);
      });
    };
    wsConnect();
  } else log(`〔council-acp〕THC_COUNCIL_WS_URL 零配=ws 通道零开（poll 兜底照守·零硬编码）`);
  // 常驻（守护形·进程退出=SDE systemd 面管）
  await new Promise<void>(() => { /* 常驻 */ });
}
