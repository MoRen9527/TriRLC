// ── Message Journal（DEM-055 批 1 P1.2·v1 卷定形）──
// daemon 侧消息 journal：jsonl（ts/from/to/summary/message_id/outcome）——
// COS 台账对表面+message_id 全链审计键；幂等=同 message_id 双投抑制（内存 index）。
// D-46：summary 截断面（≤200）·值面 token 一律不落（调用方不得传）。

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface MessageJournalEntry {
  ts: string;
  from: string;
  to: string;
  summary: string;
  message_id: string;
  outcome: 'delivered' | 'duplicate_suppressed' | 'failed';
}

export function journalPathFor(dataDir: string): string {
  return join(dataDir, 'daemon', 'message-journal.jsonl');
}

/** journal 追加（显式 utf-8·jsonl 尾行·daemon 目录缺省自建）。 */
export function appendMessageJournal(dataDir: string, entry: MessageJournalEntry): void {
  const path = journalPathFor(dataDir);
  mkdirSync(join(dataDir, 'daemon'), { recursive: true });
  const line = JSON.stringify({ ...entry, summary: entry.summary.slice(0, 200) }) + '\n';
  appendFileSync(path, line, 'utf-8');
}

/** journal 内存 index：启动加载既有 message_id 集（幂等查重面）+record 同步更新。 */
export class MessageJournalIndex {
  private seen = new Set<string>();

  constructor(dataDir: string) {
    const path = journalPathFor(dataDir);
    if (!existsSync(path)) return;
    try {
      const raw = readFileSync(path, 'utf-8');
      for (const line of raw.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const obj = JSON.parse(line) as { message_id?: unknown };
          if (typeof obj.message_id === 'string' && obj.message_id) this.seen.add(obj.message_id);
        } catch { /* 撕裂尾行容忍 */ }
      }
    } catch { /* 读失败=空 index（幂等退化·不阻断） */ }
  }

  /** 同 message_id 已投过=true（双投抑制判据）。 */
  has(messageId: string): boolean {
    return this.seen.has(messageId);
  }

  /** 记录一条（Set 更新+落盘）。返回 false=message_id 为空未记。 */
  record(dataDir: string, entry: Omit<MessageJournalEntry, 'ts'> & { ts?: string }): boolean {
    if (!entry.message_id) return false;
    this.seen.add(entry.message_id);
    appendMessageJournal(dataDir, { ...entry, ts: entry.ts ?? new Date().toISOString(), summary: entry.summary ?? '', outcome: entry.outcome });
    return true;
  }
}
