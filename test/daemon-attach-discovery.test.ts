import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverDaemonAttach, selectAttachSeat } from '../src/cli/daemon-attach.js';

const seats = [
  { seat: 'r-cos', agent: 'ceo-chief-of-staff', status: 'running' as const, sessionId: 'sid-cos' },
  { seat: 'r-fsd', agent: 'full-stack-developer', status: 'running' as const, sessionId: 'sid-fsd' },
  { seat: 'r-cto', agent: 'chief-technology-officer', status: 'stopped' as const, sessionId: 'sid-cto' },
];

test('daemon attach discovery: --agent cos/合同 id 映射运行中常驻席优先，冷场景 stopped 席放行（冷启动修a）', () => {
  assert.equal(selectAttachSeat(seats, 'cos')?.seat, 'r-cos');
  assert.equal(selectAttachSeat(seats, 'ceo-chief-of-staff')?.seat, 'r-cos');
  assert.equal(selectAttachSeat(seats, 'full-stack-developer')?.seat, 'r-fsd');
  // 冷启动修(a)：stopped 配置席=合法候选（daemon 重启全停场景 attach 不再必回退）
  assert.equal(selectAttachSeat(seats, 'chief-technology-officer')?.seat, 'r-cto', 'stopped 席放行（原 running-only 已撤）');
  // running 优先于 stopped（同映射两席并存时选活席直连）
  assert.equal(selectAttachSeat(seats, 'cos')?.seat, 'r-cos', 'running 优先');
  // 全停+sessionId 全缺：仍选 stopped 候选（ignite 新起/续档兜底·懒拉起形语义）
  const allStoppedNoSid = seats.map((seat) => ({ ...seat, status: 'stopped' as const, sessionId: undefined }));
  assert.equal(selectAttachSeat(allStoppedNoSid, 'cos')?.seat, 'r-cos');
  // 名册外 agent 仍零映射
  assert.equal(selectAttachSeat(seats, 'nonexistent-agent'), null);
});

test('daemon attach discovery: probe 成功才选 attach，失败/无 token 优雅降级', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ ok: true, agents: seats }), { status: 200 });
  const options = await discoverDaemonAttach({
    port: 8711, agent: 'cos', token: 'fixture', fetchImpl: fetchImpl as typeof fetch,
    probe: async () => true,
  });
  assert.equal(options?.seat, 'r-cos');
  assert.match(options?.url ?? '', /ws:\/\/127\.0\.0\.1:8711.*r-cos/);
  assert.match(options?.deliverUrl ?? '', /\/internal\/v1\/seats\/r-cos\/deliver/);
  assert.equal(await discoverDaemonAttach({ port: 8711, agent: 'cos', token: undefined, fetchImpl: fetchImpl as typeof fetch }), null);
  assert.equal(await discoverDaemonAttach({
    port: 8711, agent: 'cos', token: 'fixture', fetchImpl: fetchImpl as typeof fetch,
    probe: async () => false,
  }), null);
});

// ── 冷启动修（附笔·CEO 令）：预检失败原因回吐（显式 stderr 禁静默换形的诊断面）──
test('daemon attach discovery: onFallback 载因回吐（no_token/probe_failed/no_candidate/http_fail）', async () => {
  const reasons: string[] = [];
  await discoverDaemonAttach({ port: 8711, agent: 'cos', token: undefined, onFallback: (r) => reasons.push(r) });
  assert.deepEqual(reasons, ['no_token']);
  const fetchFail = async () => new Response('server error', { status: 500 });
  await discoverDaemonAttach({
    port: 8711, agent: 'cos', token: 'fixture', fetchImpl: fetchFail as typeof fetch,
    onFallback: (r, d) => reasons.push(`${r}:${d ?? ''}`),
  });
  assert.match(reasons.at(-1) ?? '', /^discovery_http_fail:HTTP 500$/);
  await discoverDaemonAttach({
    port: 8711, agent: 'ghost-agent', token: 'fixture',
    fetchImpl: (async () => new Response(JSON.stringify({ ok: true, agents: seats }), { status: 200 })) as typeof fetch,
    probe: async () => true,
    onFallback: (r, d) => reasons.push(`${r}:${d ?? ''}`),
  });
  assert.match(reasons.at(-1) ?? '', /^no_candidate:agent=ghost-agent/);
  await discoverDaemonAttach({
    port: 8711, agent: 'cos', token: 'fixture',
    fetchImpl: (async () => new Response(JSON.stringify({ ok: true, agents: seats }), { status: 200 })) as typeof fetch,
    probe: async () => false,
    onFallback: (r, d) => reasons.push(`${r}:${d ?? ''}`),
  });
  assert.match(reasons.at(-1) ?? '', /^probe_failed:seat=r-cos/);
});
