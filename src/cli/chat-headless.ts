// ── trirlc chat --headless：常驻 stream-json 席位会话（TOS M4.5 接线面） ──
// CEO 令 2026-12-12 02:33：R 本地域接线不走 claude code 临时席，改用自研 trirlc chat
// CLI 常驻会话；bridge 把 CLI 常驻进程跑起来（claude agent sdk 方式自研实现）。
// 参考形：claude code 2.1.87 + agent-sdk 0.3.341 源码抽取（BOD 侦察卷 2026-12-12）：
//   spawn 组合 --output-format stream-json --verbose --input-format stream-json；
//   stdin 行型 user/control_request/control_response/keep_alive（未知忽略）；
//   stdout：system/init → assistant → result（一 user 行=一回合）。
// 会话历史：agent-core session-history 模块（JSONL·uuid/parentUuid/timestamp 链）。
// 语义族：--session-id 强制新会话 uuid；--resume <id|title> 续聊（--fork-session 换新
// id 另起盘档）；-n/--name 钉 custom-title。user 行由本进程落档（loop 钩子只记新增）。

import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

import {
  agentLoop,
  SessionHistoryStore,
  resolveResume,
  listTools,
  type HistoryMessage,
  type SessionHistoryHook,
} from '@tricompany/agent-core';
import { getContractResolver } from '../config/contract-resolver.js';
import { registerReadTool } from '../tools/file-read.js';
import { registerWriteTool } from '../tools/file-write.js';
import { registerEditTool } from '../tools/file-edit.js';
import { registerGlobTool } from '../tools/file-glob.js';
import { registerGrepTool } from '../tools/file-grep.js';
import { registerLSTool } from '../tools/file-ls.js';
import { registerTodoWriteTool, registerTaskTools } from '../tools/todo-write.js';
import { registerSendMessageTool } from '../tools/send-message.js';
import { registerAgentTool } from '../tools/agent-tool.js';
import { registerShellExecTool, getDefaultSupervisor } from '../tools/shell-exec.js';
import { readEnv } from '../config/env.js';
import { resolveSeatPolicy, setActiveSeatPolicy, isToolAllowedBySeatPolicy, buildDomainRedeclaration } from '../orchestration/seat-policy.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface HeadlessChatOptions {
  agent?: string;            // contract agentId（getContractResolver.getSystemPrompt 键）
  name?: string;             // 席位标题（-n / custom-title）
  sessionId?: string;        // 强制新会话 uuid（--session-id）
  resume?: string;           // id 或 custom-title（--resume）
  forkSession?: boolean;     // --fork-session：载入旧史但换新 id 新盘档
  permissionMode?: string;   // 缺省 bypassPermissions（席位自主运行形·显式可覆盖）
  model?: string;
  maxTurns?: number;
  timeoutMs?: number;        // 单回合硬超时（缺省 300s）
}

