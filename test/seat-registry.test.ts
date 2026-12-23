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
    assert.equal(snap.registryVersion, '1.1.0'); // A1 会话字段组投影（minor·向后兼容）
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

  it('A1 会话字段组投影：configVersion/modelProfile/turnBoundaryAt 流过·缺省不投影', () => {
    const states: SeatRuntimeState[] = [
      {
        seat: 'r-fsd', agent: 'full-stack-developer', status: 'running', pid: process.pid, restarts: 0,
        configVersion: 'a1b2c3d4e5f6a7b8',
        modelProfile: { model: 'glm-5.3', wire: 'openai', baseUrl: 'http://127.0.0.1:8460', keyRef: 'glm-main' },
        turnBoundaryAt: '2026-12-24T00:00:00.000Z',
      },
      { seat: 'r-cos', agent: 'ceo-chief-of-staff', status: 'stopped', restarts: 0 },
    ];
    const snap = buildSeatRegistrySnapshot({ states }, 'tg2');
    const fsd = snap.seats[0]!;
    assert.equal(fsd.configVersion, 'a1b2c3d4e5f6a7b8');
    assert.deepEqual(fsd.modelProfile, { model: 'glm-5.3', wire: 'openai', baseUrl: 'http://127.0.0.1:8460', keyRef: 'glm-main' });
    assert.equal(fsd.turnBoundaryAt, '2026-12-24T00:00:00.000Z');
    const cos = snap.seats[1]!;
    assert.equal(cos.configVersion, undefined, '无会话态席不投影会话字段组');
    assert.equal(cos.modelProfile, undefined);
    assert.equal(cos.turnBoundaryAt, undefined);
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
