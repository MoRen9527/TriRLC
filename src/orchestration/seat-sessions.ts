// ── R 本地域席位常驻会话管理器（TOS M4.5·CEO 令 2026-12-12 02:33） ──
// bridge 把 `trirlc chat --headless`（自研 stream-json 常驻 CLI）作为常驻子进程
// 跑起来（claude agent sdk 方式自研形），替代 claude code 临时席接线：
//   - 名册：<dataDir>/seats-rlocal.json（缺省自动落 14 席：r-cos + 13 席）
//   - 生命周期：懒拉起（首次 deliver 时 spawn）·崩溃后下次 deliver 自动 --resume 重连
//     （非 fork=续写原盘档·会话历史 agent-core session-history JSONL）
//   - 协议：stdin user 信封 → stdout system/init·assistant·result（非 JSON 行容忍跳过）
//   - 回执：result 行的 result 字段=本回合 reply（assistant 最终文本）
// v1 范围外：主动健康巡检（等 TOS watcher）、并发队列（busy 拒绝即回 error result）。

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

export interface SeatDefinition {
  seat: string;
  agent: string;
  model?: string;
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
}

interface SeatProc {
  child: ChildProcessWithoutNullStreams;
  def: SeatDefinition;
  sessionId?: string;
  lastAssistant: string;
  waiters: Array<{ resolve: (r: { ok: boolean; reply: string; sessionId?: string; error?: string }) => void; timer: NodeJS.Timeout }>;
  restarts: number;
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

function loadRoster(): SeatDefinition[] {
  const p = rosterPath();
  if (existsSync(p)) {
    try {
      const doc = JSON.parse(readFileSync(p, 'utf-8')) as { seats?: SeatDefinition[] };
      if (Array.isArray(doc.seats) && doc.seats.length > 0) return doc.seats;
    } catch { /* fallthrough → rewrite default */ }
  }
  writeFileSync(p, JSON.stringify({ version: 1, description: 'R 本地域 14 席名册（trirlc chat 常驻形·M4.5）', seats: DEFAULT_SEATS }, null, 2) + '\n');
  return DEFAULT_SEATS;
}

export class SeatSessionManager {
  private procs = new Map<string, SeatProc>();
  private rosterCache: SeatDefinition[] | null = null;

  roster(): SeatDefinition[] {
    if (!this.rosterCache) this.rosterCache = loadRoster();
    return this.rosterCache;
  }

  state(): SeatRuntimeState[] {
    return this.roster().map((def) => {
      const p = this.procs.get(def.seat);
      if (!p || p.child.exitCode !== null || p.child.killed) {
        return { seat: def.seat, agent: def.agent, status: 'stopped' as const, sessionId: p?.sessionId, restarts: p?.restarts ?? 0, lastError: p?.lastError };
      }
      return {
        seat: def.seat,
        agent: def.agent,
        status: 'running' as const,
        pid: p.child.pid,
        sessionId: p.sessionId,
        startedAt: new Date((p.child as unknown as { startedAtMs?: number }).startedAtMs ?? Date.now()).toISOString(),
        lastReplyAt: undefined,
        restarts: p.restarts,
        lastError: p.lastError,
      };
    });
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
    const child = spawn(process.execPath, args, {
      cwd: process.env.TRILC_PROJECT_ROOT ?? process.cwd(),
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    }) as ChildProcessWithoutNullStreams;
    const proc: SeatProc = { child, def, sessionId: resumeId, lastAssistant: '', waiters: [], restarts: resumeId ? 1 : 0 };
    (child as unknown as { startedAtMs?: number }).startedAtMs = Date.now();
    try {
      const logDir = join(dataDir(), 'daemon');
      mkdirSync(logDir, { recursive: true });
      appendFileSync(join(logDir, `seat-${def.seat}.log`), `[lifecycle] spawn pid=${child.pid} resume=${resumeId ?? '(new)'} at ${new Date().toISOString()}\n`, { encoding: 'utf-8' });
    } catch { /* 日志面零阻断 */ }
    const rl = createInterface({ input: child.stdout, terminal: false });
    rl.on('line', (line) => {
      const t = line.trim();
      if (!t) return;
      // 协议行落 seat 日志（与 stderr 同卷·可见跟窗/诊断面消费）
      try {
        const logDir = join(dataDir(), 'daemon');
        mkdirSync(logDir, { recursive: true });
        appendFileSync(join(logDir, `seat-${def.seat}.log`), `[proto] ${t}\n`, { encoding: 'utf-8' });
      } catch { /* 日志面零阻断 */ }
      let obj: Record<string, unknown> | null = null;
      try { obj = JSON.parse(t) as Record<string, unknown>; } catch { return; } // 非 JSON 噪声容忍跳过
      if (!obj) return;
      if (obj.type === 'system' && obj.subtype === 'init' && typeof obj.session_id === 'string') {
        proc.sessionId = obj.session_id;
        return;
      }
      if (obj.type === 'assistant') {
        const msg = obj.message as { content?: unknown } | undefined;
        const text = typeof msg?.content === 'string' ? msg.content : '';
        if (text.trim()) proc.lastAssistant = text;
        return;
      }
      if (obj.type === 'result') {
        const reply = typeof obj.result === 'string' ? obj.result : proc.lastAssistant;
        const isError = obj.is_error === true;
        const errDetail = (typeof obj.error === 'string' && obj.error) || (isError ? proc.lastError : undefined);
        for (const w of proc.waiters.splice(0)) {
          clearTimeout(w.timer);
          w.resolve({ ok: !isError, reply, sessionId: proc.sessionId, error: isError ? (errDetail ?? reply ?? 'turn failed') : undefined });
        }
        return;
      }
    });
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
      for (const w of proc.waiters.splice(0)) {
        clearTimeout(w.timer);
        w.resolve({ ok: false, reply: '', sessionId: proc.sessionId, error: `seat ${def.seat} process exited` });
      }
      this.procs.delete(def.seat); // 懒重连：下次 deliver 时 --resume 重拉
    });
    this.procs.set(def.seat, proc);
    return proc;
  }

  /** 投递一回合（懒拉起·串行等待 result）。 */
  async deliver(seat: string, message: string, timeoutMs = 300_000): Promise<{ ok: boolean; reply: string; sessionId?: string; error?: string }> {
    const def = this.roster().find((d) => d.seat === seat);
    if (!def) return { ok: false, reply: '', error: `seat_not_found:${seat}` };
    let proc = this.procs.get(seat);
    if (!proc || proc.child.exitCode !== null || proc.child.killed) {
      proc = this.spawnSeat(def, proc?.sessionId); // 崩溃重连=--resume 续档
    }
    const envelope = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: message },
      session_id: proc.sessionId ?? '',
      parent_tool_use_id: null,
    }) + '\n';
    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        for (const w of proc.waiters.splice(0)) {
          clearTimeout(w.timer);
          w.resolve({ ok: false, reply: '', sessionId: proc.sessionId, error: `seat ${seat} turn timeout (${timeoutMs}ms)` });
        }
      }, timeoutMs);
      const waiter = { resolve, timer };
      proc.waiters.push(waiter);
      proc.child.stdin.write(envelope);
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

let _instance: SeatSessionManager | null = null;
export function getSeatSessionManager(): SeatSessionManager {
  if (!_instance) _instance = new SeatSessionManager();
  return _instance;
}

export function newSeatSessionId(): string {
  return randomUUID();
}
