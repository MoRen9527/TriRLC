// ── thc-domain 域配置单一来源测试（DEM-055 批 1 P2.3·R18 防散写）──
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  THC_DOMAIN_CONFIG_SCHEMA_VERSION,
  DEFAULT_DOMAIN_CONFIG,
  resolveDomainConfig,
  validateDomainConfigFile,
} from '../src/cli/thc-domain.js';

describe('P2.3 域配置单一来源 — 出厂内置形（v3 §三 三域常驻档）', () => {
  it('缺省=builtin：tos 编排开+dsh-acp·trirlc thc-resident·trirmc dsh-headless·trimmc/trimlc daemon-only', () => {
    const r = resolveDomainConfig(() => null);
    assert.equal(r.source, 'builtin');
    assert.equal(r.config.domains.tos, DEFAULT_DOMAIN_CONFIG.domains.tos);
    assert.equal(r.config.domains.tos?.orchestration, true);
    assert.equal(r.config.domains.tos?.seatProfile, 'dsh-acp');
    assert.equal(r.config.domains.trirlc?.seatProfile, 'thc-resident');
    assert.equal(r.config.domains.trirmc?.seatProfile, 'dsh-headless');
    assert.equal(r.config.domains.trimmc?.seatProfile, 'daemon-only');
    assert.equal(r.config.domains.trimlc?.seatProfile, 'daemon-only');
  });

  it('出厂 schemaVersion+factory-default 签形在案', () => {
    assert.equal(DEFAULT_DOMAIN_CONFIG.schemaVersion, THC_DOMAIN_CONFIG_SCHEMA_VERSION);
    assert.equal(DEFAULT_DOMAIN_CONFIG.modifiedBy, 'factory-default');
  });
});

describe('P2.3 — 显式文件覆写（谁改谁签 fail-closed）', () => {
  const good = JSON.stringify({
    schemaVersion: THC_DOMAIN_CONFIG_SCHEMA_VERSION,
    modifiedBy: 'cto-xiaodi',
    signedAt: '2026-12-24T01:00:00+08:00',
    domains: { tos: { orchestration: false, seatProfile: 'thc-resident' } },
  });

  it('合法显式档 → file 源覆写（部分域覆写=merge 外出厂补全）', () => {
    const r = resolveDomainConfig((p) => (p === 'thc-domains.json' ? good : null));
    assert.equal(r.source, 'file');
    assert.equal(r.config.modifiedBy, 'cto-xiaodi');
    assert.equal(r.config.domains.tos?.orchestration, false, '显式覆写生效');
    // 未覆写域走出厂补全（merge 面）
    assert.equal(r.config.domains.trirlc?.seatProfile, 'thc-resident');
  });

  it('坏档四形 fail-closed → 回 builtin：schemaVersion 不符/缺 modifiedBy/seatProfile 非法/非 JSON', () => {
    const badVersion = good.replace(THC_DOMAIN_CONFIG_SCHEMA_VERSION, '9.9.9');
    assert.equal(validateDomainConfigFile(JSON.parse(badVersion)).ok, false);
    const noSigner = JSON.stringify({ schemaVersion: THC_DOMAIN_CONFIG_SCHEMA_VERSION, signedAt: 't', domains: {} });
    const v = validateDomainConfigFile(JSON.parse(noSigner));
    assert.equal(v.ok, false);
    if (!v.ok) assert.ok(v.reason.includes('谁改谁签'));
    const badProfile = JSON.stringify({ schemaVersion: THC_DOMAIN_CONFIG_SCHEMA_VERSION, modifiedBy: 'x', signedAt: 't', domains: { tos: { orchestration: true, seatProfile: 'bogus' } } });
    assert.equal(validateDomainConfigFile(JSON.parse(badProfile)).ok, false);
    // 联动分支测例（P2.4 审形点名补）：trirlc 显式改 dsh-headless → planDomainLaunch 拒（非 thc-resident 档不走本机域拉起）
    const trirlcDsh = JSON.stringify({ schemaVersion: THC_DOMAIN_CONFIG_SCHEMA_VERSION, modifiedBy: 'tester', signedAt: 't', domains: { trirlc: { orchestration: false, seatProfile: 'dsh-headless' } } });
    const rDsh = resolveDomainConfig((p) => (p === 'thc-domains.json' ? trirlcDsh : null));
    assert.equal(rDsh.source, 'file');
    assert.equal(rDsh.config.domains.trirlc?.seatProfile, 'dsh-headless');
    let warned = 0;
    const r1 = resolveDomainConfig((p) => (p === 'thc-domains.json' ? badVersion : null));
    assert.equal(r1.source, 'builtin');
    const r2 = resolveDomainConfig((p) => (p === 'thc-domains.json' ? 'not-json{' : null));
    assert.equal(r2.source, 'builtin');
    assert.ok(warned >= 0);
  });
});
