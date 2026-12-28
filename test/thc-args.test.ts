// ── thc-args 判定矩阵测试（DEM-055 批 1 P2.2·分锚③三例测化+v3 §2.3 矩阵）──
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseThcArgs, THC_DOMAINS, THC_ENGINES, THC_USAGE } from '../src/cli/thc-args.js';

describe('thc 判定矩阵 — 域模式（五域名·分锚③例1 thc tcos 直启·CEO 10:38/20:32 勘正正形）', () => {
  it('thc tcos → 域模式·daemon 恒真·总编排缺省开（旧形 tos 别名照通）', () => {
    const r = parseThcArgs(['tcos']);
    assert.equal(r.ok, true);
    if (r.ok && r.parsed.mode === 'domain') {
      assert.equal(r.parsed.domain, 'tcos');
      assert.equal(r.parsed.daemon, true);
      assert.equal(r.parsed.orchestrationDefault, true);
    } else assert.fail();
    // 旧形别名照守（过渡期机器别名·parser 容错）
    const alias = parseThcArgs(['tos']);
    assert.equal(alias.ok, true);
    if (alias.ok && alias.parsed.mode === 'domain') {
      assert.equal(alias.parsed.orchestrationDefault, true);
    }
  });

  it('五域名全枚举可解析·非 tcos 总编排缺省关（别名 tos 同义照守）', () => {
    for (const d of THC_DOMAINS) {
      const r = parseThcArgs([d]);
      assert.equal(r.ok, true);
      if (r.ok && r.parsed.mode === 'domain') {
        assert.equal(r.parsed.orchestrationDefault, d === 'tcos' || d === 'tos');
        assert.equal(r.parsed.daemon, true, '域自动带 daemon 属性');
      }
    }
  });

  it('域名 + 额外旗 → 拒（模式互斥）', () => {
    assert.equal(parseThcArgs(['tcos', '-n', 'x']).ok, false);
    assert.equal(parseThcArgs(['tos', '-n', 'x']).ok, false);
    assert.equal(parseThcArgs(['trirlc', '--daemon']).ok, false);
  });

  it('未知域名 → usage 拒（fail-closed）', () => {
    const r = parseThcArgs(['tosx']);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.usage.includes('Usage:'));
  });
});

describe('thc 判定矩阵 — 命名会话模式（分锚③例2 thc --daemon·例3 thc -n r-cos）', () => {
  it('thc -n r-cos（无 -p）→ 命名常驻独立进程（headless=false·daemon=false）', () => {
    const r = parseThcArgs(['-n', 'r-cos']);
    assert.equal(r.ok, true);
    if (r.ok && r.parsed.mode === 'named') {
      assert.equal(r.parsed.seat, 'r-cos');
      assert.equal(r.parsed.headless, false);
      assert.equal(r.parsed.daemon, false);
      assert.equal(r.parsed.engine, 'thc');
    } else assert.fail();
  });

  it('thc -n x --daemon → 守候属性命名常驻', () => {
    const r = parseThcArgs(['-n', 'x', '--daemon']);
    assert.equal(r.ok && r.parsed.mode === 'named' && r.parsed.daemon, true);
  });

  it('thc -n x -p → headless 懒拉起持续会话', () => {
    const r = parseThcArgs(['-n', 'x', '-p']);
    assert.equal(r.ok && r.parsed.mode === 'named' && r.parsed.headless, true);
  });

  it('-p --daemon 组合合法（守候的懒拉起席·候用）', () => {
    const r = parseThcArgs(['-n', 'x', '-p', '--daemon']);
    assert.equal(r.ok && r.parsed.mode === 'named' && r.parsed.headless && r.parsed.daemon, true);
  });
});

describe('thc 判定矩阵 — -c 引擎四值枚举（fail-closed）', () => {
  it('四值全枚举可解析（thc/claude-code/dsh/dsh-acp）', () => {
    for (const e of THC_ENGINES) {
      // dsh-acp 需 --profile（v3 §2.6 fail-closed）·其余三值裸形
      const r = e === 'dsh-acp' ? parseThcArgs(['-n', 'x', '-c', e, '--profile', 'acp-x']) : parseThcArgs(['-n', 'x', '-c', e]);
      assert.equal(r.ok && r.parsed.mode === 'named' && r.parsed.engine, e);
    }
  });

  it('未知 -c 值 → usage 拒（fail-closed）', () => {
    const r = parseThcArgs(['-n', 'x', '-c', 'bogus']);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.reason.includes('unknown engine'));
  });

  it('-c 缺值 → 拒；-c dsh-acp 无 --profile → 拒（v3 §2.6）', () => {
    assert.equal(parseThcArgs(['-n', 'x', '-c']).ok, false);
    assert.equal(parseThcArgs(['-n', 'x', '-c', 'dsh-acp']).ok, false);
    const ok = parseThcArgs(['-n', 'x', '-c', 'dsh-acp', '--profile', 'acp-x']);
    assert.equal(ok.ok && ok.parsed.mode === 'named' && ok.parsed.profile, 'acp-x');
  });

  it('引擎附加旗透传 engineExtraArgs（THC 不解释）', () => {
    const r = parseThcArgs(['-n', 'x', '-c', 'claude-code', '--foo', 'bar']);
    assert.equal(r.ok && r.parsed.mode === 'named' && r.parsed.engineExtraArgs.join(' '), '--foo bar');
  });

  it('CEO 四例：thc -n m-duty-cos --daemon -c claude-code 全形正解', () => {
    const r = parseThcArgs(['-n', 'm-duty-cos', '--daemon', '-c', 'claude-code']);
    assert.equal(r.ok, true);
    if (r.ok && r.parsed.mode === 'named') {
      assert.equal(r.parsed.seat, 'm-duty-cos');
      assert.equal(r.parsed.daemon, true);
      assert.equal(r.parsed.headless, false);
      assert.equal(r.parsed.engine, 'claude-code');
    } else assert.fail();
  });
});

describe('thc 判定矩阵 — fail-closed 头形与元旗', () => {
  it('空 argv / 无 -n 且非域名 → usage 拒（无席名的会话调用不成立）', () => {
    assert.equal(parseThcArgs([]).ok, false);
    const r = parseThcArgs(['--random-flag']);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.reason.includes('invalid command head'));
  });

  it('-n 缺席名 / -n 后接旗 → 拒', () => {
    assert.equal(parseThcArgs(['-n']).ok, false);
    assert.equal(parseThcArgs(['-n', '-p']).ok, false);
  });

  it('--version/--help 正形+usage 文本五域名齐', () => {
    const v = parseThcArgs(['--version'], '1.2.3');
    assert.equal(v.ok && v.parsed.mode === 'version' && v.parsed.version, '1.2.3');
    const h = parseThcArgs(['--help']);
    assert.equal(h.ok && h.parsed.mode === 'help', true);
    // tcos 勘正随改（CEO 20:32 训话）：THC_USAGE 文本全 tcos 正形化，'tos'=过渡别名
    // 零文本出正（MT-A1 照守）——断言只验正形五域，别名不要求出 usage 文本。
    for (const d of THC_DOMAINS) {
      if (d === 'tos') continue;
      assert.ok(THC_USAGE.includes(d));
    }
  });
});
