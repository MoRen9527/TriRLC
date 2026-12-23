// ── thc 执行计划面测试（DEM-055 批 1 P2.4）──
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseThcArgs } from '../src/cli/thc-args.js';
import { planNamedSession, planDomainLaunch } from '../src/cli/thc-execute.js';
import { DEFAULT_DOMAIN_CONFIG } from '../src/cli/thc-domain.js';

const roster = (seat: string) => (seat === 'r-cos' ? 'ceo-chief-of-staff' : seat === 'r-fsd' ? 'full-stack-developer' : undefined);

describe('P2.4 执行计划 — 命名会话（not-wired exit2 翻转判据）', () => {
  function named(argv: string[]) {
    const r = parseThcArgs(argv);
    assert.equal(r.ok, true);
    return r.ok && r.parsed.mode === 'named' ? planNamedSession(r.parsed, roster) : assert.fail();
  }

  it('thc -n r-cos（engine=thc·无 -p）→ foreground-spawn chat-headless（roster agent 映射）', () => {
    const p = named(['-n', 'r-cos']);
    assert.equal(p.kind, 'foreground-spawn');
    if (p.kind === 'foreground-spawn') {
      assert.ok(p.argv.includes('--headless'));
      assert.ok(p.argv.includes('r-cos'));
      assert.ok(p.argv.includes('ceo-chief-of-staff'), 'roster 查 agent');
    }
  });

  it('thc -n no-such-seat → not-wired（席位档无此席·exit2）', () => {
    const p = named(['-n', 'ghost-seat']);
    assert.equal(p.kind, 'not-wired');
    if (p.kind === 'not-wired') { assert.equal(p.exitCode, 2); assert.ok(p.reason.includes('ghost-seat')); }
  });

  it('外引擎 → not-wired exit2（claude-code/dsh/dsh-acp 实现体候窗·接口位留）', () => {
    for (const argv of [['-n', 'r-cos', '-c', 'claude-code'], ['-n', 'r-cos', '-c', 'dsh', '--profile', 'x'], ['-n', 'r-cos', '-c', 'dsh-acp', '--profile', 'acp-r-cos']]) {
      const p = named(argv);
      assert.equal(p.kind, 'not-wired');
      if (p.kind === 'not-wired') assert.equal(p.exitCode, 2);
    }
  });

  it('thc -n r-cos -p → daemon-deliver（懒拉起经域 daemon 通道）', () => {
    const p = named(['-n', 'r-cos', '-p']);
    assert.equal(p.kind, 'daemon-deliver');
    if (p.kind === 'daemon-deliver') {
      assert.ok(p.url.includes('/internal/v1/agents/r-cos/message'));
      assert.ok(JSON.parse(p.body).message.includes('r-cos'));
    }
  });
});

describe('P2.4 执行计划 — 域模式（trirlc 试点接线·其他域阶段①零施工）', () => {
  function domain(argv: string[]) {
    const r = parseThcArgs(argv);
    assert.equal(r.ok, true);
    return r.ok && r.parsed.mode === 'domain' ? planDomainLaunch(r.parsed, DEFAULT_DOMAIN_CONFIG) : assert.fail();
  }

  it('thc trirlc → daemon-start（试点域·thc-resident 档）', () => {
    const p = domain(['trirlc']);
    assert.equal(p.kind, 'daemon-start');
    if (p.kind === 'daemon-start') assert.ok(p.argv.join(' ').includes('start'));
  });

  it('其他四域 → not-wired exit2（试点期现役 dsh 保持·阶段①零施工显式可测）', () => {
    for (const d of ['tos', 'trimmc', 'trimlc', 'trirmc']) {
      const p = domain([d]);
      assert.equal(p.kind, 'not-wired');
      if (p.kind === 'not-wired') assert.ok(p.reason.includes(d));
    }
  });
});
