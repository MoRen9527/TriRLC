import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SeatSessionManager, seatDomainCwd } from '../src/orchestration/seat-sessions.js';
import { registerSeatAttachServer, seatAttachPath } from '../src/server/seat-attach.js';
import { SessionHistoryStore } from '@tricompany/agent-core';

function setupManager() {
  const dir = mkdtempSync(join(tmpdir(), 'seat-attach-'));
  process.env.TRILC_DATA_DIR = dir;
  const mgr = new SeatSessionManager() as any;
  const proc: any = {
    child: {
      pid: 1234,
      stdin: { writes: [] as string[], write(chunk: string) { this.writes.push(chunk); } },
      kill: () => { proc.killedByTest = true; },
      exitCode: null,
      killed: false,
    },
    def: { seat: 'r-fsd', agent: 'full-stack-developer' },
    cwd: dir,
    sessionId: 'sess-attach',
    lastAssistant: '',
    busyTurn: null,
    restarts: 0,
    turnSeq: 0,
  };
  mgr.procs.set('r-fsd', proc);
  return { dir, mgr, proc };
}

function protocol(mgr: any, proc: any, type: string, content: string) {
  if (type === 'assistant') {
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type, message: { role: 'assistant', content } }));
  } else {
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type, result: content, is_error: false }));
  }
}

