import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverDaemonAttach, selectAttachSeat } from '../src/cli/daemon-attach.js';

const seats = [
  { seat: 'r-cos', agent: 'ceo-chief-of-staff', status: 'running' as const, sessionId: 'sid-cos' },
  { seat: 'r-fsd', agent: 'full-stack-developer', status: 'running' as const, sessionId: 'sid-fsd' },
  { seat: 'r-cto', agent: 'chief-technology-officer', status: 'stopped' as const, sessionId: 'sid-cto' },
];

test('daemon attach discovery: --agent cos/合同 id 映射运行中常驻席，停席不 attach', () => {
  assert.equal(selectAttachSeat(seats, 'cos')?.seat, 'r-cos');
  assert.equal(selectAttachSeat(seats, 'ceo-chief-of-staff')?.seat, 'r-cos');
  assert.equal(selectAttachSeat(seats, 'full-stack-developer')?.seat, 'r-fsd');
  assert.equal(selectAttachSeat(seats, 'chief-technology-officer'), null);
  assert.equal(selectAttachSeat(seats.map((seat) => ({ ...seat, sessionId: undefined })), 'cos'), null);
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
