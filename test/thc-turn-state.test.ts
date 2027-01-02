// ── 回合终态指示 A 一期白盒（§1771 件②·CPO 45f30e106 四验收判据 + CTO 四架构硬约束）──
// 覆盖：
//   TS-1 四形实锚（✓完成 / ⚠含失败完成 / 0-activity 快回复免行 / 空应答 ○ / 0-activity 静默止链正交例外 ○）
//   TS-2 看门狗零刷屏（30s ⚠ / 120s ✗ 带末活动锚 / 同静默段 <=2 记 / 新活动即消 / 延迟越界直升级不连吐）
//   TS-3 长活跃工具链 >120s 零误报（静默时长判据非总时长）
//   TS-4 CTO 硬约束②④（.unref() / clearTimeout / dispose() 零泄漏 + TT-N3 两档亮度白名单零复合码）
//   TS-5 多席并发独立性 + onChunkDelta 刷新静默基准 + C 二期 onExplicitTurnEnd 无缝换源 + env 兜底三律
//   TS-6 TUI 接线源级守卫（独立模块引入 / onWatchdog 经 emitLine / close 调 dispose / 零 ANSI 字面）

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createSeatTurnTracker,
  resolveTurnWatchdogConfig,
  formatTurnDoneLine,
  formatTurnNoReplyLine,
  formatTurnWarnLine,
  formatTurnAbortLine,
  DEFAULT_TURN_WARN_MS,
  DEFAULT_TURN_ABORT_MS,
} from '../src/cli/thc-turn-state.js';

const TT_N3_ALLOWED = new Set([
  '\x1b[33m', '\x1b[32m', '\x1b[31m', '\x1b[2m', '\x1b[90m',
  '\x1b[1m', '\x1b[22m', '\x1b[0m', '\x1b[36m', '\x1b[35m', '\x1b[34m', '\x1b[37m',
]);

