// ── thc 域配置单一来源（DEM-055 批 1 P2.3·v3 卷 §2.2/§三+CTO 补充 b）──
// R18 防散写：域档写一处（本模块=唯一读取口）·schema 版本字段+谁改谁签（modifiedBy
// 必填+signedAt）——增补十六 flow 归口同调。
// 出厂内置形（DEFAULT_DOMAIN_CONFIG·v3 §三 三域常驻档落法）+ 显式配置文件覆写
// （<dataDir>/thc-domains.json·schema fail-closed 校验：坏档=拒用回出厂+warn 留痕）。

// P2.5 定形五点⑤（CTO 2026-12-24）：1.0.0→1.1.0 minor——seatProfile→引擎映射可选字段
// （engineMap·缺省映射=现役形零变·谁改谁签照 P2.3）。
export const THC_DOMAIN_CONFIG_SCHEMA_VERSION = '1.1.0';

export interface ThcDomainEntry {
  /** 总编排缺省（v3 §2.2：tcos=开·其余=关）。 */
  orchestration: boolean;
  /** 席位档形：dsh-acp（tcos 现役）/ dsh-headless（TriRMC 阶段①）/ thc-resident（TriRLC 14 席常驻）。 */
  seatProfile: 'dsh-acp' | 'dsh-headless' | 'thc-resident' | 'daemon-only';
}

export interface ThcDomainConfigFile {
  schemaVersion: string;
  /** 谁改谁签（CTO 补充 b）：修改者标识必填。 */
  modifiedBy: string;
  /** 签改时刻（ISO·显式配置必填）。 */
  signedAt: string;
  domains: Partial<Record<'tcos' | 'tos' | 'trimmc' | 'trimlc' | 'trirmc' | 'trirlc', ThcDomainEntry>>;
  /** P2.5 可选字段（1.1.0·minor）：seatProfile→thc -c 引擎映射（缺省映射=现役形：
   * dsh-acp→dsh-acp/dsh-headless→dsh/thc-resident→thc/daemon-only→(无席)）。
   * 键=seatProfile 枚举·值=ThcEngine 三外引擎之一+thc。 */
  engineMap?: Partial<Record<ThcDomainEntry['seatProfile'], 'thc' | 'claude-code' | 'dsh' | 'dsh-acp'>>;
}

/** 缺省引擎映射（engineMap 缺省=现役形零变·P2.5 定形五点⑤）。 */
export const DEFAULT_ENGINE_MAP: NonNullable<ThcDomainConfigFile['engineMap']> = {
  'dsh-acp': 'dsh-acp',
  'dsh-headless': 'dsh',
  'thc-resident': 'thc',
  'daemon-only': 'thc',
};

/** 出厂内置（v3 §三 三域常驻档落法·代码常量=零配置可用形）。 */
export const DEFAULT_DOMAIN_CONFIG: ThcDomainConfigFile = {
  schemaVersion: THC_DOMAIN_CONFIG_SCHEMA_VERSION,
  modifiedBy: 'factory-default',
  signedAt: '2026-12-24T00:00:00+08:00',
  domains: {
    tcos: { orchestration: true, seatProfile: 'dsh-acp' },   // 域面词正形（CEO 10:38/20:32 勘正·与 tos 机器别名同义同配）
    tos: { orchestration: true, seatProfile: 'dsh-acp' },
    trirmc: { orchestration: false, seatProfile: 'dsh-headless' },
    trirlc: { orchestration: false, seatProfile: 'thc-resident' },
    trimmc: { orchestration: false, seatProfile: 'daemon-only' },
    trimlc: { orchestration: false, seatProfile: 'daemon-only' },
  },
};

export interface ResolvedDomainConfig {
  config: ThcDomainConfigFile;
  source: 'builtin' | 'file';
}

