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
import net from 'node:net';
import { AcpClient, parseSeatBinding, type SeatBinding, type FeedMessage } from './acp-client.js';
import { DEFAULT_KNOWN_SEATS } from '../cli/thc-meeting.js';

/** 守护配置（env 形·零硬编码照守——缺省保守小值·显式恒覆盖·非法落缺省）。 */
export interface CouncilAcpConfig {
  /** council API base（缺省 http://127.0.0.1:8708——河源视角=TOS 调度位·SDE 部署面注入）。 */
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
 *  knownSeats 白名单简形缺 TOS 席名（m-cos 等）→席信零入喂面→零应答——键名面注入销证。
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

/** env 解析（兜底三律形）。 */
export function resolveCouncilAcpConfig(env: NodeJS.ProcessEnv = process.env): CouncilAcpConfig {
  const pollRaw = Number(env.TCOS_COUNCIL_ACP_POLL_MS ?? 5000);
  const retryRaw = Number(env.TCOS_COUNCIL_ACP_RETRY_MS ?? 2000);
  return {
    baseUrl: env.THC_TOS_BASE_URL ?? 'http://127.0.0.1:8708',
    token: env.THC_TOS_TOKEN ?? '',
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
}

/** ACP client 最小面（白盒桩形——真形=AcpClient）。 */
export interface AcpClientLike {
  connect(sessionName: string): Promise<string>;
  prompt(msg: FeedMessage, onChunk?: (delta: string) => void): Promise<{ sessionId: string; text: string; stopReason: string }>;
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

/** 单拍轮询（拉新→滤→seen 去重→喂入席→应答回收——纯注入缝白盒主案）。 */
export async function runCouncilPollOnce(
  cfg: CouncilAcpConfig,
  client: AcpClientLike,
  seen: Set<string>,
  deps: CouncilAcpDeps = {},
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
  // +绑定席+caller 键名面（TCOS_CALLER_TOKENS 席名集——m-cos/m-cto 等 TOS 席名信通路·值面零消费）
  // ——名录真源=council-members.json（缺省正形）·caller 键名面=写入面席名（authorized-seats 同形）
  const knownSeats = new Set<string>(['room', ...DEFAULT_KNOWN_SEATS, cfg.callerSeat, ...cfg.seatBinding.keys(), ...cfg.callerSeatNames]);
  const view = filterFeedView(rows, cfg.feedSeat, knownSeats);
  const fresh = view.filter((r) => {
    const id = String(r.msg_id ?? r.id ?? '');
    return id && !seen.has(id);
  });
  let fed = 0;
  let replied = 0;
  for (const r of fresh) {
    const id = String(r.msg_id ?? r.id ?? '');
    seen.add(id);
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
      const reply = await client.prompt(msg);
      // §1537 件二：喂入成功=技术到达——游标上报（fire-and-forget 零阻主链·已读≠已办零考核挂钩）
      void doFetch(`${base}/v1/council/read-cursor`, {
        method: 'POST',
        headers: councilHeaders(cfg),
        body: JSON.stringify({ last_received: msg.msgId }),
      }).catch(() => { /* 上报败=下拍再报·零阻 */ });
      if (reply.text.trim()) {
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
        if (resp.ok) replied++;
        else deps.log?.(`回收拒（${resp.status}）——msg ${id} 应答 ${reply.text.length} 字未进房（下拍零重试·seen 已记）`);
      }   // 空应答零回收（席零噪声照守）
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
  const seen = new Set<string>();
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
  const tick = async (): Promise<void> => {
    const r = await runCouncilPollOnce(cfg, client, seen, deps);
    if (r.error) log(`〔council-acp〕拍错（${r.error}）`);
    else if (r.fed || r.replied) log(`〔council-acp〕拍读数：拉 ${r.polled}·喂 ${r.fed}·回 ${r.replied}`);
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
                  seen.add(id);   // ws 通道 seen 同集（poll 兜底零重复喂）
                  void client.prompt({ msgId: id, from: String(m.from_seat ?? '?'), to: String(m.to_seat ?? '?'), subject: String(m.subject ?? ''), body: m.body === undefined || m.body === null ? undefined : String(m.body) }).then((reply) => {
                    if (reply.text.trim()) {
                      const base = cfg.baseUrl.replace(/\/$/, '');
                      void fetch(`${base}/v1/council/messages`, { method: 'POST', headers: councilHeaders(cfg), body: JSON.stringify({ from_seat: cfg.feedSeat, to_seat: 'room', kind: 'chat', subject: `re: @${String(m.from_seat ?? '?')} #${id}`.slice(0, 120), body: reply.text, refs: { reply_to: id, via: 'council-acp-ws' } }) }).catch(() => {});
                    }
                  }).catch((e: unknown) => log(`〔council-acp〕ws 喂入败: ${e instanceof Error ? e.message : 'Error'}`));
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
