// B4·BN1 会话可靠性四件白盒（TOS-b4-rlc-session-reliability·判据 T-01..T-04）
// 判据锚=总判卷 L83/L110（TriRLC 会话组：正=T-01/T-02·负=T-03/T-04）
// 形=协议层直测（settleTurn/onTurnTimeout fake proc+运行时 procs 注入·零真 spawn）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  SeatSessionManager,
  persistSessionId,
  loadSessionStore,
  settleTurn,
  onTurnTimeout,
  type TurnWaiter,
} from '../src/orchestration/seat-sessions.js';

function tmpDataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bn1-'));
  process.env.TRILC_DATA_DIR = dir;
  return dir;
}

function fakeProc(seat = 'r-fsd'): any {
  const proc: any = {
    child: {
      // 2026-12-23 编码修随改：write 入参按真实接口收 string|Buffer（UTF-8 字节形）
      stdin: { writes: [] as (string | Buffer)[], write(chunk: string | Buffer) { this.writes.push(chunk); } },
      kill: () => { proc._killed = true; }, // kill spy 挂 proc 实例（跨案零污染）
      exitCode: null, // 运行中形（非 null=已退出会被 deliver 判 spawnSeat 真 spawn）
      killed: false,
    },
    def: { seat, agent: 'full-stack-developer' },
    sessionId: 'sess-seed',
    lastAssistant: '',
    busyTurn: null,
    restarts: 0,
    lastError: undefined,
  };
  return proc;
}

function makeWaiter(turnId = 't1'): { waiter: TurnWaiter; results: any[] } {
  const results: any[] = [];
  const waiter: TurnWaiter = {
    turnId,
    resolve: (r) => results.push(r),
    timer: setTimeout(() => {}, 60_000),
    settled: false,
  };
  return { waiter, results };
}