/** schema 校验（fail-closed：schemaVersion 不符/缺 modifiedBy·signedAt/domains 空 → 拒）。 */
export function validateDomainConfigFile(obj: unknown): { ok: true; config: ThcDomainConfigFile } | { ok: false; reason: string } {
  if (!obj || typeof obj !== 'object') return { ok: false, reason: 'not an object' };
  const o = obj as Record<string, unknown>;
  if (o.schemaVersion !== THC_DOMAIN_CONFIG_SCHEMA_VERSION) {
    return { ok: false, reason: `schemaVersion mismatch: got ${String(o.schemaVersion)}, expect ${THC_DOMAIN_CONFIG_SCHEMA_VERSION}` };
  }
  if (typeof o.modifiedBy !== 'string' || !o.modifiedBy.trim()) return { ok: false, reason: 'modifiedBy required（谁改谁签）' };
  if (typeof o.signedAt !== 'string' || !o.signedAt.trim()) return { ok: false, reason: 'signedAt required' };
  if (!o.domains || typeof o.domains !== 'object') return { ok: false, reason: 'domains required' };
  const domains = o.domains as Record<string, unknown>;
  for (const [domain, entry] of Object.entries(domains)) {
    const e = entry as Record<string, unknown> | null;
    if (!e || typeof e !== 'object') return { ok: false, reason: `domains.${domain} not an object` };
    if (typeof e.orchestration !== 'boolean') return { ok: false, reason: `domains.${domain}.orchestration must be boolean` };
    const sp = e.seatProfile;
    if (sp !== 'dsh-acp' && sp !== 'dsh-headless' && sp !== 'thc-resident' && sp !== 'daemon-only') {
      return { ok: false, reason: `domains.${domain}.seatProfile invalid: ${String(sp)}` };
    }
  }
  // P2.5：engineMap 可选（缺省映射现役形）——在=必须 object 且值合法（fail-closed 同族）
  if (o.engineMap !== undefined) {
    if (typeof o.engineMap !== 'object' || o.engineMap === null) {
      return { ok: false, reason: 'engineMap must be object when present' };
    }
    const validEngines = ['thc', 'claude-code', 'dsh', 'dsh-acp'];
    const validProfiles = ['dsh-acp', 'dsh-headless', 'thc-resident', 'daemon-only'];
    for (const [profile, engine] of Object.entries(o.engineMap as Record<string, unknown>)) {
      if (!validProfiles.includes(profile)) return { ok: false, reason: `engineMap.${profile} invalid seatProfile` };
      if (typeof engine !== 'string' || !validEngines.includes(engine)) {
        return { ok: false, reason: `engineMap.${profile} invalid engine: ${String(engine)}` };
      }
    }
  }
  return { ok: true, config: o as unknown as ThcDomainConfigFile };
}

/**
 * 域配置解析（唯一读取口·单一来源）：显式文件覆写出厂内置；文件缺席/坏档 → 出厂形
 * （坏档 warn 留痕由调用方 record——本函数返回 source 供日志）。
 */
export function resolveDomainConfig(readFile?: (path: string) => string | null): ResolvedDomainConfig {
  if (readFile) {
    const raw = readFile('thc-domains.json');
    if (raw !== null) {
      try {
        const parsed = validateDomainConfigFile(JSON.parse(raw));
        if (parsed.ok) {
          // merge 语义：显式域覆写出厂·未覆写域走出厂补全（部分覆写=安全形）
          const merged: ThcDomainConfigFile = {
            ...parsed.config,
            domains: { ...DEFAULT_DOMAIN_CONFIG.domains, ...parsed.config.domains },
          };
          return { config: merged, source: 'file' };
        }
        console.warn(`[thc:domain-config] rejected (fail-closed → builtin): ${parsed.reason}`);
      } catch {
        console.warn('[thc:domain-config] parse failed (fail-closed → builtin)');
      }
    }
  }
  return { config: DEFAULT_DOMAIN_CONFIG, source: 'builtin' };
}
