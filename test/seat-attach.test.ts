import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SeatSessionManager } from '../src/orchestration/seat-sessions.js';
import { registerSeatAttachServer, seatAttachPath } from '../src/server/seat-attach.js';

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
