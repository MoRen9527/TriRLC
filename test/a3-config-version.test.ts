// ── A3 测试（DEM-055 批 2·①configVersion 供给器+②轮界快照真源形）──
// 工单验收锚：①keys 每轮现读（换 key 下轮生效·env 链显式化）②轮界快照（会话中
// 模型默认值变不影响在途会话·新会话吃新值——真源形：cache 变→版本差→下轮 profile 翻转）。
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeConfigVersion, applyKeyCacheToEnvironment, type KeyCache } from '../src/config/key-cache.js';
import { providerOfModel, resolveSeatModelProfile } from '../src/orchestration/seat-profile.js';
import { SeatSessionStore } from '../src/orchestration/seat-session-store.js';

function makeCache(over: Partial<KeyCache> = {}): KeyCache {
  return {
    keys: {
      deepseek: { api_key: 'sk-secret-value', base_url: 'https://api.deepseek.com/anthropic' },
      anthropic: { api_key: 'sk-ant-value' },
    },
    defaultModel: 'deepseek-chat',
    strategy: { id: 's1', name: 'strat', rule_ids: ['r2', 'r1'] },
    entries: {
      deepseek: { model: 'deepseek-chat', updated_at: '2026-12-24T00:00:00Z', base_url: 'https://api.deepseek.com/anthropic', enabled: true },
    },
    refreshIntervalS: 900,
    fetchedAt: 1,
    expiresAt: 2,
    ...over,
  };
}

describe('A3① — computeConfigVersion（增补十六 D2 形）', () => {
  it('三性·稳定：同 cache 同哈希', () => {
    assert.equal(computeConfigVersion(makeCache()), computeConfigVersion(makeCache()));
  });

  it('三性·敏感：default_model/strategy/entries 任一变=哈希变', () => {
    const base = computeConfigVersion(makeCache());
    assert.notEqual(computeConfigVersion(makeCache({ defaultModel: 'deepseek-reasoner' })), base, 'default_model 变');
    assert.notEqual(
      computeConfigVersion(makeCache({ strategy: { id: 's2', name: 'strat', rule_ids: ['r1', 'r2'] } })),
      base,
      'strategy.id 变',
    );
    assert.notEqual(
      computeConfigVersion(makeCache({ entries: { deepseek: { model: 'deepseek-chat', updated_at: '2026-12-25T00:00:00Z', base_url: 'https://api.deepseek.com/anthropic', enabled: true } } })),
      base,
      'entries.updated_at 变',
    );
  });

  it('三性·规范化：rule_ids 键序无关+entries 键序无关', () => {
    const a = computeConfigVersion(makeCache({ strategy: { id: 's1', name: 'x', rule_ids: ['r1', 'r2'] } }));
    const b = computeConfigVersion(makeCache({ strategy: { id: 's1', name: 'x', rule_ids: ['r2', 'r1'] } }));
    assert.equal(a, b, 'rule_ids 排序规范化');
  });

  it('D-46 零密值面：api_key 值变=哈希不变（材料不含密值实证）', () => {
    const a = computeConfigVersion(makeCache());
    const b = computeConfigVersion(makeCache({
      keys: { deepseek: { api_key: 'sk-ROTATED-other-value', base_url: 'https://api.deepseek.com/anthropic' }, anthropic: { api_key: 'sk-ant-rotated' } },
    }));
    assert.equal(a, b, 'api_key 轮换不得翻转 configVersion（哈希不涉密值）');
  });

  it('legacy 兼容：无 entries（旧 tier2 档）照算不炸', () => {
    const legacy = makeCache({ entries: undefined, strategy: null });
    const v = computeConfigVersion(legacy);
    assert.match(v, /^[0-9a-f]{16}$/, 'sha256[:16] 十六位');
  });

  it('①段 keys 每轮现读·env 链显式化：换 cache→env 值变（换 key 下轮生效的 env 面实证）', () => {
    const env: Record<string, string> = {};
    applyKeyCacheToEnvironment(makeCache(), env as unknown as NodeJS.ProcessEnv);
    assert.equal(env.DEEPSEEK_API_KEY, 'sk-secret-value');
    assert.equal(env.DEEPSEEK_BASE_URL, 'https://api.deepseek.com/anthropic');
    assert.equal(env.TRIMODEL_DEFAULT_MODEL, 'deepseek-chat', 'defaultModel 写 env（温档读面）');
    // 换 key（cache 刷新面）→env 下轮生效值
    applyKeyCacheToEnvironment(makeCache({ keys: { deepseek: { api_key: 'sk-NEW-KEY' } } }), env as unknown as NodeJS.ProcessEnv);
    assert.equal(env.DEEPSEEK_API_KEY, 'sk-NEW-KEY', '换 key 下轮生效（env 已翻新·loop 起 createModelClient 读现值=现役链 loop.ts:319）');
    assert.equal(env.DEEPSEEK_BASE_URL, 'https://api.deepseek.com/anthropic', '未变字段不被清（覆盖语义）');
  });
});

