// ── 统一 cron API 契约 R 面 adapter（ceo1217-B1 n3·TriRLC 域落件）──
// 契约基: agent-core unified-contract v1.0.0（TriCompany c99c04d·定谳卷 1fad9748e 六条全采）
// 本件=R 面翻译层: 统一形 ↔ 本地形（顶层 command+白名单门+SQLite）——引擎零改
//   （策略层全保留本地: roster 校验/白名单门/SQLite store/调度引擎一概不迁不改·联通≠收编照守）
// 同构形注: TriMLC 同构复制本件（跨仓共享包超 B1 范围·定谳附加项）——两仓各落各维护
// 白名单门（定谳⑤）: 各域自门——门本体 src/server/app.ts cronCommandHttpAllowed（TRILC_CRON_COMMAND_ALLOWLIST
//   精确等值·fail-closed）零改；统一形携 command 过各域既有门，adapter 不复制门逻辑。
// 存量兼容（定谳⑥）: 本件为纯函数翻译层——零触 SQLite store/调度状态（nextRunAtMs 禁抹族照守·
//   cron-job-state-hygiene）；存量 ISO string 时间照读，出向投影 ms 化只读不回写。
import type { CronJob, CronJobCreate } from './types.js';

/** 与 agent-core unified-contract 同名具名码（契约 v1.0.0 对齐）。 */
export const R_FACE_AT_UNSUPPORTED = 'R_FACE_AT_UNSUPPORTED';

/** 统一形 schedule（agent-core CronSchedule 三形判别联合镜像·契约 v1.0.0）。 */
export type UnifiedSchedule =
  | { kind: 'at'; atMs: number }
  | { kind: 'every'; everyMs: number }
  | { kind: 'cron'; cron: string; timezone?: string };

/** 统一形 payload 信封（UnifiedPayload R 面消费投影: command + roleId?/systemPrompt? 两可选槽）。
 *  cwd/runAs/timeoutMs 为 M 面 slots——R 面 adapter 不解析不透传（定谳④ 契约注）。 */
export interface UnifiedPayload {
  command?: string;
  /** 可选槽: 绑定员工岗 roleId（FADE-ASSESS-005 roster 校验消费）。 */
  roleId?: string;
  /** 可选槽: systemPrompt。 */
  systemPrompt?: string;
}

/** 统一形 job 创建入向（addJob 统一 API 语义）。 */
export interface UnifiedJobInput {
  name: string;
  schedule: UnifiedSchedule;
  payload: UnifiedPayload;
  enabled?: boolean;
}

/** R 面 job 出向统一投影（query 对表读数形）。 */
export interface RFaceJobUnifiedProjection {
  schedule: UnifiedSchedule;
  payload: UnifiedPayload;
  time: {
    createdAtMs: number;
    updatedAtMs: number;
    nextRunAtMs: number | null;
    lastRunAtMs: number | null;
  };
}

function scheduleToRFace(s: UnifiedSchedule): { ok: true; schedule: CronJobCreate['schedule'] } | { ok: false; code: typeof R_FACE_AT_UNSUPPORTED; detail: string } {
  if (s.kind === 'at') {
    return { ok: false, code: R_FACE_AT_UNSUPPORTED,
      detail: 'at 形 R 面（TriRLC）不支持——一次性唤醒候 R 面引擎演进单独立项（定谳①·契约注明）' };
  }
  if (s.kind === 'every') return { ok: true, schedule: { kind: 'every', everyMs: s.everyMs } };
  return { ok: true, schedule: { kind: 'cron', expr: s.cron, ...(s.timezone !== undefined ? { tz: s.timezone } : {}) } };
}

function scheduleFromRFace(s: CronJob['schedule']): UnifiedSchedule {
  if (s.kind === 'every') return { kind: 'every', everyMs: s.everyMs };
  return { kind: 'cron', cron: s.expr, ...(s.tz !== undefined ? { timezone: s.tz } : {}) };
}

function isoToMs(iso: string): number {
  const v = Date.parse(iso);
  if (Number.isNaN(v)) throw new Error(`iso_to_ms_invalid:${iso.slice(0, 40)}`);
  return v;
}

/** 入向翻译: 统一形 job → R 面 CronJobCreate（addJob 直入 store 形）。
 *  互斥语义（REQ-20260806-019）: command 与 systemPrompt 互斥——统一 payload 双携时
 *  command 优先（R 面现役执行语义）·systemPrompt 置空串，不新增拒码（adapter 不造新策略）。
 *  systemPrompt 缺省 ''（R 面必填 string 形·command 型 job 现状同形）。 */
export function unifiedJobToRFace(input: UnifiedJobInput): { ok: true; job: CronJobCreate } | { ok: false; code: typeof R_FACE_AT_UNSUPPORTED; detail: string } {
  const sched = scheduleToRFace(input.schedule);
  if (!sched.ok) return sched;
  const p = input.payload ?? {};
  const job: CronJobCreate = {
    name: input.name,
    schedule: sched.schedule,
    systemPrompt: p.command ? '' : (p.systemPrompt ?? ''),
    ...(p.command !== undefined ? { command: p.command } : {}),
    ...(p.roleId !== undefined ? { roleId: p.roleId } : {}),
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
  };
  return { ok: true, job };
}

/** 出向投影: R 面既有 job → 统一形（query 对表读数·纯只读）。
 *  空串 systemPrompt 归一不携（信封噪音零）；时间 ISO→ms 只读投影（存量零回写）。 */
export function rFaceJobToUnified(job: CronJob): RFaceJobUnifiedProjection {
  const payload: UnifiedPayload = {
    ...(job.command !== undefined && job.command !== '' ? { command: job.command } : {}),
    ...(job.roleId !== undefined ? { roleId: job.roleId } : {}),
    ...(job.systemPrompt !== '' ? { systemPrompt: job.systemPrompt } : {}),
  };
  return {
    schedule: scheduleFromRFace(job.schedule),
    payload,
    time: {
      createdAtMs: isoToMs(job.createdAt),
      updatedAtMs: isoToMs(job.updatedAt),
      nextRunAtMs: job.nextRunAt !== undefined ? isoToMs(job.nextRunAt) : null,
      lastRunAtMs: job.lastRunAt !== undefined ? isoToMs(job.lastRunAt) : null,
    },
  };
}
