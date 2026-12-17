// ceo1217-B1 n3 白盒·R 面 adapter（TriRLC 域）
// 判据照树 brief: 白盒翻译案 + 白名单门过门案（真门 import）+ 存量兼容案
// 跑法: node --import tsx --test test/cron-unified-adapter.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  R_FACE_AT_UNSUPPORTED,
  unifiedJobToRFace, rFaceJobToUnified,
  type UnifiedJobInput,
} from '../src/cron/unified-adapter.js';
import type { CronJob } from '../src/cron/types.js';
import { cronCommandHttpAllowed } from '../src/server/app.js';

function makeRFaceJob(over: Partial<CronJob> = {}): CronJob {
  return {
    id: 'job-1', name: 'n', schedule: { kind: 'every', everyMs: 60000 },
    systemPrompt: '', enabled: true, state: 'idle',
    createdAt: '2026-12-17T02:00:00.000Z', updatedAt: '2026-12-17T03:00:00.000Z',
    runCount: 0, errorCount: 0, ...over,
  };
}

test('UA-01 入向 every 形: schedule 透传+payload 拆装顶层+enabled 透传', () => {
  const r = unifiedJobToRFace({
    name: 'tick', schedule: { kind: 'every', everyMs: 60000 },
    payload: { command: 'echo hi', roleId: 'm-fsd' }, enabled: true,
  });
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.job.schedule, { kind: 'every', everyMs: 60000 });
    assert.equal(r.job.command, 'echo hi');
    assert.equal(r.job.roleId, 'm-fsd');
    assert.equal(r.job.systemPrompt, '');
    assert.equal(r.job.enabled, true);
    assert.equal('name' in r.job, true);
  }
});

test('UA-02 入向 cron 形: cron→expr·timezone→tz（字段名归一翻译）', () => {
  const r = unifiedJobToRFace({
    name: 'dawn', schedule: { kind: 'cron', cron: '0 5 * * *', timezone: 'Asia/Shanghai' },
    payload: { systemPrompt: 'morning patrol' },
  });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.job.schedule, { kind: 'cron', expr: '0 5 * * *', tz: 'Asia/Shanghai' });
});

test('UA-03 入向 at 形拒: ok:false + 具名码 R_FACE_AT_UNSUPPORTED（显式回吐非静默）', () => {
  const r = unifiedJobToRFace({
    name: 'once', schedule: { kind: 'at', atMs: Date.now() + 1000 }, payload: {},
  });
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.code, R_FACE_AT_UNSUPPORTED);
    assert.equal(r.code, 'R_FACE_AT_UNSUPPORTED');
  }
});

test('UA-04 互斥语义 REQ-019: 双携 command+systemPrompt → command 优先·systemPrompt 置空串', () => {
  const r = unifiedJobToRFace({
    name: 'x', schedule: { kind: 'every', everyMs: 1000 },
    payload: { command: 'echo a', systemPrompt: 'should lose' },
  });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.job.command, 'echo a');
    assert.equal(r.job.systemPrompt, '');
  }
});

test('UA-05 systemPrompt 型缺省形: 无 command 无 systemPrompt → 必填槽空串（R 面形兼容）', () => {
  const r = unifiedJobToRFace({ name: 'hb', schedule: { kind: 'every', everyMs: 1000 }, payload: {} });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.job.systemPrompt, '');
    assert.equal('command' in r.job, false);
    assert.equal('roleId' in r.job, false);
  }
});

test('UA-06 出向投影全形: cron+tz/roleId/command/时间 ISO→ms 只读投影', () => {
  const job = makeRFaceJob({
    schedule: { kind: 'cron', expr: '0 5 * * *', tz: 'UTC' },
    systemPrompt: 'patrol', command: 'echo x', roleId: 'm-cos',
    nextRunAt: '2026-12-18T00:00:00.000Z', lastRunAt: '2026-12-17T04:00:00.000Z',
  });
  const u = rFaceJobToUnified(job);
  assert.deepEqual(u.schedule, { kind: 'cron', cron: '0 5 * * *', timezone: 'UTC' });
  assert.deepEqual(u.payload, { command: 'echo x', roleId: 'm-cos', systemPrompt: 'patrol' });
  assert.deepEqual(u.time, {
    createdAtMs: Date.parse('2026-12-17T02:00:00.000Z'),
    updatedAtMs: Date.parse('2026-12-17T03:00:00.000Z'),
    nextRunAtMs: Date.parse('2026-12-18T00:00:00.000Z'),
    lastRunAtMs: Date.parse('2026-12-17T04:00:00.000Z'),
  });
});

