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
    const baseText = bodyTrim && bodyTrim === subjTrim
      ? msg.subject
      : [msg.subject, msg.body].filter(Boolean).join('\n');
    // 0.9.44 补盲④（CTO 紧急并窗裁形）：喂入文本末尾追加静默回收哨兵协议指引，根治模型输出「我静默不进房」括号旁白引爆环病
    const text = `${baseText}\n\n〔若按防抢答规则决定静默不进房，请仅输出单行 NO_REPLY，勿输出任何括号旁白〕`;
    let acc = '';
    // CTO 裁②（activity 精细节流·2027-01-02）：
    // - tool_call 废同相位吞并改按 toolCallId 去重（连续多工具逐条可见零吞并）
    // - agent_thought_chunk 累积 thoughtBuf，首句或满 60 字 emit 一次；遇 tool_call 重置缓冲允许下段思考再 emit
    //   （每轮对话思考总限 MAX_THOUGHT_EMITS_PER_TURN=4 次防极端刷屏）
    // - tool_call_update 仅 failed 补发（completed 零发射防双行）
    let thoughtBuf = '';
    let thoughtEmittedForSeg = false;
    let thoughtEmitCount = 0;
    const seenToolCallIds = new Set<string>();
    const seenFailedToolCallIds = new Set<string>();
    const emitThought = (raw: string): void => {
      if (!onActivity || thoughtEmittedForSeg || thoughtEmitCount >= MAX_THOUGHT_EMITS_PER_TURN) return;
      const summary = summarizeThoughtText(raw, 120);
      if (!summary) return;
      thoughtEmittedForSeg = true;
      thoughtEmitCount += 1;
      onActivity({ phase: 'thinking', summary });
    };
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
        const delta = String(content.text ?? '');
        if (delta) {
          thoughtBuf += delta;
          const trimmed = thoughtBuf.trim();
          const hasSentenceEnd = /[。！？.!?\n]/.test(thoughtBuf) && trimmed.length >= 8;
          const reached60 = trimmed.length >= 60;
          if (!thoughtEmittedForSeg && (hasSentenceEnd || reached60)) {
            emitThought(thoughtBuf);
          }
        }
      } else if (upd.sessionUpdate === 'tool_call') {
        const toolCallId = String(upd.toolCallId ?? upd.id ?? '');
        const title = String(upd.title ?? '');
        const kind = String(upd.kind ?? '');
        const rawInputKey = typeof upd.rawInput === 'string' ? upd.rawInput : JSON.stringify(upd.rawInput ?? '');
        const dedupKey = toolCallId || `${title}:${kind}:${rawInputKey}`;
        if (onActivity && !seenToolCallIds.has(dedupKey)) {
          seenToolCallIds.add(dedupKey);
          // 本段短思考（未满 60 字且无句号）在进入工具前 flush 一次防丢失，再重置思考缓冲供下段思考继续 emit
          if (!thoughtEmittedForSeg && thoughtBuf.trim()) {
            emitThought(thoughtBuf);
          }
          thoughtBuf = '';
          thoughtEmittedForSeg = false;
          onActivity({ phase: 'tool_use', summary: summarizeToolCall(title, kind, upd.rawInput) });
        }
      } else if (upd.sessionUpdate === 'tool_call_update') {
        const status = String(upd.status ?? '');
        if (onActivity && (status === 'failed' || upd.isError === true)) {
          const tid = String(upd.toolCallId ?? upd.id ?? '');
          const fKey = tid || String(upd.title ?? 'tool');
          if (!seenFailedToolCallIds.has(fKey)) {
            seenFailedToolCallIds.add(fKey);
            const dispName = formatToolDisplayName(String(upd.title ?? ''), String(upd.kind ?? ''));
            const errDetail = extractToolFailureText(upd);
            const safeErr = errDetail ? redactSensitiveText(errDetail) : '';
            const clippedErr = safeErr.length > 80 ? `${safeErr.slice(0, 79)}…` : safeErr;
            const summary = clippedErr ? `${dispName} 失败: ${clippedErr}` : `${dispName} 失败`;
            onActivity({ phase: 'tool_use', summary: redactSensitiveText(summary) });
          }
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

// ── activity 思考/工具内容全链提取 + D-46 脱敏硬门（CTO 三点裁 APPROVE 2027-01-02）──
// 实锚：TCOS 现役 dsh 0.3.0-rc.4 已完整下发 agent_thought_chunk.content.text 与 tool_call.rawInput
// （36 会话实测 958 条 tool/call：bash 876 / read 34 / grep 15 / list_agents 13 / job_* 13 / glob 7）。
// 原实现硬编码 '思考中' + 扔掉 rawInput + prevPhase 同相位吞并后续工具调用——本段一次根治。

const SENSITIVE_KEY_PATTERN = [
  'x-tos-caller-token',
  'x-internal-token',
  'x-os-admin-token',
  'x-daemon-token',
  'x-api-key',
  'proxy-authorization',
  'authorization',
  'set-cookie',
  'cookie',
  'access[_-]?token',
  'refresh[_-]?token',
  'auth[_-]?token',
  'api[_-]?key',
  'apikey',
  'client[_-]?secret',
  'password',
  'passwd',
  'pwd',
  'secret',
  'token',
].join('|');

const QUOTED_KV_RE = new RegExp(
  `(["']?(?:${SENSITIVE_KEY_PATTERN})["']?\\s*[:=]\\s*)(["'])(?:\\\\.|(?!\\2)[^\\\\])*\\2`,
  'gi',
);
// 未加引号键值对：排除已脱敏的 [REDACTED]，并在 authorization/敏感头后一并吞掉可选 Bearer/Basic 方案词
const UNQUOTED_KV_RE = new RegExp(
  `((?:^|[\\s{,;(&|])["']?(?:${SENSITIVE_KEY_PATTERN})["']?\\s*[:=]\\s*)(?!\\[REDACTED\\])(?:(?:Bearer|Basic)\\s+)?[^\\s,;}\\]"'\`)]+`,
  'gi',
);
const CLI_SECRET_FLAG_RE =
  /(--(?:token|access-token|refresh-token|auth-token|password|passwd|secret|client-secret|api-key|apikey|auth)(?:\s+|=))(?!\[REDACTED\])(?:"[^"]*"|'[^']*'|[^\s;|&"'`]+)/gi;
const AUTH_SCHEME_RE = /\b(Bearer|Basic)\s+(?!\[REDACTED\])[A-Za-z0-9._~+/=-]{4,}/gi;
const URL_USERINFO_RE = /([a-z][a-z0-9+.-]*:\/\/)(?!\[REDACTED\]@)[^\s/@"'`]+@/gi;
const KNOWN_SECRET_PREFIX_RE = /\b(?:sk-[A-Za-z0-9_-]{6,}|gh[pousr]_[A-Za-z0-9_]{6,}|glpat-[A-Za-z0-9_-]{6,}|xox[baprs]-[A-Za-z0-9-]{6,})\b/g;

/** D-46 一票否决硬门：对输出文本先做全族敏感值脱敏（宁过掩不放过，必须先脱敏再截断防半截漏掩）。 */
export function redactSensitiveText(input: string): string {
  if (!input) return '';
  let out = input;
  // ① URL userinfo（scheme://user:pass@host → scheme://[REDACTED]@host）
  out = out.replace(URL_USERINFO_RE, '$1[REDACTED]@');
  // ② 带引号敏感键值（含空格密码、-H "Authorization: Bearer ..." 整段干净替成 "[REDACTED]"）
  out = out.replace(QUOTED_KV_RE, '$1$2[REDACTED]$2');
  // ③ 无引号敏感键值（含 Authorization: Bearer xxx / token=xxx / x-tos-caller-token: xxx）
  out = out.replace(UNQUOTED_KV_RE, '$1[REDACTED]');
  // ④ CLI 旗标 --token xxx / --password=xxx / --secret xxx / --api-key=xxx
  out = out.replace(CLI_SECRET_FLAG_RE, '$1[REDACTED]');
  // ⑤ 孤立 Bearer/Basic 认证串
  out = out.replace(AUTH_SCHEME_RE, '$1 [REDACTED]');
  // ⑥ 孤立令牌前缀（sk- / ghp_ / gho_ / glpat- / xoxb- 等）
  out = out.replace(KNOWN_SECRET_PREFIX_RE, '[REDACTED]');
  return out;
}

/** 思考过程摘要（对标 ThinkingLine·先 D-46 脱敏再压空白截 120 字，防半截泄漏）。 */
export function summarizeThoughtText(text: string, maxLen = 120): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const safe = redactSensitiveText(normalized).trim();
  if (!safe) return '';
  return safe.length > maxLen ? `${safe.slice(0, Math.max(1, maxLen - 1))}…` : safe;
}

const TOOL_DISPLAY_NAME: Record<string, string> = {
  bash: 'Bash',
  shell: 'Bash',
  read: 'Read',
  write: 'Write',
  edit: 'Edit',
  grep: 'Grep',
  glob: 'Glob',
};

function formatToolDisplayName(title: string, kind: string): string {
  const raw = (title || kind || '工具调用').trim();
  const mapped = TOOL_DISPLAY_NAME[raw.toLowerCase()];
  return mapped ?? (raw || '工具调用');
}

function compactSingleLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function extractToolArgSummary(displayName: string, rawTitle: string, rawInput: unknown): string {
  if (rawInput === undefined || rawInput === null) return '';
  let obj: unknown = rawInput;
  if (typeof obj === 'string') {
    const trimmed = obj.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try { obj = JSON.parse(trimmed); } catch { obj = trimmed; }
    } else {
      obj = trimmed;
    }
  }
  if (typeof obj === 'string') return compactSingleLine(obj);
  if (typeof obj !== 'object' || Array.isArray(obj)) return compactSingleLine(String(obj));
  const rec = obj as Record<string, unknown>;
  const lower = (rawTitle || displayName).toLowerCase();
  // 对标 ToolCallLine.extractArg + dsh 0.3.0-rc.4 36 会话实测键形
  if (lower === 'bash' || lower === 'shell' || lower === 'exec' || lower === 'run_command') {
    const cmd = rec.command ?? rec.cmd ?? rec.script;
    if (typeof cmd === 'string' && cmd.trim()) return compactSingleLine(cmd);
    if (typeof rec.description === 'string' && rec.description.trim()) return compactSingleLine(rec.description);
  }
  if (lower === 'read' || lower === 'write' || lower === 'edit') {
    const fp = rec.file_path ?? rec.path ?? rec.filePath;
    if (typeof fp === 'string' && fp.trim()) return compactSingleLine(fp);
  }
  if (lower === 'grep' || lower === 'glob') {
    const pat = rec.pattern ?? rec.query ?? rec.glob;
    const p = rec.path ?? rec.dir;
    if (typeof pat === 'string' && pat.trim()) {
      return typeof p === 'string' && p.trim() ? `${compactSingleLine(pat)} @ ${compactSingleLine(p)}` : compactSingleLine(pat);
    }
  }
  const entries = Object.entries(rec).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
  if (entries.length === 0) return '';
  return entries
    .slice(0, 2)
    .map(([k, v]) => `${k}=${compactSingleLine(typeof v === 'string' ? v : JSON.stringify(v))}`)
    .join(', ');
}

/** 工具调用摘要（对标 CC/r-ink-tui ToolCallLine：`Bash(cmd)`/`Read(path)` 形；先 D-46 脱敏再截断防漏掩）。 */
export function summarizeToolCall(title: string, kind = '', rawInput?: unknown, maxArgLen = 90): string {
  const displayName = formatToolDisplayName(title, kind);
  const rawArg = extractToolArgSummary(displayName, title || kind, rawInput);
  if (!rawArg) return redactSensitiveText(displayName);
  // 关键顺序：先全量脱敏，再按 maxArgLen 截断（防止截断破坏敏感键值对结构导致前缀泄漏）
  const safeArg = redactSensitiveText(rawArg).trim();
  if (!safeArg) return redactSensitiveText(displayName);
  const clipped = safeArg.length > maxArgLen ? `${safeArg.slice(0, Math.max(1, maxArgLen - 1))}…` : safeArg;
  return redactSensitiveText(`${displayName}(${clipped})`);
}

function extractToolFailureText(upd: Record<string, unknown>): string {
  const c = upd.content;
  if (typeof c === 'string' && c.trim()) return compactSingleLine(c);
  if (c && typeof c === 'object' && !Array.isArray(c)) {
    const t = (c as Record<string, unknown>).text;
    if (typeof t === 'string' && t.trim()) return compactSingleLine(t);
  }
  if (Array.isArray(c)) {
    const texts = c
      .map((item) => (item && typeof item === 'object' ? String((item as Record<string, unknown>).text ?? '') : ''))
      .filter(Boolean);
    if (texts.length) return compactSingleLine(texts.join(' '));
  }
  if (typeof upd.error === 'string' && upd.error.trim()) return compactSingleLine(upd.error);
  return '';
}

const MAX_THOUGHT_EMITS_PER_TURN = 4;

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
