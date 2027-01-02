// ── 最高会议回合终态指示状态机（A 一期·单仓零改协议·CPO 45f30e106 + CTO 四硬约束 2027-01-02）──
// 痛点（CEO §1771）：activity 刷屏几十行后看不出整个过程完没完成（沉默不是信息·会议室形态）。
// 裁形：
//   - CPO 45f30e106：采 A 一期（含 A2 收敛）+ C 二期数据源升级（B 不采）；
//     ① activityCount>=1 显收束行 + 正交例外「无回复必显 ○」（含 0 activity 静默止链），有正文快回复免行；
//     ② 看门狗 30s ⚠ / 120s ✗，判据=静默时长非总时长（长活跃工具链零误报）；同静默段最多 ⚠+✗ 两记，
//        新活动即消；✗ 行带末活动锚 `✗ <seat> 疑似中断（5 步 · 末活动 120s 前）`；
//     ③ 流内单行态与自回显回执视觉语言统一（两空格缩进+状态符+暗色正文+TT-N3 白名单色码）。
//   - CTO 四硬约束：①独立纯函数模块（本文件）②看门狗定时器必 .unref() 且收束/close 必 clearTimeout
//     ③全部输出经调用方 emitLine(..., true) 保 ❯ 缓冲零光标争抢 ④色码严守 TT-N3 两档亮度白名单。

import { C_DIM, C_RESET } from './thc-meeting.js';

// 严格对齐 TT-N3 两档亮度白名单（零系外色码·零 \x1b[2;3x 复合形）
export const TURN_C_GREEN = '\x1b[32m';
export const TURN_C_YELLOW = '\x1b[33m';
export const TURN_C_RED = '\x1b[31m';

export const DEFAULT_TURN_WARN_MS = 30_000;
export const DEFAULT_TURN_ABORT_MS = 120_000;

export interface TurnWatchdogConfig {
  warnMs: number;
  abortMs: number;
}

export interface SeatTurnState {
  seat: string;
  startedAt: number;
  /** 末次活动/chunk 时刻（ms）——看门狗静默判据唯一基准（长活跃工具链持续刷新，零误报）。 */
  lastActivityAt: number;
  activityCount: number;
  failCount: number;
  chunkStarted: boolean;
  warnEmitted: boolean;
  abortEmitted: boolean;
}

export interface ExplicitTurnEndEvent {
  seat: string;
  outcome: 'done' | 'no_reply' | 'error';
  elapsedMs?: number;
  steps?: number;
  failCount?: number;
  reason?: string;
}

