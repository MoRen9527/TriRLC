// ── A4 session-history 钩子接 daemon 路径（DEM-055 增补五·「接线也得接」）──
// 验收锚（工单定形·CTO A1 卷 fbb354db5 §五联动）：
//   ① /v1/messages SSE 分支带 options.history——loop 毕 JSONL 档落 projects root
//     （与席位族同仓·档含 loop 新增消息）+sessionId 贯穿（history 档名=sessions.db 键）；
//   ② tasks/submit SSE 执行体同形（sessionId=entry.sessionId）；
//   ③ A1 会话表联动：daemon 会话 getSessionMeta 可查（turnBoundaryAt 落点）+
//     listSessions 含 daemon: 键·roster 投影零涉（state() 不含 daemon 键）。
// 形=stub DeepSeek（OpenAI 兼容 SSE）+createTriRLCApp ephemeral port（照 qa-json-runtime-stub 基建）。
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import { createTriRLCApp } from '../../src/server/app.js';
import { getSeatSessionManager } from '../../src/orchestration/seat-sessions.js';

function getPort(server: Server): number {
  const addr = server.address();
  if (addr && typeof addr === 'object') return addr.port;
  throw new Error('stub not listening');
}

// stub 上游模型端点：Anthropic Messages SSE 形（TriModel deepseek 现役走 Anthropic
// 兼容端点——qa-json-runtime-stub 的 OpenAI 形 stub 与现役协议不匹配=QA-B/D 既有 fail
// 根因·本测不沿抄坏形，改 Anthropic 流协议真形）。
async function startDeepSeekStub(): Promise<Server> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: message_start\ndata: {"type":"message_start","message":{"id":"msg_a4","type":"message","role":"assistant","content":[],"model":"deepseek-chat","usage":{"input_tokens":5,"output_tokens":0}}}\n\n');
        res.write('event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n');
        res.write('event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello world"}}\n\n');
        res.write('event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n');
        res.write('event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":2}}\n\n');
        res.write('event: message_stop\ndata: {"type":"message_stop"}\n\n');
        res.end();
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

let stubServer: Server;
let stubPort: number;
let app: ReturnType<typeof createTriRLCApp>;
let appPort: number;
let tmpDataDir: string;

const TEST_INTERNAL_TOKEN = 'a4-hook-internal-token';

const SAVED_ENV = {
  DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  DEEPSEEK_ANTHROPIC_BASE_URL: process.env.DEEPSEEK_ANTHROPIC_BASE_URL,
  TRIMODEL_API_TOKEN: process.env.TRIMODEL_API_TOKEN,
  TRIMODEL_KEY_STORAGE_MODE: process.env.TRIMODEL_KEY_STORAGE_MODE,
  TRIMODEL_DEFAULT_MODEL: process.env.TRIMODEL_DEFAULT_MODEL,
  TRILC_PORT: process.env.TRILC_PORT,
  TRILC_DATA_DIR: process.env.TRILC_DATA_DIR,
  TRILC_PROJECT_ROOT: process.env.TRILC_PROJECT_ROOT,
  TRILC_INTERNAL_TOKEN: process.env.TRILC_INTERNAL_TOKEN,
};

before(async () => {
  stubServer = await startDeepSeekStub();
  stubPort = getPort(stubServer);

  tmpDataDir = mkdtempSync(join(tmpdir(), 'trilc-a4-'));
  process.env.DEEPSEEK_API_KEY = 'a4-stub-key';
  // TriModel deepseek 现役走 Anthropic 兼容端点（anthropic-proxy.ts:43·DEEPSEEK_ANTHROPIC_BASE_URL）
  process.env.DEEPSEEK_ANTHROPIC_BASE_URL = `http://127.0.0.1:${stubPort}`;
  delete process.env.TRIMODEL_API_TOKEN;
  process.env.TRIMODEL_KEY_STORAGE_MODE = 's3';
  // tasks/submit 的 entry.model 缺省链落点钉在 stub 已注册模型（validateModelAgainstRegistry 放行）。
  process.env.TRIMODEL_DEFAULT_MODEL = 'deepseek-chat';
  process.env.TRILC_DATA_DIR = tmpDataDir;
  process.env.TRILC_PORT = '0';
  process.env.TRILC_INTERNAL_TOKEN = TEST_INTERNAL_TOKEN;
  process.env.TRILC_PROJECT_ROOT = tmpDataDir;

  const { readEnv } = await import('../../src/config/env.js');
  const env = readEnv();
  env.port = 0;
  env.trimodelApiUrl = 'http://127.0.0.1:1'; // key-cache degrade fast

  app = createTriRLCApp(env);
  await app.start();
  appPort = env.port;
  if (!appPort) throw new Error('app did not bind a port');
});

