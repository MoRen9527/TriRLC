// ── @tricompany/protocol-adapter（DEM-055 批 2 A2·IPD minimal 首批四件实锚）──
// 协议适配层独立包（增补三提议形直落·CTO A1/A2 划界「A2=适配层拆独立包另一窗」
// ·落点=TriRLC workspace packages/ 同仓 link（COO 2026-12-24 确认形））。
// 首批四件实锚函数（批 2 工单 A2 段剪裁）：convertAnthropicMessages /
// convertAnthropicTools / parseHarnessOptions / agentEventsToAnthropicSSE——
// 原体自 TriRLC src/server/{app.ts,anthropic-stream.ts} 逐字迁·零行为变更；
// app.ts 其余内嵌转换函数（OpenAI 面/JSON 形）后续窗续抽（拆包分批·不一次大爆炸）。
export { convertAnthropicMessages, convertAnthropicTools } from './anthropic-messages.js';
export type { AnthropicMessage, AnthropicContentBlock, AnthropicTool } from './anthropic-messages.js';
export { parseHarnessOptions, TCS1_SELF_CHECK_PROMPT } from './harness-options.js';
export type { HarnessOptions, TaskPlan, TaskPlanItem } from './harness-options.js';
export { agentEventsToAnthropicSSE, formatSSELine } from './anthropic-stream.js';
export type { AnthropicSSEOptions } from './anthropic-stream.js';
