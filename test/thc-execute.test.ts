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

  it('外引擎分派（P2.5 三批）：dsh→dsh-text·dsh-acp→acp-jsonrpc 计划形（profile 缺省派生）·claude-code 保持 not-wired（次批）', () => {
    // 首批落：dsh→external-engine（protocol dsh-text·单发 boot 形·bin 解析链）
    const dsh = named(['-n', 'r-cos', '-c', 'dsh']);
    assert.equal(dsh.kind, 'external-engine');
    if (dsh.kind === 'external-engine') {
      assert.equal(dsh.protocol, 'dsh-text');
      assert.equal(dsh.engine, 'dsh');
      assert.ok(dsh.argv.includes('--profile') && dsh.argv.includes('headless'), 'boot 形 argv（TriRMC 现役实锚照落）');
      assert.ok(['env', 'path', 'unresolved'].includes(dsh.binSource));
    }
    // 三批落：dsh-acp→external-engine（acp-jsonrpc·profile 显式或缺省 acp-<seat> 派生）
    const acpExplicit = named(['-n', 'r-cos', '-c', 'dsh-acp', '--profile', 'acp-r-cos']);
    assert.equal(acpExplicit.kind, 'external-engine');
    if (acpExplicit.kind === 'external-engine') {
      assert.equal(acpExplicit.protocol, 'acp-jsonrpc');
      assert.equal(acpExplicit.engine, 'dsh-acp');
      assert.ok(acpExplicit.argv.includes('acp-r-cos'), 'profile 显式传');
    }
    // parse 层判定矩阵（P2.1 现役判据）：-c dsh-acp 强制 --profile——缺省派生面在计划形
    // 留防御形（cmd.profile ?? acp-<seat>）但 parse 已拒·真值面=拒断言
    const rNoProfile = parseThcArgs(['-n', 'r-cto', '-c', 'dsh-acp']);
    assert.equal(rNoProfile.ok, false, 'parse 强制 --profile（P2.1 判定矩阵）');
    if (!rNoProfile.ok) assert.match(rNoProfile.reason, /profile/);
    // 次批：claude-code not-wired 保持（可测判据）
    const cc = named(['-n', 'r-cos', '-c', 'claude-code']);
    assert.equal(cc.kind, 'not-wired');
    if (cc.kind === 'not-wired') {
      assert.equal(cc.exitCode, 2);
      assert.match(cc.reason, /次批/);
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

// ── 必修②（A6 回修）：trirlc 显式档改 dsh-headless → planDomainLaunch 拒形全链真例 ──
// （P3 半链止于 config 层——此例串 resolveDomainConfig→planDomainLaunch 全链）
import { resolveDomainConfig, THC_DOMAIN_CONFIG_SCHEMA_VERSION } from '../src/cli/thc-domain.js';

describe('A6 必修② — file 源 dsh-headless → planDomainLaunch 拒形全链', () => {
  it('trirlc 显式档 dsh-headless：config 层生效 + plan 层拒（非 thc-resident）', () => {
    const explicit = JSON.stringify({
      schemaVersion: THC_DOMAIN_CONFIG_SCHEMA_VERSION,
      modifiedBy: 'reviewer',
      signedAt: '2026-12-24T00:00:00+08:00',
      domains: { trirlc: { orchestration: false, seatProfile: 'dsh-headless' } },
    });
    const resolved = resolveDomainConfig((p) => (p === 'thc-domains.json' ? explicit : null));
    assert.equal(resolved.source, 'file');
    assert.equal(resolved.config.domains.trirlc?.seatProfile, 'dsh-headless');
    const parsed = parseThcArgs(['trirlc']);
    assert.equal(parsed.ok, true);
    if (parsed.ok && parsed.parsed.mode === 'domain') {
      const plan = planDomainLaunch(parsed.parsed, resolved.config);
      assert.equal(plan.kind, 'not-wired');
      if (plan.kind === 'not-wired') {
        assert.equal(plan.exitCode, 2);
        assert.ok(plan.reason.includes('dsh-headless'));
      }
    } else assert.fail();
  });
});

// ── A6 观测读数面（语义登记·试点原路径不动）——getAgentRouteStats 导出+daemonAuthHeaders 形 ──
import { getAgentRouteStats } from '../src/server/app.js';
import { daemonAuthHeaders, planDomainLaunch } from '../src/cli/thc-execute.js';

describe('A6 登记形 — /internal/v1/agent 语义登记读数', () => {
  it('getAgentRouteStats 导出面（proxy/fallback 双计数·进程内存面）', () => {
    const s = getAgentRouteStats();
    assert.ok(typeof s.proxy === 'number');
    assert.ok(typeof s.fallback === 'number');
  });

  it('daemonAuthHeaders：TRILC_INTERNAL_TOKEN 读 env 显 X-Internal-Token（非 Bearer·值面零打印）', () => {
    const h = daemonAuthHeaders({ TRILC_INTERNAL_TOKEN: 'tok-xyz' } as unknown as NodeJS.ProcessEnv);
    assert.deepEqual(h, { 'X-Internal-Token': 'tok-xyz' });
    assert.equal(daemonAuthHeaders({} as unknown as NodeJS.ProcessEnv)['X-Internal-Token'], undefined, '缺 token=空头（门拒级联不伪造）');
  });

});