after(async () => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else (process.env as Record<string, string | undefined>)[k] = v;
  }
  try { await app.stop(); } catch { /* swallow */ }
  try { await new Promise<void>((res) => stubServer.close(() => res())); } catch { /* swallow */ }
  for (let attempt = 0; attempt < 5; attempt++) {
    try { rmSync(tmpDataDir, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
});

async function postSSE(path: string, body?: unknown): Promise<{ status: number; body: string; json: any }> {
  const res = await fetch(`http://127.0.0.1:${appPort}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-token': TEST_INTERNAL_TOKEN },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text(); // SSE 流毕全文本
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* SSE/非 JSON 形保留 null */ }
  return { status: res.status, body: text, json };
}

function findSessionJsonl(targetSessionId?: string): { file: string; lines: string[] } | undefined {
  const projectsRoot = join(tmpDataDir, 'projects');
  if (!existsSync(projectsRoot)) return undefined;
  const all: Array<{ file: string; lines: string[] }> = [];
  for (const slug of readdirSync(projectsRoot)) {
    const dir = join(projectsRoot, slug);
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.jsonl')) continue;
      const file = join(dir, f);
      const lines = readFileSync(file, 'utf-8').split(/\r?\n/).filter((l) => l.trim());
      all.push({ file, lines });
    }
  }
  if (targetSessionId) return all.find((r) => r.file.endsWith(`${targetSessionId}.jsonl`));
  return all[0];
}

async function dbSessionIds(): Promise<string[]> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(join(tmpDataDir, 'sessions.db'), { readOnly: true });
  try {
    return (db.prepare('SELECT id FROM sessions').all() as Array<{ id: string }>).map((r) => r.id);
  } finally {
    db.close();
  }
}

describe('A4 — daemon 路径 session-history 钩子（增补五·「接线也得接」）', () => {
  it('① /v1/messages SSE：JSONL 档落 projects root+A1 会话表可查；JSON 分支 sessionId 贯穿 db', async () => {
    // SSE 分支（A4 history 钩子挂点）——JSONL 档+会话表联动
    const { status, body } = await postSSE('/v1/messages', {
      model: 'deepseek-chat',
      max_tokens: 100,
      stream: true,
      messages: [{ role: 'user', content: 'Say hello world' }],
    });
    assert.equal(status, 200, `/v1/messages SSE non-200: ${body.slice(0, 300)}`);
    assert.ok(body.includes('Hello world'), 'SSE 流应含 stub 回复');

    // 客户端流毕≠服务端 handler 收尾毕（轮界登记在 res.end 后同栈跑）——轮询等待落盘。
    let sseSessionId: string | undefined;
    for (let attempt = 0; attempt < 20 && !sseSessionId; attempt++) {
      const record = findSessionJsonl();
      if (record) sseSessionId = record.file.split(/[\\/]/).pop()!.replace(/\.jsonl$/, '');
      if (!sseSessionId) await new Promise((r) => setTimeout(r, 250));
    }

    // JSONL 档：projects root 下唯一档（tmpDataDir 隔离）·档名=sessionId.jsonl
    const record = findSessionJsonl();
    assert.ok(record, 'session-history JSONL 档应落盘（projects root）');
    assert.ok(sseSessionId, '轮询窗内应取得 sessionId');
    assert.match(sseSessionId!, /^sess_/, '档名应=sessionId（sess_ 前缀）');
    assert.ok(
      record!.lines.some((l) => l.includes('"role":"assistant"') || l.includes('"role": "assistant"')),
      '档应含 loop 新增 assistant 消息',
    );
    assert.ok(record!.lines.join('\n').includes('Hello world'), '档含 stub 回复文本');

    // A1 会话表联动：daemon 会话 getSessionMeta 可查（turnBoundaryAt 落点）
    const meta = getSeatSessionManager().sessionStore.getSessionMeta(sseSessionId!);
    assert.ok(meta, 'daemon 会话应登记进 A1 会话表（getSessionMeta 可查）');
    assert.ok(meta!.turnBoundaryAt, '轮界时刻应落点');
    assert.match(meta!.seat, /^daemon:/, '键=daemon: 前缀');

    // JSON 分支（stream:false·auto-save 面）：sessionId=外层共享声明——同 id 贯穿
    // history 档（loopOptions 两分支共享构造）+sessions.db（auto-save）。
    const j = await postSSE('/v1/messages', {
      model: 'deepseek-chat',
      max_tokens: 100,
      stream: false,
      messages: [{ role: 'user', content: 'Say hello world' }],
    });
    assert.equal(j.status, 200, `JSON non-200: ${j.body.slice(0, 200)}`);
    assert.ok(j.json?.content?.[0]?.text === 'Hello world', 'JSON 响应正常');
    let jsonSessionId: string | undefined;
    for (let attempt = 0; attempt < 20 && !jsonSessionId; attempt++) {
      // SSE 分支现役无 db flush（A4 不越界补）——db 首行即 JSON 分支 auto-save 行。
      const ids = await dbSessionIds();
      jsonSessionId = ids[0];
      if (!jsonSessionId) await new Promise((r) => setTimeout(r, 250));
    }
    assert.ok(jsonSessionId, 'sessions.db 应有 JSON 分支会话行');
    const jsonRecord = findSessionJsonl(jsonSessionId!);
    assert.ok(jsonRecord, 'JSON 分支同 id history 档应落盘（sessionId 贯穿两持久化面）');
  });

  it('② tasks/submit SSE 全链：JSONL 档（entry.sessionId）+A1 会话表登记', async () => {
    const submit = await postSSE('/internal/v1/tasks/submit', {
      message: 'A4 hook smoke task',
    });
    assert.equal(submit.status, 201, `tasks/submit non-201: ${JSON.stringify(submit.json)}`);
    const sessionId: string = submit.json.sessionId;
    assert.match(sessionId, /^sess_/);

    // stream SSE 连接触发执行体（entry pending→running→task_done）
    const stream = await fetch(`http://127.0.0.1:${appPort}/internal/v1/sessions/${sessionId}/stream`, {
      headers: { 'x-internal-token': TEST_INTERNAL_TOKEN },
    });
    const streamBody = await stream.text();
    assert.ok(
      streamBody.includes('task_done') || streamBody.includes('task_error'),
      `stream 应达终态: ${streamBody.slice(0, 300)}`,
    );

    // JSONL 档：档名=entry.sessionId
    const record = findSessionJsonl(sessionId);
    assert.ok(record, 'tasks/submit JSONL 档应落盘');
    const fileId = record!.file.split(/[\\/]/).pop()!.replace(/\.jsonl$/, '');
    assert.equal(fileId, sessionId, '档名应=entry.sessionId（贯穿）');

    // A1 会话表联动
    const meta = getSeatSessionManager().sessionStore.getSessionMeta(sessionId);
    assert.ok(meta, 'daemon 会话应登记进 A1 会话表');
    assert.ok(meta!.turnBoundaryAt);
  });

  it('③ roster 投影零涉：state() 不含 daemon: 键（席位面零污染）', () => {
    const state = getSeatSessionManager().state();
    const leaked = state.filter((s) => s.seat.startsWith('daemon:'));
    assert.equal(leaked.length, 0, 'roster 投影不得含 daemon 键');
    // listSessions 读面含 daemon 条目（读面 API 可见·与投影面分立）
    const sessions = getSeatSessionManager().sessionStore.listSessions();
    assert.ok(sessions.some((m) => m.seat.startsWith('daemon:')), 'listSessions 应含 daemon 条目');
  });
});