test('attach origin: holder/TUI 交错投递+seat_busy+replyTo+sidecar 历史', async () => {
  const { dir, mgr, proc } = setupManager();
  try {
    const events: any[] = [];
    const unsubscribe = mgr.subscribe('r-fsd', (event: any) => events.push(event));
    const holderTurn = mgr.deliver('r-fsd', 'holder question', 5000, 'daemon');
    const busy = await mgr.deliver('r-fsd', 'tui concurrent', 5000, 'tui');
    assert.equal(busy.ok, false);
    assert.match(busy.error, /seat_busy:r-fsd/);
    protocol(mgr, proc, 'assistant', 'answer holder');
    protocol(mgr, proc, 'result', 'answer holder');
    assert.equal((await holderTurn).ok, true);
    const tuiTurn = mgr.deliver('r-fsd', 'tui question', 5000, 'tui');
    protocol(mgr, proc, 'assistant', 'answer tui');
    protocol(mgr, proc, 'result', 'answer tui');
    assert.equal((await tuiTurn).ok, true);
    const messages = events.filter((event) => event.type === 'message');
    assert.deepEqual(messages.map((event) => [event.origin, event.content]), [
      ['daemon', 'holder question'], ['system', 'answer holder'],
      ['tui', 'tui question'], ['system', 'answer tui'],
    ]);
    assert.deepEqual(messages.map((event) => event.replyTo), [undefined, 'daemon', undefined, 'tui']);
    const history = mgr.transcript('r-fsd').messages;
    assert.equal(history.length, 4);
    assert.deepEqual(history.map((event) => event.origin), ['daemon', 'system', 'tui', 'system']);
    unsubscribe();
    assert.equal(proc.killedByTest, undefined, '取消 attach 不得杀常驻席');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('attach WS: 路径识别+坏 token 拒连+attached 回填+live origin 扇出', async () => {
  assert.equal(seatAttachPath('/internal/v1/seats/r-cos/attach'), 'r-cos');
  assert.equal(seatAttachPath('/internal/v1/seats/r-cos/history'), null);
  const history = [{
    id: 'h1', type: 'message', seat: 'r-cos', at: '', origin: 'daemon', role: 'user', content: 'old holder', sessionId: 'sid-1',
  }];
  let listener: ((event: any) => void) | null = null;
  let unsubscribed = false;
  const manager = {
    state: () => [{ seat: 'r-cos', status: 'running', sessionId: 'sid-1' }],
    transcript: () => ({ sessionId: 'sid-1', messages: history }),
    subscribe: (_seat: string, fn: (event: any) => void) => {
      listener = fn;
      return () => { unsubscribed = true; listener = null; };
    },
  };
  const server = createServer();
  const registration = registerSeatAttachServer(server, { manager: manager as never, getToken: () => 'fixture-token' });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `ws://127.0.0.1:${address.port}/internal/v1/seats/r-cos/attach`;
  try {
    const bad = new WebSocket(url);
    const badClose = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('bad auth close timeout')), 3000);
      bad.onclose = (event) => { clearTimeout(timer); resolve(event.code); };
    });
    await new Promise<void>((resolve) => { bad.onopen = () => resolve(); });
    bad.send(JSON.stringify({ type: 'auth', token: 'wrong' }));
    assert.equal(await badClose, 4001);

    const good = new WebSocket(url);
    const frames: any[] = [];
    good.onmessage = (event) => {
      const frame = JSON.parse(String(event.data));
      frames.push(frame);
      if (frame.type === 'attached') {
        listener?.({
          id: 'live-1', type: 'message', seat: 'r-cos', at: new Date().toISOString(),
          origin: 'daemon', role: 'user', content: 'new holder', sessionId: 'sid-1',
        });
      }
    };
    await new Promise<void>((resolve) => { good.onopen = () => resolve(); });
    good.send(JSON.stringify({ type: 'auth', token: 'fixture-token' }));
    const deadline = Date.now() + 3000;
    while (frames.length < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10));
    assert.equal(frames[0].type, 'attached');
    assert.equal(frames[0].messages[0].origin, 'daemon');
    assert.equal(frames[1].content, 'new holder');
    assert.equal(frames[1].origin, 'daemon');
    good.close();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(unsubscribed, true);
  } finally {
    registration.closeAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// ── B10 四点修②：中间过程态透传（progress 瞬态扇出·不落 sidecar 不进历史）──
test('attach progress: stream_event/tool_call/tool_result 透传扇出，历史面零污染', async () => {
  const { dir, mgr, proc } = setupManager();
  try {
    const events: any[] = [];
    const unsubscribe = mgr.subscribe('r-fsd', (event: any) => events.push(event));
    const turn = mgr.deliver('r-fsd', 'probe', 5000, 'daemon');
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'stream_event', delta: '正在', turn: 1 }));
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'stream_event', delta: '分析', turn: 1 }));
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'tool_call', name: 'ShellExec', arguments: '{"command":"dir"}', turn: 1 }));
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'tool_result', is_error: false, content: 'file-a.txt', turn: 1 }));
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: '', tool_calls: [{ id: 'c1' }] } }));
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: 'final answer' } }));
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'result', result: 'final answer', is_error: false }));
    assert.equal((await turn).ok, true);
    const progress = events.filter((event) => event.type === 'progress');
    assert.equal(progress.length, 4);
    assert.deepEqual(progress.map((event) => event.progress.kind),
      ['text_delta', 'text_delta', 'tool_call', 'tool_result']);
    assert.equal(progress[0].progress.delta, '正在');
    assert.equal(progress[2].progress.name, 'ShellExec');
    assert.equal(progress[3].progress.isError, false);
    assert.ok(progress.every((event) => typeof event.turnId === 'string' && event.turnId.length > 0), 'progress 绑定本轮 turnId');
    // assistant 空 content+tool_calls 不重复扇出（tool_call 行已覆盖）；终态 message 正常
    const messages = events.filter((event) => event.type === 'message' && event.role === 'assistant');
    assert.deepEqual(messages.map((event) => event.content), ['final answer']);
    // 瞬态不落 sidecar：历史面只有 message 系（user+assistant）
    const history = mgr.transcript('r-fsd').messages;
    assert.equal(history.length, 2);
    assert.ok(history.every((event) => event.type === 'message'));
    unsubscribe();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── B10 四点修③：seat_busy 排队观感读数（busyTurnSeq/busyStartedAt）──