export interface SeatTurnTrackerOptions {
  /** 异步看门狗输出回调（TUI 侧传入 `(line) => emitLine(line, true)` 保 ❯ 缓冲零光标争抢）。 */
  onWatchdog?: (line: string) => void;
  warnMs?: number;
  abortMs?: number;
  nowFn?: () => number;
  /** 定时器注入缝（白盒零等待测试；缺省 setTimeout 并强制 .unref() 防阻塞退出）。 */
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

export interface SeatTurnTracker {
  onActivity: (seat: string, summary: string, nowMs?: number) => void;
  onChunkDelta: (seat: string, nowMs?: number) => void;
  /** 收到他席正式信：有活跃态且 activityCount>=1 返回 ✓/⚠ 收束行并清定时器；否则返回 null（快回复免行）。 */
  onMessage: (seat: string, nowMs?: number) => string | null;
  /** 收到 chunk done：hasBody=false 时无论 activityCount 为 0 或 >=1 均必返回 ○ 无回复行（正交例外）；
   *  hasBody=true 且该席仍处于未收束活跃态（chunk done 先于正式信到达）返回 ✓/⚠ 行防漏；已由 onMessage 收束则返回 null。 */
  onChunkDone: (seat: string, hasBody: boolean, nowMs?: number) => string | null;
  /** C 二期数据源升级预留缝：显式 stopReason/elapsedMs 到达时无缝替换启发式计时器，前端渲染形零变。 */
  onExplicitTurnEnd: (ev: ExplicitTurnEndEvent, nowMs?: number) => string;
  /** 清理全部活跃定时器（rl.on('close') 必调，防泄漏）。 */
  dispose: () => void;
  activeCount: () => number;
  snapshot: (seat: string) => SeatTurnState | null;
}

/** 看门狗阈值解析（env THC_TURN_WARN_MS 缺省 30000 / THC_TURN_ABORT_MS 缺省 120000·兜底三律）。 */
export function resolveTurnWatchdogConfig(
  env: Record<string, string | undefined> = process.env,
): TurnWatchdogConfig {
  const warnRaw = Number(env.THC_TURN_WARN_MS);
  const warnMs = Number.isFinite(warnRaw) && warnRaw >= 1000 ? warnRaw : DEFAULT_TURN_WARN_MS;
  const abortRaw = Number(env.THC_TURN_ABORT_MS);
  const abortMs = Number.isFinite(abortRaw) && abortRaw > warnMs ? abortRaw : Math.max(DEFAULT_TURN_ABORT_MS, warnMs + 1000);
  return { warnMs, abortMs };
}

/** 识别失败工具/失败活动摘要（与 acp-client.ts tool_call_update failed 输出 `失败:` 对齐）。 */
export function isFailedActivitySummary(summary: string): boolean {
  return /失败[:：]/.test(summary) || /\bfailed\b/i.test(summary);
}

export function formatElapsedSec(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  return `${sec}s`;
}

function stepParts(state: Pick<SeatTurnState, 'activityCount' | 'failCount'>): string[] {
  const parts: string[] = [];
  if (state.activityCount > 0) parts.push(`${state.activityCount} 步`);
  if (state.failCount > 0) parts.push(`${state.failCount} 失败`);
  return parts;
}

/** 本轮完成收束行（CPO 裁②：有正文回复且 activityCount===0 返回 null 免行；activityCount>=1 返回 ✓ 或 ⚠ 行）。 */
export function formatTurnDoneLine(
  state: Pick<SeatTurnState, 'seat' | 'startedAt' | 'activityCount' | 'failCount'>,
  nowMs: number = Date.now(),
): string | null {
  if (state.activityCount <= 0) return null;
  const parts = stepParts(state);
  parts.push(formatElapsedSec(nowMs - state.startedAt));
  if (state.failCount > 0) {
    return `  ${TURN_C_YELLOW}⚠${C_RESET} ${C_DIM}${state.seat} 本轮完成（${parts.join(' · ')}）${C_RESET}`;
  }
  return `  ${TURN_C_GREEN}✓${C_RESET} ${C_DIM}${state.seat} 本轮完成（${parts.join(' · ')}）${C_RESET}`;
}

/** 无回复收束行（CPO 正交例外钉死：无论 activityCount 为 0 或 >=1 均必返回 ○ 行——把沉默变信息）。 */
export function formatTurnNoReplyLine(
  state: Pick<SeatTurnState, 'seat' | 'startedAt' | 'activityCount' | 'failCount'>,
  nowMs: number = Date.now(),
): string {
  const parts = stepParts(state);
  parts.push('无回复');
  parts.push(formatElapsedSec(nowMs - state.startedAt));
  return `  ${C_DIM}○ ${state.seat} 本轮结束（${parts.join(' · ')}）${C_RESET}`;
}

/** 30s 静默看门狗行（第 1 记 ⚠：判据=距末次活动静默时长，非总时长）。 */
export function formatTurnWarnLine(
  state: Pick<SeatTurnState, 'seat' | 'lastActivityAt' | 'activityCount' | 'failCount'>,
  nowMs: number = Date.now(),
): string {
  const silentMs = Math.max(0, nowMs - state.lastActivityAt);
  const parts: string[] = [];
  if (state.activityCount > 0) parts.push(`${state.activityCount} 步`);
  if (state.failCount > 0) parts.push(`${state.failCount} 失败`);
  parts.push(`已静默 ${formatElapsedSec(silentMs)}`);
  return `  ${TURN_C_YELLOW}⚠${C_RESET} ${C_DIM}${state.seat} 仍在处理中（${parts.join(' · ')}）${C_RESET}`;
}

/** 120s 静默看门狗行（第 2 记 ✗：严格按 CPO §一.3 带末活动锚 `末活动 Xs 前`）。 */
export function formatTurnAbortLine(
  state: Pick<SeatTurnState, 'seat' | 'lastActivityAt' | 'activityCount' | 'failCount'>,
  nowMs: number = Date.now(),
): string {
  const silentMs = Math.max(0, nowMs - state.lastActivityAt);
  const parts: string[] = [];
  if (state.activityCount > 0) parts.push(`${state.activityCount} 步`);
  if (state.failCount > 0) parts.push(`${state.failCount} 失败`);
  parts.push(`末活动 ${formatElapsedSec(silentMs)} 前`);
  return `  ${TURN_C_RED}✗${C_RESET} ${C_DIM}${state.seat} 疑似中断（${parts.join(' · ')}）${C_RESET}`;
}

/** 显式失败终态行（C 二期预留）。 */
export function formatTurnErrorLine(
  seat: string,
  steps: number,
  elapsedMs: number,
  reason?: string,
): string {
  const parts: string[] = [];
  if (steps > 0) parts.push(`${steps} 步`);
  if (reason && reason.trim()) parts.push(reason.trim());
  parts.push(formatElapsedSec(elapsedMs));
  return `  ${TURN_C_RED}✗${C_RESET} ${C_DIM}${seat} 本轮失败（${parts.join(' · ')}）${C_RESET}`;
}

interface ActiveEntry {
  state: SeatTurnState;
  warnTimer: ReturnType<typeof setTimeout> | null;
  abortTimer: ReturnType<typeof setTimeout> | null;
}

/** 创建多席位回合终态追踪器（per-seat 独立状态机 + 静默看门狗 + .unref() 防退出挂起 + dispose 清理）。 */
export function createSeatTurnTracker(opts: SeatTurnTrackerOptions = {}): SeatTurnTracker {
  const warnMs = opts.warnMs ?? DEFAULT_TURN_WARN_MS;
  const abortMs = opts.abortMs ?? Math.max(DEFAULT_TURN_ABORT_MS, warnMs + 1000);
  const nowFn = opts.nowFn ?? (() => Date.now());
  const rawSetTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h: ReturnType<typeof setTimeout>) => clearTimeout(h));
  const entries = new Map<string, ActiveEntry>();

  const schedule = (fn: () => void, ms: number): ReturnType<typeof setTimeout> => {
    const h = rawSetTimer(fn, ms);
    // CTO 硬约束②：看门狗定时器必 .unref() 防止阻塞 /quit 或进程自然退出
    if (h && typeof (h as { unref?: () => void }).unref === 'function') {
      (h as { unref: () => void }).unref();
    }
    return h;
  };

  const clearEntryTimers = (entry: ActiveEntry): void => {
    if (entry.warnTimer !== null) { clearTimer(entry.warnTimer); entry.warnTimer = null; }
    if (entry.abortTimer !== null) { clearTimer(entry.abortTimer); entry.abortTimer = null; }
  };

  const armWatchdogs = (entry: ActiveEntry): void => {
    clearEntryTimers(entry);
    const seat = entry.state.seat;
    const fireWarn = (): void => {
      entry.warnTimer = null;
      const cur = entries.get(seat);
      if (!cur || cur !== entry || entry.state.warnEmitted || entry.state.abortEmitted) return;
      const t = nowFn();
      const silentMs = t - entry.state.lastActivityAt;
      if (silentMs >= abortMs) {
        // 定时器严重延迟已越过 abortMs：直接升 ✗ 并封顶两记，不连吐刷屏
        entry.state.warnEmitted = true;
        entry.state.abortEmitted = true;
        opts.onWatchdog?.(formatTurnAbortLine(entry.state, t));
        return;
      }
      if (silentMs < warnMs) {
        // Windows setTimeout 偶发早醒 1~15ms：按剩余时长补排，防看门狗静默吞失
        entry.warnTimer = schedule(fireWarn, Math.max(10, warnMs - silentMs));
        return;
      }
      entry.state.warnEmitted = true;
      opts.onWatchdog?.(formatTurnWarnLine(entry.state, t));
    };
    const fireAbort = (): void => {
      entry.abortTimer = null;
      const cur = entries.get(seat);
      if (!cur || cur !== entry || entry.state.abortEmitted) return;
      const t = nowFn();
      const silentMs = t - entry.state.lastActivityAt;
      if (silentMs < abortMs) {
        entry.abortTimer = schedule(fireAbort, Math.max(10, abortMs - silentMs));
        return;
      }
      entry.state.warnEmitted = true;
      entry.state.abortEmitted = true;
      opts.onWatchdog?.(formatTurnAbortLine(entry.state, t));
    };
    entry.warnTimer = schedule(fireWarn, warnMs);
    entry.abortTimer = schedule(fireAbort, abortMs);
  };

  return {
    onActivity(seat: string, summary: string, nowMs?: number): void {
      if (!seat) return;
      const t = nowMs ?? nowFn();
      const failed = isFailedActivitySummary(summary);
      let entry = entries.get(seat);
      if (!entry) {
        entry = {
          state: {
            seat,
            startedAt: t,
            lastActivityAt: t,
            activityCount: 1,
            failCount: failed ? 1 : 0,
            chunkStarted: false,
            warnEmitted: false,
            abortEmitted: false,
          },
          warnTimer: null,
          abortTimer: null,
        };
        entries.set(seat, entry);
      } else {
        entry.state.lastActivityAt = t;
        entry.state.activityCount += 1;
        if (failed) entry.state.failCount += 1;
        // 新活动到达：清零本静默段看门狗标志（CPO 判据②③：新活动即消·长活跃零误报）
        entry.state.warnEmitted = false;
        entry.state.abortEmitted = false;
      }
      armWatchdogs(entry);
    },

    onChunkDelta(seat: string, nowMs?: number): void {
      if (!seat) return;
      const entry = entries.get(seat);
      if (!entry) return;   // 0 activity 快聊天回复不新建活跃态（免收束行防刷屏）
      const t = nowMs ?? nowFn();
      entry.state.lastActivityAt = t;
      entry.state.chunkStarted = true;
      entry.state.warnEmitted = false;
      entry.state.abortEmitted = false;
      armWatchdogs(entry);
    },

    onMessage(seat: string, nowMs?: number): string | null {
      if (!seat) return null;
      const entry = entries.get(seat);
      if (!entry) return null;
      clearEntryTimers(entry);
      entries.delete(seat);
      return formatTurnDoneLine(entry.state, nowMs ?? nowFn());
    },

    onChunkDone(seat: string, hasBody: boolean, nowMs?: number): string | null {
      if (!seat) return null;
      const t = nowMs ?? nowFn();
      const entry = entries.get(seat);
      if (!hasBody) {
        // CPO 正交例外条款钉死：无回复必显 ○（无论 activityCount===0 静默止链还是 >=1 空应答）
        const state: SeatTurnState = entry
          ? entry.state
          : {
              seat,
              startedAt: t,
              lastActivityAt: t,
              activityCount: 0,
              failCount: 0,
              chunkStarted: false,
              warnEmitted: false,
              abortEmitted: false,
            };
        if (entry) {
          clearEntryTimers(entry);
          entries.delete(seat);
        }
        return formatTurnNoReplyLine(state, t);
      }
      if (!entry) return null;   // 已由 onMessage 收束，或 0 activity 快回复免行
      clearEntryTimers(entry);
      entries.delete(seat);
      return formatTurnDoneLine(entry.state, t);
    },

    onExplicitTurnEnd(ev: ExplicitTurnEndEvent, nowMs?: number): string {
      const t = nowMs ?? nowFn();
      const entry = entries.get(ev.seat);
      const prev = entry?.state;
      if (entry) {
        clearEntryTimers(entry);
        entries.delete(ev.seat);
      }
      const elapsedMs = ev.elapsedMs ?? (prev ? Math.max(0, t - prev.startedAt) : 0);
      const steps = ev.steps ?? prev?.activityCount ?? 0;
      const failCount = ev.failCount ?? prev?.failCount ?? 0;
      if (ev.outcome === 'no_reply') {
        return formatTurnNoReplyLine({ seat: ev.seat, startedAt: t - elapsedMs, activityCount: steps, failCount }, t);
      }
      if (ev.outcome === 'error') {
        return formatTurnErrorLine(ev.seat, steps, elapsedMs, ev.reason);
      }
      return formatTurnDoneLine({ seat: ev.seat, startedAt: t - elapsedMs, activityCount: Math.max(1, steps), failCount }, t)
        ?? `  ${TURN_C_GREEN}✓${C_RESET} ${C_DIM}${ev.seat} 本轮完成（${formatElapsedSec(elapsedMs)}）${C_RESET}`;
    },

    dispose(): void {
      for (const entry of entries.values()) clearEntryTimers(entry);
      entries.clear();
    },

    activeCount(): number {
      return entries.size;
    },

    snapshot(seat: string): SeatTurnState | null {
      const e = entries.get(seat);
      return e ? { ...e.state } : null;
    },
  };
}