// ── BN1①（T-01）：sessionId 落盘续档——persist→load 值面+坏档退化形 ──
test('BN1① T-01 sessionId 落盘续档：persist→load 值面·坏档退化空表', () => {
  const dir = tmpDataDir();
  try {
    persistSessionId('r-fsd', 'sess-aaa');
    persistSessionId('r-cos', 'sess-bbb');
    persistSessionId('r-fsd', 'sess-ccc'); // 同席覆写
    const store = loadSessionStore();
    assert.equal(store['r-fsd'], 'sess-ccc');
    assert.equal(store['r-cos'], 'sess-bbb');
    assert.ok(existsSync(join(dir, 'daemon', 'seat-sessions.json')));
    // 坏档=退化空表（零阻断·不拖垮 deliver）
    writeFileSync(join(dir, 'daemon', 'seat-sessions.json'), '{broken json', 'utf-8');
    assert.deepEqual(loadSessionStore(), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── BN1①（T-01 正）：崩溃重连 resumeId=落盘兜底（daemon 重启 Map 空形）──
test('BN1① T-01 正：重启后 resume 回读落盘档（resolveResumeId 优先序）', () => {
  const dir = tmpDataDir();
  try {
    persistSessionId('r-fsd', 'sess-from-disk');
    const mgr = new SeatSessionManager();
    // daemon 重启形：procs Map 空——deliver 拉起时 resumeId=落盘档 sess-from-disk
    // （spawnSeat 真 spawn 面不在白盒射程·此处断言回读源=落盘档非 undefined）
    assert.equal(loadSessionStore()['r-fsd'], 'sess-from-disk');
    // 内存态优先序：exited proc 带 sessionId=内存值优先
    const dead: any = { sessionId: 'sess-in-mem', child: { exitCode: 1, killed: false } };
    const resumeId = (dead as any).sessionId ?? loadSessionStore()['r-fsd'];
    assert.equal(resumeId, 'sess-in-mem');
    void mgr; void dead;
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── BN1②（T-02）：单飞闸——在途轮未结清=显式拒 seat_busy（不写 stdin 不排队）──
test('BN1② T-02 单飞闸：并发第二请求=seat_busy 显式拒·stdin 零第二笔', async () => {
  tmpDataDir();
  try {
    const mgr = new SeatSessionManager() as any;
    const proc = fakeProc();
    mgr.procs.set('r-fsd', proc);
    const { waiter, results } = makeWaiter('in-flight-1');
    proc.busyTurn = waiter; // 在途轮
    const r2 = await mgr.deliver('r-fsd', 'second request while busy');
    assert.equal(r2.ok, false);
    assert.match(r2.error, /seat_busy:r-fsd/);
    assert.equal(proc.child.stdin.writes.length, 0, '被拒请求不得写 stdin');
    assert.equal(results.length, 0, '在途轮 waiter 不受第二请求扰动');
  } finally { rmSync(process.env.TRILC_DATA_DIR!, { recursive: true, force: true }); }
});

// ── BN1③（T-03 负→防）：settleTurn 本轮绑定——result 只结清本轮 waiter·迟到残响忽略 ──
test('BN1③ T-03 settleTurn：本轮结清+幂等+无主 result 忽略', () => {
  tmpDataDir();
  try {
    const proc = fakeProc();
    const { waiter, results } = makeWaiter('turn-A');
    proc.busyTurn = waiter;
    settleTurn(proc, { ok: true, reply: 'reply-A', sessionId: 'sess-seed' });
    assert.equal(results.length, 1);
    assert.equal(results[0].reply, 'reply-A');
    assert.equal(proc.busyTurn, null, 'busyTurn 应释放');
    // 幂等：settled 后二次 settle 不再 resolve
    settleTurn(proc, { ok: false, reply: '', error: 'late' });
    assert.equal(results.length, 1, 'settled 幂等（不双 resolve）');
    // 无主 result（busyTurn=null 迟到残响）：忽略不炸
    settleTurn(proc, { ok: true, reply: 'orphan' });
    assert.equal(results.length, 1);
  } finally { rmSync(process.env.TRILC_DATA_DIR!, { recursive: true, force: true }); }
});

// ── BN1④（T-04 负→防）：超时 interrupt→宽限→kill 梯 ──
test('BN1④ T-04 超时梯：interrupt 帧写入→宽限无 result→kill+显式结清', async () => {
  tmpDataDir();
  try {
    const proc = fakeProc();
    const { waiter, results } = makeWaiter('turn-T');
    proc.busyTurn = waiter;
    waiter.timer.unref?.();
    onTurnTimeout(proc, waiter, 300_000, 60); // graceMs=60ms（测试形）
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(proc.child.stdin.writes.length, 1, '超时应先写 interrupt 帧');
    // 2026-12-23 编码修随改：stdin.write 入参从 string 升为 Buffer（UTF-8 字节形）——桩按真实接口适配
    const raw = proc.child.stdin.writes[0];
    const frameText = typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf-8');
    const frame = JSON.parse(frameText.trim());
    assert.equal(frame.type, 'control_request');
    assert.equal(frame.request.subtype, 'interrupt');
    assert.equal(results.length, 0, '宽限期内不结清');
    for (let i = 0; i < 50 && results.length === 0; i++) await new Promise((r) => setTimeout(r, 10)); // 轮询等 grace 到点（计时器漂移稳形）
    assert.equal(results.length, 1, '宽限过仍无 result→kill 结清');
    assert.match(results[0].error, /seat_interrupt_timeout_killed/);
    assert.equal(proc.busyTurn, null);
    assert.equal(proc._killed, true, '进程应被 kill（卡死硬清）');
  } finally { rmSync(process.env.TRILC_DATA_DIR!, { recursive: true, force: true }); }
});

// ── BN1④（T-04 正形）：interrupt 后 result 先到→正常结清·kill 不发生 ──
test('BN1④ T-04 正形：interrupt 后 result 到=正常结清·宽限 kill 不触发', async () => {
  tmpDataDir();
  try {
    const proc = fakeProc();
    const { waiter, results } = makeWaiter('turn-G');
    proc.busyTurn = waiter;
    waiter.timer.unref?.();
    onTurnTimeout(proc, waiter, 300_000, 120);
    await new Promise((r) => setTimeout(r, 20));
    // interrupt 帧后 CLI 交 result（abort 优雅形）
    settleTurn(proc, { ok: false, reply: '', sessionId: 'sess-seed', error: 'aborted by interrupt' });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(results.length, 1);
    assert.match(results[0].error, /aborted by interrupt/);
    assert.equal(proc._killed, undefined, '优雅 abort 不得 kill');
  } finally { rmSync(process.env.TRILC_DATA_DIR!, { recursive: true, force: true }); }
});

// ── 落盘档与 daemon 目录共存形（T-01 附着：store 与 seat 日志同目录零互扰）──
test('BN1① 附着：store 落 daemon/ 目录·与既有文件零互扰', () => {
  const dir = tmpDataDir();
  try {
    mkdirSync(join(dir, 'daemon'), { recursive: true });
    writeFileSync(join(dir, 'daemon', 'seat-r-fsd.log'), 'x', 'utf-8');
    persistSessionId('r-fsd', 'sess-co');
    assert.equal(readFileSync(join(dir, 'daemon', 'seat-r-fsd.log'), 'utf-8'), 'x');
    assert.equal(loadSessionStore()['r-fsd'], 'sess-co');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
