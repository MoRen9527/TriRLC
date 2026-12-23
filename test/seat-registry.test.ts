// ── Seat Registry 视图测试（DEM-055 批 1 P1.3）──
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeatRegistrySnapshot, isPidAlive } from '../src/contracts/seat-registry.js';
import type { SeatRuntimeState } from '../src/orchestration/seat-sessions.js';

describe('P1.3 seat registry — 统一投影快照', () => {
  it('running+stopped 混合投影：live 探针/busy 面/字段随形', () => {
    const states: SeatRuntimeState[] = [
      { seat: 'r-cos', agent: 'ceo-chief-of-staff', status: 'running', pid: process.pid, sessionId: 's1', startedAt: 't0', lastReplyAt: 't1', restarts: 0 },
      { seat: 'r-fsd', agent: 'full-stack-developer', status: 'stopped', restarts: 2, lastError: 'boom' },
    ];
    const snap = buildSeatRegistrySnapshot({
      states,
      busyInfo: (seat) => seat === 'r-cos' ? { busyTurnSeq: 3, busyStartedAt: 'tb' } : null,
    }, 'tg');
    assert.equal(snap.registryVersion, '1.0.0');
    assert.equal(snap.total, 2);
    assert.equal(snap.running, 1);
    assert.equal(snap.generatedAt, 'tg');
    const cos = snap.seats[0]!;
    assert.equal(cos.live, true, 'process.pid 自探=活');
    assert.equal(cos.busy, true);
    assert.equal(cos.busyTurnSeq, 3);
    const fsd = snap.seats[1]!;
    assert.equal(fsd.live, false);
    assert.equal(fsd.busy, false);
    assert.equal(fsd.restarts, 2);
    assert.equal(fsd.lastError, 'boom');
    assert.equal(fsd.pid, undefined);
  });

  it('isPidAlive 边界：0/负数/不存在 pid=false；自进程 pid=true', () => {
    assert.equal(isPidAlive(0), false);
    assert.equal(isPidAlive(-1), false);
    assert.equal(isPidAlive(undefined), false);
    assert.equal(isPidAlive(999999999), false);
    assert.equal(isPidAlive(process.pid), true);
  });

  it('busyInfo 缺省=busy 面不投影（false·无 busyTurnSeq）', () => {
    const snap = buildSeatRegistrySnapshot({ states: [{ seat: 'x', agent: 'a', status: 'running', pid: process.pid, restarts: 0 }] });
    assert.equal(snap.seats[0]!.busy, false);
    assert.equal(snap.seats[0]!.busyTurnSeq, undefined);
  });
});
