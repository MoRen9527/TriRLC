// ── 任务账本最小面测试（DEM-055 批 2 A7·amend16 M1）──
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  registerDirectDispatchTask,
  appendOrchestrationJournal,
  advanceTaskState,
  DIRECT_DISPATCH_FLOW_ID,

} from '../src/orchestration/task-ledger.js';

function newDir(): string {
  return mkdtempSync(join(tmpdir(), 'a7-ledger-'));
}

describe('A7 任务账本最小面 — direct-dispatch 登记+幂等+journal（amend16 M1）', () => {
  it('登记→task_id/flow_id=direct-dispatch/state=accepted·journal 事件 append-only', () => {
    const dir = newDir();
    try {
      const { task, duplicate } = registerDirectDispatchTask(dir, { from: 'tos', message_id: 'mid-1' });
      assert.equal(duplicate, false);
      assert.equal(task.flow_id, DIRECT_DISPATCH_FLOW_ID);
      assert.equal(task.state, 'accepted');
      assert.equal(task.intent, 'default');
      assert.ok(task.task_id.startsWith('task-'));
      appendOrchestrationJournal(dir, { task_id: task.task_id, step_id: 'step-1', event: 'dispatch', from: 'tos', to: 'r-cos', message_id: 'mid-1', outcome: 'sent' });
      const journal = readFileSync(join(dir, 'daemon', 'orchestration-journal.jsonl'), 'utf-8').trim();
      const ev = JSON.parse(journal);
      assert.equal(ev.task_id, task.task_id);
      assert.equal(ev.step_id, 'step-1');
      assert.ok(typeof ev.ts === 'string');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('幂等：同 message_id 重投 → duplicate=true 返原 task_id（不重执行·amend16 M1）', () => {
    const dir = newDir();
    try {
      const first = registerDirectDispatchTask(dir, { from: 'tos', message_id: 'mid-2', idempotency_key: 'idem-1' });
      assert.equal(first.duplicate, false);
      const replay = registerDirectDispatchTask(dir, { from: 'tos', message_id: 'mid-2' });
      assert.equal(replay.duplicate, true);
      assert.equal(replay.task.task_id, first.task.task_id);
      const byKey = registerDirectDispatchTask(dir, { from: 'tos', message_id: 'mid-3', idempotency_key: 'idem-1' });
      assert.equal(byKey.duplicate, true, '同 idempotency_key 也返原 task');
      assert.equal(byKey.task.task_id, first.task.task_id);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('state 推进=追加变更行（append-only 账不覆写）+未知名 task=false', () => {
    const dir = newDir();
    try {
      const { task } = registerDirectDispatchTask(dir, { from: 'tos', message_id: 'mid-4' });
      assert.equal(advanceTaskState(dir, task.task_id, 'done'), true);
      assert.equal(advanceTaskState(dir, 'task-ghost', 'done'), false);
      const lines = readFileSync(join(dir, 'daemon', 'task-ledger.jsonl'), 'utf-8').trim().split('\n');
      assert.equal(lines.length, 2, '两行=登记+推进（append-only）');
      const last = JSON.parse(lines[1]!);
      assert.equal(last.state, 'done');
      assert.equal(last.task_id, task.task_id);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
