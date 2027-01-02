// ── council-acp ACP 客户端协议面（§1530·@cos 应答链最后一段）──
// 标准 ACP v1（Agent Client Protocol·agentclientprotocol.com）零依赖自实现——对端=dsh
// --profile acp（DS 面席守护·河源装设位·spawn 同机 stdio 三管道）。wire=NDJSON（newline-
// delimited JSON-RPC 2.0·每行一消息——agentclientprotocol/sdk ndJsonStream 传输形实锚对表）。
// 方法面（dsh-acp lib/index.js methods 实锚·十枚）：agent 侧 initialize/session.new/
// session.list/session.resume/session.prompt/session.cancel/session.close/session.setConfigOption
// +client 回调 session.update/session.requestPermission。update 六型=agent_message_chunk/
// agent_thought_chunk/tool_call/tool_call_update/usage_update/config_option_update——席应答
// 文本=agent_message_chunk 拼接（thought/tool 面机制零消费·§1530 席零噪声）。
// 守护生命周期照守（CTO 两面认裁形）：断线重连+退避·env 配置化零硬编码（COUNCIL_SEAT_BINDING
// 映射+base/token/bin 路径+poll 间隔——兜底三律）。
// 测试面：spawnFn/onEvent 注入缝（白盒三族·真链路活体=@cos 点名→r-duty-cos 应答进房全链读数）。
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';

/** ACP 协议版本（initialize 握手面·agentclientprotocol/sdk PROTOCOL_VERSION 对表——客户端侧声明支持形）。 */
export const ACP_PROTOCOL_VERSION = 1;

/** JSON-RPC 2.0 消息形（ndjson wire·每行一消息）。 */
export type JsonRpcMessage = Record<string, unknown>;

/** 喂入席信形（council 信投影·daemon 轮询滤面产物）。 */
export interface FeedMessage {
  msgId: string;
  from: string;
  to: string;
  subject: string;
  body?: string;
}

/** 席应答形（agent_message_chunk 拼接产物·回收 POST 载荷源）。 */
export interface AgentReply {
  sessionId: string;
  text: string;
  stopReason: string;
}

/** 进程 spawn 注入缝（白盒面·缺省 node:child_process spawn）。 */
export type SpawnFn = (command: string, args: string[], opts?: { stdio?: string[] }) => ChildProcess;

/** ACP 客户端（单连接·单席段——守护面双席=两实例）。
 *  §1558 件一 profile 接位修：profile 构造参（缺省「acp」零硬编码兜底照守——BINDING 两元
 *  右值注入 per-seat profile——c-duty persona 随主链生效·身份/人格合一·「acp」字面摘除）。 */