test('UA-07 出向空串归一: systemPrompt=\'\'/command=\'\' 不携键（信封噪音零）', () => {
  const u = rFaceJobToUnified(makeRFaceJob({ systemPrompt: '', command: '' }));
  assert.equal('systemPrompt' in u.payload, false);
  assert.equal('command' in u.payload, false);
});

test('UA-08 往返对称: R job → 统一投影 → 入向 → R create 语义全等（时间除外·存量零漂移）', () => {
  const job = makeRFaceJob({
    schedule: { kind: 'cron', expr: '30 4 * * *', tz: 'Asia/Shanghai' },
    systemPrompt: 'patrol', roleId: 'm-fsd', enabled: true,
  });
  const u = rFaceJobToUnified(job);
  const back = unifiedJobToRFace({
    name: job.name, schedule: u.schedule, payload: u.payload, enabled: job.enabled,
  });
  assert.ok(back.ok);
  if (back.ok) {
    assert.deepEqual(back.job.schedule, job.schedule);
    assert.equal(back.job.systemPrompt, job.systemPrompt);
    assert.equal(back.job.roleId, job.roleId);
    assert.equal(back.job.enabled, job.enabled);
    assert.equal('command' in back.job, false);
  }
});

test('UA-09 白名单门过门案: adapter 产形 command 直喂真门 cronCommandHttpAllowed（env 摆布）', () => {
  const r = unifiedJobToRFace({
    name: 'cmd-job', schedule: { kind: 'every', everyMs: 1000 },
    payload: { command: 'npm run patrol' },
  });
  assert.ok(r.ok);
  const cmd = r.ok ? r.job.command : undefined;
  const prev = process.env.TRILC_CRON_COMMAND_ALLOWLIST;
  try {
    // 未配置 = 空集 = fail-closed 一律拒（门语义照守）
    delete process.env.TRILC_CRON_COMMAND_ALLOWLIST;
    assert.equal(cronCommandHttpAllowed(cmd), false);
    // 配置精确等值命中 = 放行
    process.env.TRILC_CRON_COMMAND_ALLOWLIST = 'npm run patrol, other-cmd';
    assert.equal(cronCommandHttpAllowed(cmd), true);
    // 非精确等值（前缀/子串）= 拒（不做前缀通配·门语义）
    process.env.TRILC_CRON_COMMAND_ALLOWLIST = 'npm run patro';
    assert.equal(cronCommandHttpAllowed(cmd), false);
    // 不携 command 的 payload 型 job 不受门影响
    assert.equal(cronCommandHttpAllowed(undefined), true);
  } finally {
    if (prev === undefined) delete process.env.TRILC_CRON_COMMAND_ALLOWLIST;
    else process.env.TRILC_CRON_COMMAND_ALLOWLIST = prev;
  }
});

test('UA-10 存量兼容案: adapter 纯函数零写面——翻译后原 job 对象逐字段不变（store 零触）', () => {
  const job = makeRFaceJob({
    schedule: { kind: 'cron', expr: '*/10 * * * *' },
    systemPrompt: 'legacy', nextRunAt: '2026-12-18T00:00:00.000Z',
    runCount: 5, errorCount: 1, enabled: true, state: 'idle',
  });
  const snapshot = JSON.parse(JSON.stringify(job));
  rFaceJobToUnified(job);
  assert.deepEqual(job, snapshot); // 只读投影·存量零回写（cron-job-state-hygiene 照守）
  // ISO 非法串显式抛（不静默产 NaN 污染对表读数）
  const bad = makeRFaceJob({ createdAt: 'not-an-iso' });
  assert.throws(() => rFaceJobToUnified(bad), /iso_to_ms_invalid/);
});