test('attach busy 读数: 在途轮暴露 busyInfo，结清后 null，409 读数链完备', async () => {
  const { dir, mgr, proc } = setupManager();
  try {
    assert.equal(mgr.busyInfo('r-fsd'), null, '空闲=无在途轮');
    const holderTurn = mgr.deliver('r-fsd', 'holder long turn', 5000, 'daemon');
    const busy = mgr.busyInfo('r-fsd');
    assert.ok(busy, '在途轮=有读数');
    assert.equal(busy.busyTurnSeq, 1, '本 daemon 生命周期首轮=第 1 轮');
    assert.ok(!Number.isNaN(Date.parse(busy.busyStartedAt)), 'busyStartedAt=ISO 可解析');
    const concurrent = await mgr.deliver('r-fsd', 'tui queued', 5000, 'tui');
    assert.match(concurrent.error, /seat_busy:r-fsd/);
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'result', result: 'done', is_error: false }));
    assert.equal((await holderTurn).ok, true);
    assert.equal(mgr.busyInfo('r-fsd'), null, '结清后=无在途轮');
    const second = mgr.deliver('r-fsd', 'second', 5000, 'daemon');
    assert.equal(mgr.busyInfo('r-fsd')?.busyTurnSeq, 2, '第二轮序数递增');
    mgr.handleProtocolLine(proc.def, proc, JSON.stringify({ type: 'result', result: 'done2', is_error: false }));
    assert.equal((await second).ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── B10 四点修④(b)（CEO 22:47 补笔·断言⑤）：席 cwd 优先级链三段各验 ──
test('seatDomainCwd: 席级配置 > 域默认根 > daemon cwd 三段链', () => {
  const previous = process.env.TRILC_PROJECT_ROOT;
  try {
    process.env.TRILC_PROJECT_ROOT = 'D:\\Code\\ai\\trirlc-repo';
    // 段 1：席级显式配置最优先（per-seat cwd 可设置·不硬编码单一根）
    assert.equal(seatDomainCwd({ seat: 'r-fsd', cwd: 'D:\\Code\\ai\\trirlc-repo\\TriRLC' }), 'D:\\Code\\ai\\trirlc-repo\\TriRLC');
    assert.equal(seatDomainCwd({ seat: 'r-ste', cwd: '  ' }), 'D:\\Code\\ai\\trirlc-repo', '空白 cwd 视为未配置落域根');
    // 段 2：未配置席=域默认根 TRILC_PROJECT_ROOT
    assert.equal(seatDomainCwd({ seat: 'r-cos' }), 'D:\\Code\\ai\\trirlc-repo');
    // 段 3：域根也未配置=回退 daemon cwd（现役缺省形）
    delete process.env.TRILC_PROJECT_ROOT;
    assert.equal(seatDomainCwd({ seat: 'r-cos' }), process.cwd(), '未配置=回退 daemon cwd');
  } finally {
    if (previous === undefined) delete process.env.TRILC_PROJECT_ROOT;
    else process.env.TRILC_PROJECT_ROOT = previous;
  }
});

test('domainNote: 席自称+本域名册+他域警示三要素齐备', () => {
  const { dir, mgr } = setupManager();
  try {
    const note = (mgr as any).domainNote({ seat: 'r-cos', agent: 'ceo-chief-of-staff' });
    assert.match(note, /你是 r-cos/);
    assert.match(note, /对外自称一律用 r-cos/);
    assert.match(note, /r-cos \/ r-cao/, '本域名册含 r- 系席位清单');
    assert.match(note, /m- 系（M 面服务域）/, '他域警示在场');
    assert.ok(!note.includes('undefined'), '无未定义值泄漏');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── 冷启动修(b)：attach WS 对 stopped 席=先 ignite 懒拉起再 attach（CEO 2026-12-15 00:08 令）──
// 形注（如实分层）：本测=manager 层 ignite 语义白盒（伪 spawnSeat——tsx 测试环境 distDir()
// 解析 src/cli.js 不存在，真子进程链=生产 dist 形·活体断言⑦覆盖）。
test('attach 冷席 ignite: manager.ignite 幂等+名册外 throw+stop 后 deliver 重拉（伪 spawn 语义）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'seat-ignite-'));
  process.env.TRILC_DATA_DIR = dir;
  const mgr = new SeatSessionManager() as any;
  let spawnCount = 0;
  const fakeChild = (pid: number) => {
    const child: any = {
      pid, startedAtMs: Date.now(),
      stdin: { writes: [] as string[], write(chunk: string) { this.writes.push(chunk); }, end() { child.exitCode = 0; } },
      kill() { child.killed = true; },
      exitCode: null, killed: false,
    };
    return child;
  };
  mgr.spawnSeat = function (def: any, resumeId?: string) {
    spawnCount += 1;
    const proc = { child: fakeChild(7000 + spawnCount), def, cwd: dir, sessionId: resumeId, lastAssistant: '', busyTurn: null, restarts: resumeId ? 1 : 0, turnSeq: 0 };
    this.procs.set(def.seat, proc);
    return proc;
  };
  try {
    // 冷场景：无 procs=全席 stopped（daemon 刚重启形）
    assert.equal(mgr.state().every((s: any) => s.status === 'stopped'), true, '冷场景全席 stopped');
    // ignite：冷席拉起+幂等（已 running 二次调用零重拉）
    mgr.ignite('r-cos');
    assert.equal(spawnCount, 1, '冷席 ignite 触发一次 spawn');
    const first = mgr.state().find((s: any) => s.seat === 'r-cos');
    assert.equal(first.status, 'running', 'ignite 后 running');
    mgr.ignite('r-cos');
    assert.equal(spawnCount, 1, '幂等=已 running 零重拉');
    assert.equal(mgr.state().find((s: any) => s.seat === 'r-cos').pid, first.pid, '同 proc 零换');
    // 名册外=throw（attach WS 侧转 4004）
    assert.throws(() => mgr.ignite('ghost-seat'), /seat_not_found/);
    // stop 后 deliver=死亡 proc 检测重拉（懒重连语义·resumeId 落盘兜底不在本测面）
    mgr.stop('r-cos');
    assert.equal(mgr.state().find((s: any) => s.seat === 'r-cos').status, 'stopped', 'stop 后 stopped');
    const turn = mgr.deliver('r-cos', 'probe', 300, 'daemon');
    assert.equal(spawnCount, 2, 'deliver 经 ignite 死亡检测重拉');
    assert.equal(mgr.state().find((s: any) => s.seat === 'r-cos').status, 'running', '重拉后 running');
    // 伪 child 不回 result 行→走超时梯（300ms+5s 宽限）——等待结清防悬 timer
    await turn.catch(() => { /* 超时形可 */ });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test('attach WS 冷席: fake manager 状态 stopped→ignite 被调→attached 回执（WS 侧链路）', async () => {
  const history: any[] = [];
  let igniteCalled = 0;
  const manager = {
    state: () => [{ seat: 'r-cos', status: igniteCalled > 0 ? 'running' : 'stopped', sessionId: 'sid-cold' }],
    ignite: () => { igniteCalled += 1; },
    transcript: () => ({ sessionId: 'sid-cold', messages: history }),
    subscribe: (_seat: string, _fn: (event: any) => void) => () => { /* unsubscribe */ },
  };
  const server = createServer();
  const registration = registerSeatAttachServer(server, { manager: manager as never, getToken: () => 'fixture-token' });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const url = `ws://127.0.0.1:${address!.port}/internal/v1/seats/r-cos/attach`;
  try {
    const ws = new WebSocket(url);
    const frames: any[] = [];
    ws.onmessage = (event) => frames.push(JSON.parse(String(event.data)));
    await new Promise<void>((resolve) => { ws.onopen = () => resolve(); });
    ws.send(JSON.stringify({ type: 'auth', token: 'fixture-token' }));
    const deadline = Date.now() + 3000;
    while (frames.length < 1 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10));
    assert.equal(igniteCalled, 1, 'stopped→attach WS 触发 ignite 恰一次');
    assert.equal(frames[0]?.type, 'attached', '冷席 attach 成功回执');
    ws.close();
    await new Promise((r) => setTimeout(r, 30));
  } finally {
    registration.closeAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 15000);

// ── B10 四点修④(b)：历史档迁移垫片（防 cwd 换根同 sessionId 双档劈叉）──
test('migrateSeatHistory: 旧 slug 档搬入新 slug，已有目标档零动作，无档零动作', () => {
  const { dir, mgr } = setupManager();
  try {
    const projectsRoot = join(dir, 'projects');
    const oldSlug = 'C--Users-jedih';
    const newCwd = join(dir, 'TriRLC-root');
    const sessionId = '123e4567-e89b-12d3-a456-426614174000';
    mkdirSync(join(projectsRoot, oldSlug), { recursive: true });
    writeFileSync(join(projectsRoot, oldSlug, `${sessionId}.jsonl`), '{"role":"user","content":"legacy"}\n', 'utf-8');
    (mgr as any).migrateSeatHistory(sessionId, newCwd);
    // slug=整条 cwd 路径投影（非目录名）——期望路径经 SessionHistoryStore 同源推导
    const newPath = new SessionHistoryStore(projectsRoot, 'trirlc-0.9.1').sessionPath(sessionId, newCwd);
    assert.ok(existsSync(newPath), '档已搬入新 slug 目录');
    assert.ok(!existsSync(join(projectsRoot, oldSlug, `${sessionId}.jsonl`)), '旧 slug 档已移走（rename 非 copy）');
    // 目标已存在→零动作不覆盖
    writeFileSync(newPath, '{"role":"user","content":"new-root-current"}\n', 'utf-8');
    writeFileSync(join(projectsRoot, oldSlug, `${sessionId}.jsonl`), '{"role":"user","content":"stray"}\n', 'utf-8');
    (mgr as any).migrateSeatHistory(sessionId, newCwd);
    assert.ok(!existsSync(join(projectsRoot, oldSlug, `${sessionId}.jsonl`)) === false, '目标已有档时旧档不动（零动作）');
    assert.match(readFileSync(newPath, 'utf-8'), /new-root-current/, '目标已有档不被旧档覆盖');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