export class AcpClient {
  private proc: ChildProcess | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }>();
  private buffer = '';
  private serverBuf = '';
  private updateHandler: ((params: Record<string, unknown>) => void) | null = null;
  /** 连接态机（§1530 白盒族·connecting/connected/closed）。 */
  state: 'idle' | 'connecting' | 'connected' | 'closed' = 'idle';
  sessionId: string | null = null;

  constructor(
    private readonly bin: string,
    private readonly cwd: string,
    private readonly profile: string = 'acp',
    private readonly spawnFn: SpawnFn = spawn as unknown as SpawnFn,
  ) {}

  /** 连接+握手+会话接续（resume 现役段·段缺=session/new 新开——resume 拒降级 new 如实注）。 */
  async connect(sessionName: string): Promise<string> {
    this.state = 'connecting';
    try {
      this.proc = this.spawnFn(this.bin, ['--profile', this.profile], { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      this.state = 'closed';
      throw new Error(`acp spawn 失败 (${e instanceof Error ? e.message : 'Error'})——dsh bin 路径候查`);
    }
    const proc = this.proc;
    if (!proc.stdout || !proc.stdin) throw new Error('acp spawn stdio 管道缺');
    const rl = createInterface({ input: proc.stdout });
    rl.on('line', (line) => this.onWireLine(line));
    proc.on('exit', () => {
      this.state = 'closed';
      for (const [, p] of this.pending) p.reject(new Error('acp 进程退出——连接断'));
      this.pending.clear();
    });
    await this.request('initialize', {
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientCapabilities: {},
    });
    // 会话接续：resume 现役段优先（r-duty-* 段·段缺/拒=new 降级——§1530 两面认裁形）
    try {
      const r = await this.request('session/resume', { cwd: this.cwd, sessionId: sessionName });
      this.sessionId = String(r.sessionId ?? sessionName);
    } catch {
      const r = await this.request('session/new', { cwd: this.cwd, mcpServers: [] });
      this.sessionId = String(r.sessionId ?? '');
    }
    this.state = 'connected';
    return this.sessionId ?? '';
  }

  /** 喂入席信（session/prompt·per-session 单 in-flight——prompt 批=subject+body 文本拼接形）。 */
  async prompt(msg: FeedMessage, onChunk?: (delta: string) => void, onActivity?: (info: { phase: 'thinking' | 'tool_use'; summary: string }) => void): Promise<AgentReply> {
    if (this.state !== 'connected' || !this.sessionId) throw new Error('acp 未连接（prompt 拒）');
    // 0.9.39 P0 急修（CTO 裁形③）：body.trim()===subject.trim() 去重（发信侧恒发非空 body 回落 title——
    // 防 daemon 把单行信拼两遍喂模型·双文源头收口照守）
    const bodyTrim = (msg.body ?? '').trim();
    const subjTrim = (msg.subject ?? '').trim();
    const text = bodyTrim && bodyTrim === subjTrim
      ? msg.subject
      : [msg.subject, msg.body].filter(Boolean).join('\n');
    let acc = '';
    // §1617 件三（DEM-062）：活动相位转换节流（内建形）——thinking/tool_use 相位变才 emit
    // （thinking 逐 delta 零逐发=即焚面零打爆·usage/config 面=机制零消费照守）
    let prevPhase: 'thinking' | 'tool_use' | null = null;
    const prev = this.updateHandler;
    this.updateHandler = (params) => {
      const upd = (params.update ?? {}) as Record<string, unknown>;
      if (upd.sessionUpdate === 'agent_message_chunk') {
        const content = (upd.content ?? {}) as Record<string, unknown>;
        const delta = String(content.text ?? '');
        acc += delta;
        onChunk?.(delta);
      } else if (upd.sessionUpdate === 'agent_thought_chunk') {
        const content = (upd.content ?? {}) as Record<string, unknown>;
        if (onActivity && prevPhase !== 'thinking') {
          prevPhase = 'thinking';
          onActivity({ phase: 'thinking', summary: '思考中' });
        }
      } else if (upd.sessionUpdate === 'tool_call') {
        const title = String(upd.title ?? upd.kind ?? '工具调用').slice(0, 40);
        if (onActivity && prevPhase !== 'tool_use') {
          prevPhase = 'tool_use';
          onActivity({ phase: 'tool_use', summary: title });
        }
      }   // usage/config 面=机制零消费（§1530 席零噪声照守）
    };
    try {
      const r = await this.request('session/prompt', {
        sessionId: this.sessionId,
        prompt: [{ type: 'text', text }],
      });
      return { sessionId: this.sessionId, text: acc, stopReason: String(r.stopReason ?? 'end_turn') };
    } finally {
      this.updateHandler = prev;
    }
  }

  /** 关闭（session/close+进程收束——守护面退避重连前调）。 */
  async close(): Promise<void> {
    if (this.state === 'connected' && this.sessionId) {
      try { await this.request('session/close', { sessionId: this.sessionId }); } catch { /* 已断·降级照收 */ }
    }
    this.proc?.kill();
    this.state = 'closed';
    this.sessionId = null;
  }

  /** wire 行解（ndjson·JSON-RPC 响应 id 匹配+server 请求/通知分派——测试面单行注入缝）。 */
  onWireLine(line: string): void {
    const t = line.trim();
    if (!t) return;
    let msg: JsonRpcMessage;
    try { msg = JSON.parse(t) as JsonRpcMessage; } catch { return; }   // 非法行零炸（守护面降级照守）
    const id = msg.id as number | string | null | undefined;
    const method = msg.method as string | undefined;
    if (id !== undefined && id !== null && (msg.result !== undefined || msg.error !== undefined)) {
      const p = this.pending.get(Number(id));
      if (p) {
        this.pending.delete(Number(id));
        if (msg.error) p.reject(new Error(`acp rpc 错误: ${JSON.stringify(msg.error).slice(0, 200)}`));
        else p.resolve((msg.result ?? {}) as Record<string, unknown>);
      }
      return;
    }
    if (method === 'session/update') {
      this.updateHandler?.((msg.params ?? {}) as Record<string, unknown>);
      return;
    }
    if (method === 'session/requestPermission') {
      // 权限请求面（自动化守护=零交互）——deny 回（零放行·permission 面 fail-closed）
      this.sendLine({ jsonrpc: '2.0', id, result: { outcome: { outcome: 'reject' } } });
      return;
    }
    // 未知 server 请求/通知零炸（协议面容错）
    if (id !== undefined && id !== null) {
      this.sendLine({ jsonrpc: '2.0', id, error: { code: -32601, message: 'method not found' } });
    }
  }

  /** JSON-RPC 请求（id 自增+pending 匹配·超时=reject 防永悬）。 */
  request(method: string, params: Record<string, unknown>, timeoutMs = 120_000): Promise<Record<string, unknown>> {
    const id = this.nextId++;
    const wire = { jsonrpc: '2.0', id, method, params };
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const t = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`acp rpc 超时 (${method}·${timeoutMs}ms)`));
        }
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(t); resolve(v); },
        reject: (e) => { clearTimeout(t); reject(e); },
      });
      this.sendLine(wire);
    });
  }

  private sendLine(obj: JsonRpcMessage): void {
    if (!this.proc?.stdin) return;
    this.proc.stdin.write(`${JSON.stringify(obj)}\n`);
  }
}

/** 席段名解析（COUNCIL_SEAT_BINDING env 形——「c-duty-cos:r-duty-cos,c-duty-coo:r-duty-coo」映射·零硬编码·缺省空=零绑定零喂入如实守）。 */
/** 席段绑定解析（COUNCIL_SEAT_BINDING env 形——§1558 件一两元扩展）：
 *  新形三段 `council-seat:profile:cwd`（per-seat profile+工作区——c-duty persona 随主链生效·身份/人格合一）
 *  ·旧形两段 `council-seat:session`（回退 profile=「acp」缺省零硬编码兜底照守·cwd 空）。
 *  零硬编码·缺省空=零绑定零喂入如实守。 */
export interface SeatBinding {
  profile: string;
  cwd: string;
  session: string;
}

export function parseSeatBinding(env: string | undefined): Map<string, SeatBinding> {
  const m = new Map<string, SeatBinding>();
  for (const pair of (env ?? '').split(',')) {
    const parts = pair.split(':').map((s) => s.trim());
    const [council, a, b] = parts;
    if (!council || !a) continue;
    if (parts.length >= 3) m.set(council, { profile: a, cwd: b ?? '', session: a });   // 两元新形：profile+cwd（session=profile 名·TCOS cwd 组织段）
    else m.set(council, { profile: 'acp', cwd: '', session: a });                      // 旧形回退：session 名+profile 缺省「acp」零硬编码兜底
  }
  return m;
}
