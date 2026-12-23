// A2 第二宿主 import 冒烟（工单验收锚「包可被第二宿主 import 冒烟」）——
// 独立进程绝对路径 import（零仓内依赖假设·验证 dist 独立可消费）。
import assert from 'node:assert/strict';
const adapter = await import('file:///D:/Code/ai/TriRLC/packages/protocol-adapter/dist/index.js');
const out = adapter.convertAnthropicMessages([{ role: 'user', content: 'second-host smoke' }]);
assert.deepEqual(out, [{ role: 'user', content: 'second-host smoke' }]);
const h = adapter.parseHarnessOptions({ task_plan: [{ id: '1', description: 'x' }], continue_on_incomplete: true });
assert.equal(h.incomplete_check_prompt, adapter.TCS1_SELF_CHECK_PROMPT);
const line = adapter.formatSSELine('ping', { ok: 1 });
assert.equal(line, 'event: ping\ndata: {"ok":1}\n\n');
console.log('SMOKE OK: convert/parseHarnessOptions/formatSSELine 三面第二宿主独立可消费');