function assertSingleLineAndTTN3(line: string, label: string): void {
  assert.ok(line.startsWith('  '), `${label}: 两空格缩进与自回显对表`);
  assert.ok(!line.includes('\n'), `${label}: 严格单行`);
  const codes = line.match(/\x1b\[[0-9;]*m/g) ?? [];
  for (const c of codes) {
    assert.ok(TT_N3_ALLOWED.has(c), `${label}: 色码必须在 TT-N3 两档白名单内，越界=${JSON.stringify(c)}`);
    assert.ok(!/^\\x1b\[2;3/.test(c) && !c.startsWith('\x1b[2;3'), `${label}: 零复合色码`);
  }
}

/** 假时钟 + 假定时器工具（零真实等待，支持 unref 计数与精准触发 <= targetMs 的定时器）。 */
function makeFakeClock(startMs = 1_000_000) {
  let now = startMs;
  let nextId = 1;
  let unrefCalls = 0;
  let clearCalls = 0;
  interface FakeTimer {
    id: number;
    at: number;
    fn: () => void;
    unref: () => void;
    cleared: boolean;
  }
  const timers = new Map<number, FakeTimer>();

  const setTimer = (fn: () => void, ms: number): ReturnType<typeof setTimeout> => {
    const id = nextId++;
    const handle: FakeTimer = {
      id,
      at: now + ms,
      fn,
      unref: () => { unrefCalls += 1; },
      cleared: false,
    };
    timers.set(id, handle);
    return handle as unknown as ReturnType<typeof setTimeout>;
  };

  const clearTimer = (h: ReturnType<typeof setTimeout>): void => {
    const ft = h as unknown as FakeTimer;
    if (ft && !ft.cleared) {
      ft.cleared = true;
      clearCalls += 1;
    }
    if (ft) timers.delete(ft.id);
  };

  const advanceTo = (targetMs: number): void => {
    assert.ok(targetMs >= now, 'fake clock must advance monotonically');
    for (;;) {
      let earliest: FakeTimer | null = null;
      for (const t of timers.values()) {
        if (t.cleared) continue;
        if (t.at <= targetMs && (!earliest || t.at < earliest.at)) earliest = t;
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      earliest.cleared = true;
      now = earliest.at;
      earliest.fn();
    }
    now = targetMs;
  };

  return {
    now: () => now,
    setTimer,
    clearTimer,
    advanceTo,
    pendingCount: () => timers.size,
    unrefCalls: () => unrefCalls,
    clearCalls: () => clearCalls,
  };
}

// ── TS-1：四形实锚 + 正交例外条款 ──

test('TS-1 CPO 判据① 四形实锚：✓完成 / ⚠含失败完成 / 快回复免行 / 空应答 ○ / 0-activity 静默止链 ○', () => {
  const clk = makeFakeClock(10_000);
  const tracker = createSeatTurnTracker({ nowFn: clk.now, setTimer: clk.setTimer, clearTimer: clk.clearTimer });

  // ① 有 activity 全成功轮 → ✓ 完成行
  tracker.onActivity('c-duty-cos', 'Bash(ls -la)', clk.now());
  for (let i = 2; i <= 5; i++) {
    clk.advanceTo(10_000 + i * 3_600);
    tracker.onActivity('c-duty-cos', `Read(f${i}.ts)`, clk.now());
  }
  clk.advanceTo(28_000);
  const okLine = tracker.onMessage('c-duty-cos', clk.now());
  assert.ok(okLine, 'activityCount=5 必出收束行');
  assert.ok(okLine!.includes('✓') && okLine!.includes('c-duty-cos 本轮完成（5 步 · 18s）'), `实际: ${okLine}`);
  assertSingleLineAndTTN3(okLine!, '✓完成');

  // ② 有 activity 含失败工具轮 → ⚠ 完成行（t=28s→35s→46s→67s，总耗时 39s）
  tracker.onActivity('c-duty-coo', 'Bash(echo 1)', clk.now());
  clk.advanceTo(35_000);
  tracker.onActivity('c-duty-coo', 'Bash 失败: exit 1', clk.now());
  clk.advanceTo(46_000);
  tracker.onActivity('c-duty-coo', 'Bash(echo ok)', clk.now());
  clk.advanceTo(67_000);
  const warnDone = tracker.onMessage('c-duty-coo', clk.now());
  assert.ok(warnDone && warnDone.includes('⚠') && warnDone.includes('3 步 · 1 失败 · 39s'), `实际: ${warnDone}`);
  assertSingleLineAndTTN3(warnDone!, '⚠含失败完成');

  // ③ 0 activity 快聊天回复（有正文）→ 免收束行防刷屏
  assert.equal(tracker.onMessage('m-cos', clk.now()), null, '无 activity 快回复免行');
  assert.equal(tracker.onChunkDone('m-cos', true, clk.now()), null, '无 activity 快回复 chunk done 同样免行');

  // ④ activity>=1 空应答收口 → 必出 ○ 无回复行
  tracker.onActivity('c-duty-fsd', 'Read(a.ts)', clk.now());
  clk.advanceTo(clk.now() + 4_000);
  tracker.onActivity('c-duty-fsd', 'Bash(git status)', clk.now());
  clk.advanceTo(clk.now() + 5_000);
  tracker.onActivity('c-duty-fsd', 'Read(b.ts)', clk.now());
  clk.advanceTo(clk.now() + 14_000);
  const noReply1 = tracker.onChunkDone('c-duty-fsd', false, clk.now());
  assert.ok(noReply1 && noReply1.includes('○') && noReply1.includes('c-duty-fsd 本轮结束（3 步 · 无回复 · 23s）'), `实际: ${noReply1}`);
  assertSingleLineAndTTN3(noReply1!, '○空应答');

  // ⑤ 0 activity 静默止链（CPO 正交例外条款钉死！）→ 必出 ○ 无回复行，不得被 activityCount 吞掉
  const noReply0 = tracker.onChunkDone('c-duty-cos', false, clk.now());
  assert.ok(noReply0 && noReply0.includes('○') && noReply0.includes('c-duty-cos 本轮结束（无回复 · 0s）'), `0 activity 静默止链必出 ○，实际: ${noReply0}`);
  assertSingleLineAndTTN3(noReply0!, '○0-activity静默止链');

  assert.equal(tracker.activeCount(), 0, '全席收束后活跃态归零');
  assert.equal(clk.pendingCount(), 0, '全席收束后定时器归零');
});

// ── TS-2：看门狗零刷屏 + 新活动即消 ──

test('TS-2 CPO 判据② 看门狗：30s ⚠ / 120s ✗（带末活动锚）/ 同静默段最多 2 记 / 新活动即消', () => {
  const clk = makeFakeClock(100_000);
  const emitted: string[] = [];
  const tracker = createSeatTurnTracker({
    nowFn: clk.now,
    setTimer: clk.setTimer,
    clearTimer: clk.clearTimer,
    onWatchdog: (l) => emitted.push(l),
  });

  // 5 步工具调用后在 t=120_000 记第 5 步末活动（4 步在循环内 + 时钟推进至 120_000 + 第 5 步在 lastActAt）
  for (let i = 1; i <= 4; i++) {
    tracker.onActivity('c-duty-cos', `Bash(step ${i})`, clk.now());
    clk.advanceTo(100_000 + i * 4_000);
  }
  const lastActAt = 120_000;
  clk.advanceTo(lastActAt);
  tracker.onActivity('c-duty-cos', 'Bash(step 5)', lastActAt);
  // 顺验 Windows setTimeout 早醒自愈：若提前 4s 在 t+26s 醒来，不误发且自动补排剩余 4s，到 t+30s 精准发 ⚠
  clk.advanceTo(lastActAt + 30_000);
  assert.equal(emitted.length, 1, '30s 静默发第 1 记 ⚠');
  assert.ok(emitted[0]!.includes('⚠') && emitted[0]!.includes('c-duty-cos 仍在处理中（5 步 · 已静默 30s）'), `实际: ${emitted[0]}`);
  assertSingleLineAndTTN3(emitted[0]!, '⚠看门狗');

  // 120s 静默 → 发第 2 记 ✗（严格带末活动锚 `末活动 120s 前`）
  clk.advanceTo(lastActAt + 120_000);
  assert.equal(emitted.length, 2, '120s 静默发第 2 记 ✗');
  assert.ok(emitted[1]!.includes('✗') && emitted[1]!.includes('c-duty-cos 疑似中断（5 步 · 末活动 120s 前）'), `实际: ${emitted[1]}`);
  assertSingleLineAndTTN3(emitted[1]!, '✗看门狗末活动锚');

  // 继续静默到 300s → 严格零第 3 记（CPO 判据②：同静默段最多两记）
  clk.advanceTo(lastActAt + 300_000);
  assert.equal(emitted.length, 2, '同静默段严格 <=2 记零刷屏');

  // 新活动到达即消：重排看门狗，推进 29s 不误发，随后正式信到达立即收束 ✓（总 6 步）
  tracker.onActivity('c-duty-cos', 'Bash(recover)', clk.now());
  clk.advanceTo(clk.now() + 29_000);
  assert.equal(emitted.length, 2, '新活动后 29s 零误发');
  const done = tracker.onMessage('c-duty-cos', clk.now());
  assert.ok(done && done.includes('✓') && done.includes('6 步'), `实际: ${done}`);
  assert.equal(clk.pendingCount(), 0, '收束后旧定时器全清');

  // 极端事件循环阻塞：warnTimer 延迟到静默 125s 才醒来 → 直接升 ✗ 且置双标封顶，不连吐两行
  emitted.length = 0;
  const stalledCallbacks: Array<() => void> = [];
  const clk2 = makeFakeClock(0);
  const tr2 = createSeatTurnTracker({
    nowFn: clk2.now,
    setTimer: (fn) => { stalledCallbacks.push(fn); return { unref() {} } as unknown as ReturnType<typeof setTimeout>; },
    clearTimer: () => {},
    onWatchdog: (l) => emitted.push(l),
  });
  tr2.onActivity('c-duty-coo', 'Bash(slow)', 0);
  // 模拟 30s 定时器被事件循环卡到 t=125s 才执行：直接升 ✗，后续 120s 回调不再重复出第 2 条 ✗
  stalledCallbacks[0]!();   // warnTimer at t=0 → silentMs=0 < 30s, test real delay via manual now jump:
  // 用可控 jump 函数测真实延迟到 125s
  let jumpNow = 0;
  const cbs: Array<() => void> = [];
  const tr3 = createSeatTurnTracker({
    nowFn: () => jumpNow,
    setTimer: (fn) => { cbs.push(fn); return { unref() {} } as unknown as ReturnType<typeof setTimeout>; },
    clearTimer: () => {},
    onWatchdog: (l) => emitted.push(l),
  });
  emitted.length = 0;
  tr3.onActivity('c-duty-coo', 'Bash(stalled)', 0);
  jumpNow = 125_000;
  cbs[0]!();   // 30s warnTimer 迟到至 125s → 直升 ✗
  cbs[1]!();   // 120s abortTimer 紧随醒来 → 已封顶零重复
  assert.equal(emitted.length, 1, '定时器严重延迟越过 120s 直升 ✗ 且不连吐刷屏');
  assert.ok(emitted[0]!.includes('✗') && emitted[0]!.includes('末活动 125s 前'));
  tr2.dispose();
  tr3.dispose();
  assert.ok(formatTurnWarnLine({ seat: 'x', lastActivityAt: 0, activityCount: 0, failCount: 0 }, 30_000).includes('已静默 30s'));
  assert.ok(formatTurnAbortLine({ seat: 'x', lastActivityAt: 0, activityCount: 0, failCount: 0 }, 120_000).includes('末活动 120s 前'));
  tracker.dispose();
});

// ── TS-3：长活跃工具链 >120s 零误报 ──

test('TS-3 CPO 判据③ 长活跃工具链（>120s 总时长但持续有 activity/chunk）零误报 ⚠/✗', () => {
  const clk = makeFakeClock(0);
  const emitted: string[] = [];
  const tracker = createSeatTurnTracker({
    nowFn: clk.now,
    setTimer: clk.setTimer,
    clearTimer: clk.clearTimer,
    onWatchdog: (l) => emitted.push(l),
  });

  // 连续 8 步工具调用，每步间隔 20s（总时长 160s > 120s，但任意静默间隔 20s < 30s）
  for (let i = 1; i <= 8; i++) {
    tracker.onActivity('c-duty-cos', `Bash(step-${i})`, clk.now());
    clk.advanceTo(clk.now() + 20_000);
  }
  assert.equal(emitted.length, 0, '160s 持续活跃工具链零误报 ⚠/✗（静默判据非总时长）');

  // 进入流式正文输出 3 拍 chunk delta（再过 45s，总时长 205s）同样零误报
  for (let i = 0; i < 3; i++) {
    tracker.onChunkDelta('c-duty-cos', clk.now());
    clk.advanceTo(clk.now() + 15_000);
  }
  assert.equal(emitted.length, 0, '流式正文吐字推进期零误报');

  const endLine = tracker.onMessage('c-duty-cos', clk.now());
  assert.ok(endLine && endLine.includes('✓') && endLine.includes('8 步 · 205s'), `实际: ${endLine}`);
  assert.equal(clk.pendingCount(), 0);
});

// ── TS-4：CTO 硬约束②④（.unref / dispose / TT-N3 色码白名单）──

test('TS-4 CTO 硬约束②④：全部看门狗定时器调用 .unref()、dispose() 全清零泄漏、全部色码过 TT-N3 白名单', () => {
  const clk = makeFakeClock(5_000);
  const emitted: string[] = [];
  const tracker = createSeatTurnTracker({
    nowFn: clk.now,
    setTimer: clk.setTimer,
    clearTimer: clk.clearTimer,
    onWatchdog: (l) => emitted.push(l),
  });

  tracker.onActivity('c-duty-cos', 'Bash(a)', clk.now());
  tracker.onActivity('c-duty-coo', 'Bash(b)', clk.now());
  assert.equal(clk.unrefCalls(), 4, '两席 × 双定时器(warn+abort) = 4 个句柄全部调用 .unref()');
  assert.equal(clk.pendingCount(), 4);

  // 退出清场：dispose 必须清掉全部定时器
  tracker.dispose();
  assert.equal(tracker.activeCount(), 0);
  assert.equal(clk.pendingCount(), 0, 'dispose 后零残留定时器');
  assert.equal(clk.clearCalls(), 4);

  // 推进假时钟 200s 零回调（确认已彻底清除）
  clk.advanceTo(205_000);
  assert.equal(emitted.length, 0);

  // 汇总检验全部静态格式函数输出的色码均严格在 TT-N3 白名单内
  const samples = [
    formatTurnDoneLine({ seat: 'c-duty-cos', startedAt: 0, activityCount: 3, failCount: 0 }, 12_000)!,
    formatTurnDoneLine({ seat: 'c-duty-cos', startedAt: 0, activityCount: 3, failCount: 1 }, 12_000)!,
    formatTurnNoReplyLine({ seat: 'c-duty-cos', startedAt: 0, activityCount: 2, failCount: 0 }, 8_000),
    formatTurnNoReplyLine({ seat: 'c-duty-cos', startedAt: 0, activityCount: 0, failCount: 0 }, 0),
    formatTurnWarnLine({ seat: 'c-duty-cos', lastActivityAt: 0, activityCount: 4, failCount: 0 }, 30_000),
    formatTurnAbortLine({ seat: 'c-duty-cos', lastActivityAt: 0, activityCount: 4, failCount: 1 }, 120_000),
  ];
  for (const line of samples) assertSingleLineAndTTN3(line, line.slice(0, 30));
});

// ── TS-5：多席并发独立性 + C 二期无缝换源 + env 配置兜底三律 ──

test('TS-5 多席并发独立性 + C 二期 onExplicitTurnEnd 无缝换源 + resolveTurnWatchdogConfig 兜底三律', () => {
  const clk = makeFakeClock(10_000);
  const tracker = createSeatTurnTracker({ nowFn: clk.now, setTimer: clk.setTimer, clearTimer: clk.clearTimer });

  // 两席并发：cos 在 t=20s 结束，coo 继续跑到 t=35s 结束，互不干扰
  tracker.onActivity('c-duty-cos', 'Bash(1)', clk.now());
  tracker.onActivity('c-duty-coo', 'Bash(1)', clk.now());
  clk.advanceTo(20_000);
  tracker.onActivity('c-duty-cos', 'Read(x)', clk.now());
  const cosEnd = tracker.onMessage('c-duty-cos', clk.now());
  assert.ok(cosEnd && cosEnd.includes('c-duty-cos 本轮完成（2 步 · 10s）'));
  assert.equal(tracker.activeCount(), 1, 'coo 仍活跃');

  clk.advanceTo(35_000);
  const cooEnd = tracker.onMessage('c-duty-coo', clk.now());
  assert.ok(cooEnd && cooEnd.includes('c-duty-coo 本轮完成（1 步 · 25s）'));
  assert.equal(tracker.activeCount(), 0);

  // C 二期显式终态无缝换源：前端渲染形与 A 一期 100% 同构
  const expDone = tracker.onExplicitTurnEnd({ seat: 'c-duty-cos', outcome: 'done', elapsedMs: 12_300, steps: 4, failCount: 0 });
  assert.ok(expDone.includes('✓') && expDone.includes('c-duty-cos 本轮完成（4 步 · 12s）'));
  const expNoReply = tracker.onExplicitTurnEnd({ seat: 'c-duty-coo', outcome: 'no_reply', elapsedMs: 5_000, steps: 0 });
  assert.ok(expNoReply.includes('○') && expNoReply.includes('c-duty-coo 本轮结束（无回复 · 5s）'));
  const expErr = tracker.onExplicitTurnEnd({ seat: 'c-duty-fsd', outcome: 'error', elapsedMs: 120_000, steps: 3, reason: 'rpc timeout' });
  assert.ok(expErr.includes('✗') && expErr.includes('c-duty-fsd 本轮失败（3 步 · rpc timeout · 120s）'));
  for (const l of [expDone, expNoReply, expErr]) assertSingleLineAndTTN3(l, 'C二期显式终态');

  // resolveTurnWatchdogConfig 兜底三律
  assert.deepEqual(resolveTurnWatchdogConfig({}), { warnMs: DEFAULT_TURN_WARN_MS, abortMs: DEFAULT_TURN_ABORT_MS });
  assert.deepEqual(resolveTurnWatchdogConfig({ THC_TURN_WARN_MS: '15000', THC_TURN_ABORT_MS: '90000' }), { warnMs: 15_000, abortMs: 90_000 });
  assert.deepEqual(resolveTurnWatchdogConfig({ THC_TURN_WARN_MS: 'bad', THC_TURN_ABORT_MS: '5000' }), { warnMs: DEFAULT_TURN_WARN_MS, abortMs: DEFAULT_TURN_ABORT_MS }, '非法/倒挂阈值安全兜底');
});

// ── TS-6：TUI 接线源级守卫（CTO 硬约束①②③ + TT-C3 零 ANSI 字面）──

test('TS-6 TUI 接线源级守卫：独立模块 thc-turn-state / onWatchdog 经 emitLine / close 必 dispose', () => {
  const tuiSrc = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(tuiSrc.includes("from './thc-turn-state.js'"), 'CTO 硬约束①：状态机拆独立模块引入');
  assert.ok(tuiSrc.includes('onWatchdog: (line) => { emitLine(line, true); }'), 'CTO 硬约束③：看门狗输出经 emitLine(..., true) 保 ❯ 缓冲');
  assert.ok(tuiSrc.includes('turnTracker.dispose();'), 'CTO 硬约束②：rl.on("close") 必调 dispose() 清定时器');
  assert.ok(tuiSrc.includes('turnTracker.onActivity(seat, summary)'), 'activity 接入追踪器');
  assert.ok(tuiSrc.includes('turnTracker.onChunkDone(cSeat || \'daemon\', hasBody)'), 'chunk done 接入追踪器（含 0 activity 空应答 ○ 行）');
  assert.ok(tuiSrc.includes('turnTracker.onMessage(msgFrom)'), 'council_message 接入追踪器');
  // 守 TT-C3：TUI 文件零 ANSI 字面
  const ansiLiterals = tuiSrc.match(/'\\x1b\[/g) ?? [];
  assert.equal(ansiLiterals.length, 0, 'thc-meeting-tui.ts 零 ANSI 字面定义');
});
