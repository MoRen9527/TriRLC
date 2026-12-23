// ── Seat Registry 视图（DEM-055 批 1 P1.3·工单 APPROVE 形）──
// 域 daemon 侧统一席注册投影：roster×procs×busy×live 探针 → registry 快照
// （seat/agent/status/pid/live/busy/sessionId/startedAt/lastReplyAt/restarts/lastError）。
// 纯投影函数（零 IO·pid 活性探针除外）——HTTP 端点挂接随 P3 读面段同窗。
// live 判定：status=running 且 pid 存活（process.kill(pid, 0) 信号探针——ESRCH=死）。

import type { SeatRuntimeState } from '../orchestration/seat-sessions.js';
import type { SessionModelProfile } from '../orchestration/seat-session-store.js';

export interface SeatRegistryEntry {
  seat: string;
  agent: string;
  status: 'running' | 'stopped';
  pid?: number;
  /** pid 存活探针（running 且 pid 在=live；stopped=false）。 */
  live: boolean;
  /** 在途轮（busyTurnSeq>0=busy）。 */
  busy: boolean;
  busyTurnSeq?: number;
  busyStartedAt?: string;
  sessionId?: string;
  startedAt?: string;
  lastReplyAt?: string;
  restarts: number;
  lastError?: string;
  // ── A1 会话字段组（CTO 定形卷 fbb354db5 §二读面投影·registry=读面单向禁回写；
  // keyRef=键引用名非值面·D-46 值面零入投影）──
  configVersion?: string;
  modelProfile?: SessionModelProfile;
  turnBoundaryAt?: string;
}

export interface SeatRegistrySnapshot {
  /** registry 投影版本（域 daemon 侧视图 schema 位·谁改谁签同调）。 */
  registryVersion: string;
  generatedAt: string;
  total: number;
  running: number;
  seats: SeatRegistryEntry[];
}

/** pid 存活探针（零副作用信号 0·Windows/POSIX 通用）。 */
export function isPidAlive(pid: number | undefined): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export interface RegistryProjectionInput {
  states: SeatRuntimeState[];
  busyInfo?: (seat: string) => { busyTurnSeq: number; busyStartedAt: string } | null;
}

/** registry 快照投影（纯函数·busyInfo 缺省不投影 busy 面）。 */
export function buildSeatRegistrySnapshot(input: RegistryProjectionInput, generatedAt = new Date().toISOString()): SeatRegistrySnapshot {
  const seats: SeatRegistryEntry[] = input.states.map((s) => {
    const busy = input.busyInfo?.(s.seat) ?? null;
    return {
      seat: s.seat,
      agent: s.agent,
      status: s.status,
      ...(s.pid !== undefined ? { pid: s.pid } : {}),
      live: s.status === 'running' ? isPidAlive(s.pid) : false,
      busy: busy !== null,
      ...(busy ? { busyTurnSeq: busy.busyTurnSeq, busyStartedAt: busy.busyStartedAt } : {}),
      ...(s.sessionId !== undefined ? { sessionId: s.sessionId } : {}),
      ...(s.startedAt !== undefined ? { startedAt: s.startedAt } : {}),
      ...(s.lastReplyAt !== undefined ? { lastReplyAt: s.lastReplyAt } : {}),
      restarts: s.restarts,
      ...(s.lastError !== undefined ? { lastError: s.lastError } : {}),
      ...(s.configVersion !== undefined ? { configVersion: s.configVersion } : {}),
      ...(s.modelProfile !== undefined ? { modelProfile: s.modelProfile } : {}),
      ...(s.turnBoundaryAt !== undefined ? { turnBoundaryAt: s.turnBoundaryAt } : {}),
    };
  });
  return {
    registryVersion: '1.1.0', // A1：会话字段组投影（可选字段向后兼容·minor bump·FSD 签 2026-12-24）
    generatedAt,
    total: seats.length,
    running: seats.filter((s) => s.status === 'running').length,
    seats,
  };
}
