// ── Harness options parsing（DEM-055 A2 拆包·原体自 TriRLC src/server/app.ts:
// 383-409/416-421/434-496 逐字迁·零行为变更）──
// 全部请求字段可选：一个都不带时 parseHarnessOptions 返回 null，端点直接走原生
// agentLoop，零行为变化。

/** task_plan 单条目（由 rmc_tick 等发送端构建）。 */
export interface TaskPlanItem {
  id: string;
  description: string;
  /** 'pending'（默认）| 'in_progress' | 'done' */
  status?: string;
}

export interface TaskPlan {
  items?: TaskPlanItem[];
  /** 当前聚焦项 id */
  currentFocus?: string;
}

/** TC-001 新增的可选请求字段（/v1/messages 与 /chat/completions 共用）。 */
export interface HarnessOptions {
  task_plan?: TaskPlan;
  /** FR-2：模型 end_turn 时注入自查判定消息而非直接返回 */
  continue_on_incomplete?: boolean;
  /** FR-2：自定义判定提示（缺省用内置自查提示） */
  incomplete_check_prompt?: string;
  /** 判定注入次数上限（默认 4） */
  continue_max_rounds?: number;
  /** 兼容别名：等价 incomplete_check_prompt（优先级低于后者） */
  continue_prompt?: string;
  /** FR-3：每 N 轮注入进度 reminder（默认 10） */
  progress_reminder_interval?: number;
  /** FR-3：自定义 reminder 模板，支持 {turn}/{maxTurns}/{completedSteps} 占位 */
  progress_reminder_template?: string;
}

/** TC-s1 契约（task_plan 扁平数组形式）的内置英文自查判定提示（规格原文）。 */
export const TCS1_SELF_CHECK_PROMPT =
  'Your turn ended but the task may not be complete. If not done, continue executing. If truly complete, reply exactly: DONE.';

/**
 * 从请求体提取 harness 字段；一个都没有（或都无效）时返回 null —— 端点保持
 * 原生 agentLoop 行为，满足「全字段缺省零行为变化」。
 */
export function parseHarnessOptions(body: unknown): HarnessOptions | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const out: HarnessOptions = {};

  // TC-s1 兼容：task_plan 同时接受扁平结构化数组形式 [ { id, description, status } ]
  // 与 TC-001 对象包装形式 { items: [...] }，二者归一到同一 TaskPlan。
  const tcs1FlatForm = Array.isArray(b.task_plan);
  if (b.task_plan && typeof b.task_plan === 'object') {
    const raw = b.task_plan as Record<string, unknown>;
    const plan: TaskPlan = {};
    const rawItems: unknown[] = tcs1FlatForm
      ? b.task_plan as unknown[]
      : Array.isArray(raw.items) ? raw.items : [];
    if (rawItems.length > 0) {
      plan.items = rawItems
        .filter((it): it is Record<string, unknown> => !!it && typeof it === 'object')
        .map((it) => ({
          id: typeof it.id === 'string' ? it.id : String(it.id ?? ''),
          description: typeof it.description === 'string' ? it.description : '',
          ...(typeof it.status === 'string' ? { status: it.status } : {}),
        }))
        .filter((it) => it.id !== '');
    }
    if (!tcs1FlatForm && typeof raw.currentFocus === 'string') plan.currentFocus = raw.currentFocus;
    if ((plan.items?.length ?? 0) > 0) out.task_plan = plan;
  }
  if (b.continue_on_incomplete === true) out.continue_on_incomplete = true;
  if (typeof b.incomplete_check_prompt === 'string' && b.incomplete_check_prompt.trim() !== '') {
    out.incomplete_check_prompt = b.incomplete_check_prompt;
  }
  if (typeof b.continue_max_rounds === 'number' && Number.isFinite(b.continue_max_rounds) && b.continue_max_rounds >= 0) {
    out.continue_max_rounds = Math.floor(b.continue_max_rounds);
  }
  if (typeof b.continue_prompt === 'string' && b.continue_prompt.trim() !== '') {
    out.continue_prompt = b.continue_prompt;
  }
  if (typeof b.progress_reminder_interval === 'number' && Number.isFinite(b.progress_reminder_interval) && b.progress_reminder_interval > 0) {
    out.progress_reminder_interval = Math.floor(b.progress_reminder_interval);
  }
  if (typeof b.progress_reminder_template === 'string' && b.progress_reminder_template.trim() !== '') {
    out.progress_reminder_template = b.progress_reminder_template;
  }

  // TC-s1：扁平数组契约（continue_on_incomplete=true）默认使用规格原文英文自查
  // 判定提示；显式 incomplete_check_prompt / continue_prompt 恒优先，
  // TC-001 对象形式请求不受影响（保持内置中文提示，见 harness-scaffold.test）。
  if (
    tcs1FlatForm &&
    out.continue_on_incomplete === true &&
    out.incomplete_check_prompt === undefined &&
    out.continue_prompt === undefined
  ) {
    out.incomplete_check_prompt = TCS1_SELF_CHECK_PROMPT;
  }

  const found =
    out.task_plan !== undefined ||
    out.continue_on_incomplete === true ||
    out.incomplete_check_prompt !== undefined ||
    out.continue_max_rounds !== undefined ||
    out.continue_prompt !== undefined ||
    out.progress_reminder_interval !== undefined ||
    out.progress_reminder_template !== undefined;
  return found ? out : null;
}
