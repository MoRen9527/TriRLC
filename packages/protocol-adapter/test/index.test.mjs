// ── @tricompany/protocol-adapter 包单测（DEM-055 A2·工单验收锚「喂 JSON 进/出·不起 daemon」）──
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  convertAnthropicMessages,
  convertAnthropicTools,
  parseHarnessOptions,
  agentEventsToAnthropicSSE,
  formatSSELine,
  TCS1_SELF_CHECK_PROMPT,
} from '../dist/index.js';

test('convertAnthropicMessages — string content 直通', () => {
  const out = convertAnthropicMessages([{ role: 'user', content: 'hello' }]);
  assert.deepEqual(out, [{ role: 'user', content: 'hello' }]);
});

test('convertAnthropicMessages — assistant tool_use + tool_result 对组形', () => {
  const out = convertAnthropicMessages([
    { role: 'user', content: 'run it' },
    {
      role: 'assistant',
      content: [
        { type: 'text', text: 'let me check' },
        { type: 'tool_use', id: 't1', name: 'get_weather', input: { city: 'sg' } },
      ],
    },
    {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 't1', content: 'sunny 30C' }],
    },
  ]);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { role: 'user', content: 'run it' });
  assert.equal(out[1].role, 'assistant');
  assert.equal(out[1].content, 'let me check');
  assert.deepEqual(out[1].tool_calls, [
    { id: 't1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"sg"}' } },
  ]);
  assert.deepEqual(out[2], { role: 'tool', content: 'sunny 30C', tool_call_id: 't1' });
});

test('convertAnthropicMessages — tool_result content 数组形 join', () => {
  const out = convertAnthropicMessages([
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't2', content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }] },
  ]);
  assert.deepEqual(out, [{ role: 'tool', content: 'a\nb', tool_call_id: 't2' }]);
});

test('convertAnthropicTools — input_schema 映射', () => {
  const out = convertAnthropicTools([
    { name: 'read_file', description: 'read', input_schema: { type: 'object', properties: { p: { type: 'string' } } } },
    { name: 'bare' },
  ]);
  assert.equal(out[0].type, 'function');
  assert.equal(out[0].function.name, 'read_file');
  assert.deepEqual(out[0].function.parameters, { type: 'object', properties: { p: { type: 'string' } } });
  assert.deepEqual(out[1].function.parameters, { type: 'object', properties: {} }, '缺 input_schema=空 object 兜底');
});

test('parseHarnessOptions — 全空体=null（端点零行为变化契约）', () => {
  assert.equal(parseHarnessOptions(null), null);
  assert.equal(parseHarnessOptions('str'), null);
  assert.equal(parseHarnessOptions({ model: 'x', messages: [] }), null);
});

test('parseHarnessOptions — TC-s1 扁平数组+continue_on_incomplete=TCS1 英文提示', () => {
  const out = parseHarnessOptions({
    task_plan: [{ id: '1', description: 'step one', status: 'done' }, { id: '2', description: 'step two' }],
    continue_on_incomplete: true,
  });
  assert.ok(out);
  assert.deepEqual(out.task_plan.items, [
    { id: '1', description: 'step one', status: 'done' },
    { id: '2', description: 'step two' },
  ]);
  assert.equal(out.incomplete_check_prompt, TCS1_SELF_CHECK_PROMPT, '扁平契约缺省=规格原文英文提示');
});

test('parseHarnessOptions — TC-001 对象形式+显式提示优先+字段校验', () => {
  const out = parseHarnessOptions({
    task_plan: { items: [{ id: 'a', description: 'x' }], currentFocus: 'a' },
    continue_on_incomplete: true,
    incomplete_check_prompt: 'custom',
    continue_max_rounds: 7.9,
    progress_reminder_interval: 5,
  });
  assert.ok(out);
  assert.equal(out.task_plan.currentFocus, 'a');
  assert.equal(out.incomplete_check_prompt, 'custom', '显式提示恒优先');
  assert.equal(out.continue_max_rounds, 7, '取整');
  assert.equal(out.progress_reminder_interval, 5);
  // 非法值过滤
  const bad = parseHarnessOptions({ continue_max_rounds: -1, progress_reminder_interval: 0 });
  assert.equal(bad, null, '非法值全滤后=null');
});

test('agentEventsToAnthropicSSE — 假事件流出 Anthropic SSE 形（零 daemon·零模型）', async () => {
  async function* fakeEvents() {
    yield { type: 'loop_start', model: 'qa-model', turn: 1 };
    yield { type: 'request_start', turn: 1, model: 'qa-model' };
    yield { type: 'content_delta', delta: 'Hello ' };
    yield { type: 'content_delta', delta: 'world' };
    yield { type: 'loop_end', turn: 1, usageSummary: { tokens: { prompt_tokens: 5, completion_tokens: 2 } } };
  }
  const seen = [];
  await agentEventsToAnthropicSSE(fakeEvents(), {
    model: 'qa-model',
    onSSE: (eventType, data) => seen.push([eventType, data]),
  });
  const types = seen.map(([t]) => t);
  assert.ok(types.includes('message_start'), '应含 message_start');
  assert.ok(types.includes('content_block_delta'), '应含 content_block_delta');
  assert.ok(types.includes('message_stop'), '应含 message_stop');
  const text = seen.filter(([t]) => t === 'content_block_delta').map(([, d]) => d.delta.text).join('');
  assert.equal(text, 'Hello world', '增量文本无损');
  const stop = seen.find(([t]) => t === 'message_stop');
  assert.ok(stop, '终态帧在');
});

test('formatSSELine — SSE 帧形', () => {
  const line = formatSSELine('ping', { a: 1 });
  assert.equal(line, 'event: ping\ndata: {"a":1}\n\n');
});