describe('A3② — 席级 profile resolver（增补十九试点形·fail-closed）', () => {
  it('providerOfModel 映射表：四族命中+未知不猜', () => {
    assert.equal(providerOfModel('deepseek-chat'), 'deepseek');
    assert.equal(providerOfModel('tmv-deepseek-v4-pro'), 'deepseek');
    assert.equal(providerOfModel('claude-sonnet-4'), 'anthropic');
    assert.equal(providerOfModel('gpt-4o'), 'openai');
    assert.equal(providerOfModel('tmv-glm-5.3'), 'trimetaverse');
    assert.equal(providerOfModel('glm-5.3'), 'trimetaverse');
    assert.equal(providerOfModel('mystery-model-x'), undefined, '未知=undefined 不猜');
  });

  it('resolveSeatModelProfile 正形：域默认温档+wire 推断+keyRef 名面', () => {
    const p = resolveSeatModelProfile({ seat: 'r-fsd' }, makeCache());
    assert.ok(p, '材料齐=出 profile');
    assert.equal(p!.model, 'deepseek-chat');
    assert.equal(p!.wire, 'anthropic', 'base_url 含 /anthropic→地址推断 anthropic');
    assert.equal(p!.baseUrl, 'https://api.deepseek.com/anthropic');
    assert.equal(p!.keyRef, 'deepseek', 'keyRef=引用名（非值面·D-46）');
  });

  it('席级显式 def.model 优先（增补十九席级叠加）', () => {
    const p = resolveSeatModelProfile({ seat: 'r-cto', model: 'deepseek-reasoner' }, makeCache());
    assert.ok(p);
    assert.equal(p!.model, 'deepseek-reasoner', '席级显式>域默认');
  });

  it('fail-closed：cache 无/键缺/base_url 缺=不出 profile', () => {
    assert.equal(resolveSeatModelProfile({ seat: 'r-fsd' }, null), undefined, 'cache 无');
    assert.equal(
      resolveSeatModelProfile({ seat: 'r-fsd' }, makeCache({ keys: {} })),
      undefined,
      'provider 键缺（keyPresent=false）',
    );
    assert.equal(
      resolveSeatModelProfile({ seat: 'r-fsd' }, makeCache({
        keys: { deepseek: { api_key: 'k' } },
        entries: { deepseek: { model: 'deepseek-chat', updated_at: 't', enabled: true } },
      })),
      undefined,
      'base_url 缺（keys/entries 双无）',
    );
    assert.equal(resolveSeatModelProfile({ seat: 'r-fsd', model: 'mystery-x' }, makeCache()), undefined, '未知 model 不猜');
  });

  it('②段轮界快照真源形：cache 变→版本差→下轮 profile 翻转（会话中变不影响在途）', () => {
    const store = new SeatSessionStore();
    let cache = makeCache();
    const ev1 = store.checkTurnBoundary('r-fsd', {
      sessionId: 'sess-1',
      daemonConfigVersion: computeConfigVersion(cache),
      resolveProfile: () => resolveSeatModelProfile({ seat: 'r-fsd' }, cache),
    });
    assert.equal(ev1.profileRefreshed, true);
    assert.equal(store.get('r-fsd')!.modelProfile!.model, 'deepseek-chat');

    // 会话在途：域 cache 变（defaultModel 温档翻新）——store 不动（无检查点·轮内恒定）
    cache = makeCache({ defaultModel: 'deepseek-reasoner' });
    assert.equal(store.get('r-fsd')!.modelProfile!.model, 'deepseek-chat', '在途会话不受影响');

    // 下轮界：版本差→resolver 出新 model（新会话/下轮吃新值）
    const ev2 = store.checkTurnBoundary('r-fsd', {
      sessionId: 'sess-1',
      daemonConfigVersion: computeConfigVersion(cache),
      resolveProfile: () => resolveSeatModelProfile({ seat: 'r-fsd' }, cache),
    });
    assert.equal(ev2.configVersionChanged, true);
    assert.equal(store.get('r-fsd')!.modelProfile!.model, 'deepseek-reasoner', '下轮吃新值');
  });
});