function writeOut(obj: Record<string, unknown>): void {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function writeErr(obj: Record<string, unknown>): void {
  process.stderr.write(JSON.stringify(obj) + '\n');
}

export async function runHeadlessChat(opts: HeadlessChatOptions): Promise<void> {
  // stdout 协议纯化：本进程 stdout 只走 stream-json 协议行——console.log 噪声
  // （dotenv 注入提示/contract-resolver 日志等）一律重定向 stderr。
  const stdoutLog = console.log.bind(console);
  console.log = (...a: unknown[]) => { console.error(...a); };
  void stdoutLog;
  const env = readEnv();
  // ── TD-005 seat 工具面策略激活（写面白名单 fail-closed + 允许工具集过滤） ──
  // 席位身份来源：daemon spawnSeat 传 -n <seat>（opts.name）或 env TRILC_SEAT_NAME。
  // 策略解析：seats-rlocal.json 席条目（per-seat）?? env ?? 未配置（fail-closed）。
  const seatName = opts.name?.trim() || process.env.TRILC_SEAT_NAME?.trim() || null;
  const seatPolicy = resolveSeatPolicy(seatName);
  setActiveSeatPolicy(seatPolicy);
  // 工具注册（与 daemon index.ts main 同族集合；MCP/skills 候后续窗）
  // 允许工具集配置时仅注册清单内工具（视图过滤）；未配置=全工具照旧。
  const toolRegistrars: Array<{ tools: string[]; register: () => void }> = [
    { tools: ['Read'], register: registerReadTool },
    { tools: ['Write'], register: registerWriteTool },
    { tools: ['Edit'], register: registerEditTool },
    { tools: ['Glob'], register: registerGlobTool },
    { tools: ['Grep'], register: registerGrepTool },
    { tools: ['LS'], register: registerLSTool },
    { tools: ['TodoWrite'], register: registerTodoWriteTool },
    { tools: ['TaskCreate', 'TaskList', 'TaskUpdate'], register: registerTaskTools },
    { tools: ['SendMessage'], register: registerSendMessageTool },
    { tools: ['AgentTool'], register: registerAgentTool },
    { tools: ['shell_exec'], register: () => registerShellExecTool({ supervisor: getDefaultSupervisor() }) },
  ];
  for (const entry of toolRegistrars) {
    if (!entry.tools.some((tool) => isToolAllowedBySeatPolicy(seatPolicy, tool))) continue;
    entry.register();
  }

  // 契约 system prompt（singleton 显式 sourceRoot：env 优先→dev 兄弟仓回退）
  let systemPrompt: string | undefined;
  if (opts.agent) {
    try {
      const { dirname } = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const here = dirname(fileURLToPath(import.meta.url)); // dist/cli/
      const sourceRoot = process.env.TRICOMPANY_SOURCE_PATH
        ?? join(here, '..', '..', '..', 'TriCompany', 'source-agents');
      const resolver = getContractResolver(sourceRoot);
      await resolver.loadAll();
      systemPrompt = resolver.getSystemPrompt(opts.agent);
      if (!systemPrompt) writeErr({ type: 'warning', warning: `contract not found for agent ${opts.agent} — running without contract prompt` });
    } catch (err) {
      writeErr({ type: 'warning', warning: `contract resolver failed: ${(err as Error).message}` });
    }
  }

  // ④(b) 域认知注入（B10 四点修·daemon spawnSeat 经 TRILC_SEAT_DOMAIN_NOTE 下发）：
  // 追加到合同提示词尾部；无合同提示词时独立成段。域事实（名册/自称/他域警示）全部
  // 由 daemon 侧生成，CLI 只透传不编造。
  const domainNote = (process.env.TRILC_SEAT_DOMAIN_NOTE ?? '').trim();
  if (domainNote) {
    systemPrompt = systemPrompt
      ? `${systemPrompt}\n\n# 域认知（daemon 注入）\n${domainNote}`
      : `# 域认知（daemon 注入）\n${domainNote}`;
  }

  // 会话历史
  const dataDir = env.dataDir;
  const store = new SessionHistoryStore(join(dataDir, 'projects'), 'trirlc-0.9.1');
  const cwd = process.env.TRILC_PROJECT_ROOT ?? process.cwd();
  const permissionMode = opts.permissionMode ?? 'bypassPermissions';
  const model = opts.model ?? process.env.TRIMODEL_DEFAULT_MODEL ?? undefined;
  const maxTurns = opts.maxTurns ?? 100;
  const turnTimeoutMs = opts.timeoutMs ?? 300_000;

  let sessionId = opts.sessionId && UUID_RE.test(opts.sessionId)
    ? opts.sessionId
    : randomUUID();
  let seed: HistoryMessage[] = [];
  if (opts.resume) {
    const r = resolveResume(store, opts.resume, cwd);
    if (r) {
      seed = r.messages;
      if (!opts.forkSession) sessionId = r.sessionId; // 非 fork=续写原盘档（claude 同族）
    } else {
      writeErr({ type: 'warning', warning: `resume target not found: ${opts.resume} — starting new session` });
    }
  }

  writeErr({
    type: 'debug_model',
    model,
    envModel: process.env.TRIMODEL_DEFAULT_MODEL ?? null,
    primaryProvider: process.env.TRIMODEL_PRIMARY_PROVIDER ?? null,
    openaiBase: process.env.OPENAI_BASE_URL ?? null,
  });

  writeOut({
    type: 'system',
    subtype: 'init',
    cwd,
    session_id: sessionId,
    model: model ?? '(default)',
    permissionMode,
    agent: opts.agent ?? null,
    tools: listTools(),
    ...(seatName ? { seat: seatName } : {}),
    seat_policy: {
      write: seatPolicy.write.configured ? 'configured' : 'fail-closed-unconfigured',
      write_source: seatPolicy.write.source,
      allowed_tools: seatPolicy.tools.allowedTools,
    },
    trirlc_version: '0.9.1',
    session_history: store.sessionPath(sessionId, cwd),
  });

  let busy = false;
  // 每回合独立 AbortController（共享形在 finally abort 后会让下一回合拿到已中止
  // signal 秒退——2026-12-12 冒烟实锚）；interrupt control 面向当前回合。
  const turnAbortRef: { current: AbortController | null } = { current: null };

  async function runTurn(text: string): Promise<void> {
    // user 行由本进程落档（loop 钩子只记新增——防 resume 全史重放重复膨胀）
    store.appendMessage(sessionId, cwd, { role: 'user', content: text });
    writeOut({
      type: 'user',
      message: { role: 'user', content: text },
      session_id: sessionId,
      uuid: randomUUID(),
    });
    const hook: SessionHistoryHook = {
      store,
      sessionId,
      cwd,
      title: opts.name,
      agentName: opts.agent,
      mode: permissionMode,
    };
    let finalText = '';
    let subtype = 'success';
    let numTurns = 0;
    let lastError: string | undefined;
    const turnAbort = new AbortController();
    turnAbortRef.current = turnAbort;
    const timeout = setTimeout(() => turnAbort.abort(), turnTimeoutMs);
    // TD-023 域认知重声明（每回合硬钉）：模型输入侧 user 消息前置重申域认知+旧误勿沿用。
    // 盘档（store）与协议 user 行仍记原文本——重声明不落盘不进入 resume 种子。
    const redeclaration = buildDomainRedeclaration(seatName, domainNote);
    const modelUserContent = redeclaration ? `${redeclaration}\n\n---\n\n${text}` : text;
    try {
      for await (const ev of agentLoop({
        model,
        systemPrompt,
        messages: [...seed, { role: 'user', content: modelUserContent }] as HistoryMessage[] as never[],
        history: hook,
        permissionMode: permissionMode as never,
        maxTurns,
        cwd,
        signal: turnAbort.signal,
      })) {
        if (ev.type === 'content_delta') {
          // token 流出口（P0-3 流式·PM 评估卷 B 层）：delta 以 stream_event 信封透传
          writeOut({ type: 'stream_event', delta: ev.delta, session_id: sessionId, uuid: randomUUID() });
        } else if (ev.type === 'assistant_message') {
          finalText = ev.content ?? finalText;
          numTurns = ev.turn ?? numTurns;
          writeOut({
            type: 'assistant',
            message: { role: 'assistant', content: ev.content ?? '', ...(ev.tool_calls ? { tool_calls: ev.tool_calls } : {}) },
            session_id: sessionId,
            uuid: randomUUID(),
          });
        } else if (ev.type === 'tool_call') {
          writeOut({ type: 'tool_call', name: (ev as { name?: string }).name ?? '', arguments: String((ev as { arguments?: string }).arguments ?? '').slice(0, 400), session_id: sessionId, uuid: randomUUID() });
        } else if (ev.type === 'tool_result') {
          const tr = ev as { content?: unknown; is_error?: unknown };
          writeOut({ type: 'tool_result', is_error: tr.is_error === true, content: String(tr.content ?? '').slice(0, 500), session_id: sessionId, uuid: randomUUID() });
        } else if (ev.type === 'loop_end') {
          subtype = ev.reason === 'done' ? 'success' : ev.reason === 'error' ? 'error_during_execution' : 'success';
        } else if (ev.type === 'error') {
          subtype = 'error_during_execution';
          lastError = (ev as { message?: string }).message ?? 'loop error';
          writeErr({ type: 'loop_error', message: lastError });
        }
      }
    } catch (err) {
      subtype = 'error_during_execution';
      lastError = (err as Error).message;
      writeErr({ type: 'turn_error', message: lastError });
    } finally {
      clearTimeout(timeout);
      if (turnAbortRef.current === turnAbort) turnAbortRef.current = null;
    }
    // 下一回合种子=本轮盘档全史
    seed = store.load(sessionId, cwd).messages;
    writeOut({
      type: 'result',
      subtype,
      is_error: subtype !== 'success',
      num_turns: numTurns,
      result: finalText,
      ...(lastError ? { error: lastError } : {}),
      session_id: sessionId,
      uuid: randomUUID(),
    });
  }

  const rl = createInterface({ input: process.stdin, terminal: false });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      writeErr({ type: 'stdin_warning', warning: 'unparseable stdin line ignored' });
      continue;
    }
    const type = obj.type;
    if (type === 'keep_alive') continue;
    if (type === 'control_response' || type === 'control_cancel_request') continue;
    if (type === 'control_request') {
      const req = obj.request as { subtype?: string } | undefined;
      const requestId = typeof obj.request_id === 'string' ? obj.request_id : randomUUID();
      if (req?.subtype === 'interrupt') {
        turnAbortRef.current?.abort();
        writeOut({ type: 'control_response', response: { subtype: 'success', request_id: requestId } });
      } else {
        writeOut({ type: 'control_response', response: { subtype: 'error', request_id: requestId, error: `Unsupported control request subtype: ${req?.subtype ?? '(none)'}` } });
      }
      continue;
    }
    if (type === 'user') {
      const msg = obj.message as { role?: string; content?: unknown } | undefined;
      if (!msg || msg.role !== 'user') {
        writeErr({ type: 'stdin_warning', warning: 'expected message role user' });
        continue;
      }
      const text = typeof msg.content === 'string'
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content.map((b) => (b && typeof b === 'object' && 'text' in b ? String((b as { text: unknown }).text) : '')).join('')
          : '';
      if (!text.trim()) continue;
      if (busy) {
        writeOut({ type: 'result', subtype: 'error_during_execution', is_error: true, result: 'session busy — turn rejected', session_id: sessionId, uuid: randomUUID() });
        continue;
      }
      busy = true;
      try {
        await runTurn(text);
      } finally {
        busy = false;
      }
      continue;
    }
    writeErr({ type: 'stdin_warning', warning: `Ignoring unknown message type: ${String(type)}` });
  }
  // stdin 关闭= orderly exit（当前回合已在 for-await 串行中完成）
  process.exit(0);
}

/** cmdChat 接线：--headless 早返（同 --acp 形）。 */
export function isHeadlessRequested(argv: string[]): boolean {
  return argv.includes('--headless');
}
