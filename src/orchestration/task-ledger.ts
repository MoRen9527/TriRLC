// ── 任务账本最小面（DEM-055 批 2 A7·amend16 M1 定形·YAGNI 裁）──
// CTO amend16 意见①：总编排试点只做 direct-dispatch 单步 flow + ledger（不猜）。
// 三锚：task_id ↔ step_id ↔ message_id（全链可引用）；调度 journal append-only
// （orchestration-journal.jsonl·§二表形：ts/task_id/step_id/event/from/to/message_id/outcome）。
// 纯写面+读面（D-46：payload/summary 不落值面敏感·摘要截断）。

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** direct-dispatch 单步 flow（试点唯一 flow·amend16 M1：intent=default → 别名）。 */
export const DIRECT_DISPATCH_FLOW_ID = 'direct-dispatch';

export interface TaskLedgerTask {
  task_id: string;
  from: string;
  intent: string;
  flow_id: string;
  state: 'accepted' | 'dispatched' | 'done' | 'failed';
  message_id?: string;
  created_at: string;
  updated_at: string;
}

export interface OrchestrationJournalEvent {
  ts: string;
  task_id: string;
  step_id: string;
  event: string;
  from: string;
  to: string;
  message_id: string;
  outcome: string;
}

function ledgerPathFor(dataDir: string): string {
  return join(dataDir, 'daemon', 'task-ledger.jsonl');
}

function orchestrationJournalPathFor(dataDir: string): string {
  return join(dataDir, 'daemon', 'orchestration-journal.jsonl');
}

function appendJsonl(path: string, obj: unknown): void {
  mkdirSync(join(path, '..'), { recursive: true });
  appendFileSync(path, JSON.stringify(obj) + '\n', 'utf-8');
}

/** 登记 direct-dispatch 任务（tasks/submit 语义登记入口·幂等=idempotency_key 由调用方持有返原 task_id）。 */
export function registerDirectDispatchTask(
  dataDir: string,
  input: { from: string; intent?: string; message_id: string; idempotency_key?: string },
): { task: TaskLedgerTask; duplicate: boolean } {
  const now = new Date().toISOString();
  // 幂等：同 message_id 已登记 → 返原 task（不重执行·amend16 M1 idempotency 形）
  if (existsSync(ledgerPathFor(dataDir))) {
    const raw = readFileSync(ledgerPathFor(dataDir), 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const t = JSON.parse(line) as TaskLedgerTask & { idempotency_key?: string };
        if (t.message_id === input.message_id || (input.idempotency_key && t.idempotency_key === input.idempotency_key)) {
          return { task: t, duplicate: true };
        }
      } catch { /* 撕裂行容忍 */ }
    }
  }
  const task: TaskLedgerTask & { idempotency_key?: string } = {
    task_id: `task-${randomUUID()}`,
    from: input.from,
    intent: input.intent ?? 'default',
    flow_id: DIRECT_DISPATCH_FLOW_ID,
    state: 'accepted',
    message_id: input.message_id,
    created_at: now,
    updated_at: now,
  };
  if (input.idempotency_key) task.idempotency_key = input.idempotency_key;
  appendJsonl(ledgerPathFor(dataDir), task);
  return { task, duplicate: false };
}

/** 调度 journal 事件追加（append-only·§二表形）。 */
export function appendOrchestrationJournal(dataDir: string, event: Omit<OrchestrationJournalEvent, 'ts'> & { ts?: string }): void {
  appendJsonl(orchestrationJournalPathFor(dataDir), { ...event, ts: event.ts ?? new Date().toISOString() });
}

/** 任务 state 推进（账本尾行更新=追加 state 变更行·append-only 账不覆写）。 */
export function advanceTaskState(dataDir: string, taskId: string, nextState: TaskLedgerTask['state']): boolean {
  if (!existsSync(ledgerPathFor(dataDir))) return false;
  const raw = readFileSync(ledgerPathFor(dataDir), 'utf-8');
  let hit: TaskLedgerTask | null = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const t = JSON.parse(line) as TaskLedgerTask;
      if (t.task_id === taskId) hit = t;
    } catch { /* 撕裂行容忍 */ }
  }
  if (!hit) return false;
  appendJsonl(ledgerPathFor(dataDir), { ...hit, state: nextState, updated_at: new Date().toISOString() });
  return true;
}
