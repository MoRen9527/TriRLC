// ── Seat Model Profile resolver（DEM-055 批 2 A3②·增补十九席级叠加试点形）──
// 席级 profile={model, wire, baseUrl, keyRef}解析（A1 会话表 profileResolver 接线位
// 真源）——优先级链（增补十九 §三）：席级显式（SeatDefinition.model）>域默认
// （key-cache defaultModel 温档）。
// 试点边界（增补十八①/二十）：wire 只落 openai/anthropic 二值判定（wire-protocol
// 中期形·TriModel 导出）；provider 内置缺省端点面不在 RLC 复制——baseUrl 只从
// cache 摘要面取·缺=不出 profile（fail-closed 不猜·A1 保护形语义一致）。
// keyRef=键引用名（provider 名面·D-46 值面零入）——键有效性解析候 P2.5 外引擎窗。

import type { SeatDefinition } from './seat-sessions.js';
import type { SessionModelProfile } from './seat-session-store.js';
import { getKeyCache, type KeyCache } from '../config/key-cache.js';
import { inferWireProtocol, PROVIDER_BUILTIN_WIRE } from 'trimodel';

/** model 字符串 → provider 键引用名（cache.keys 族四枚举面）。未知=undefined 不猜。 */
export function providerOfModel(model: string): 'deepseek' | 'anthropic' | 'openai' | 'trimetaverse' | undefined {
  const m = model.toLowerCase();
  if (m.startsWith('deepseek') || m.startsWith('tmv-deepseek')) return 'deepseek';
  if (m.startsWith('claude') || m.startsWith('anthropic')) return 'anthropic';
  if (/^(gpt|o[1345]|chatgpt|text-)/.test(m)) return 'openai';
  if (m.startsWith('tmv-') || m.startsWith('glm')) return 'trimetaverse';
  return undefined;
}

/**
 * 席级 modelProfile 解析（A1 profileResolver 接线位真源·试点形）：
 * - model=席级显式 def.model ?? 域默认 keyCache.defaultModel（温档·轮界快照语义由
 *   A1 轮界机制承载——本函数只在轮界翻转时被调·轮内不现读）。
 * - wire=resolveWireProtocol 试点链：席级显式（现役 SeatDefinition 无 wire 字段=跳）
 *   > baseUrl 地址推断 > provider 内置缺省（PROVIDER_BUILTIN_WIRE）。
 * - baseUrl/keyRef 只从 cache 摘要面取；材料缺（cache 无/无该 provider/base_url 缺）
 *   =返回 undefined（不出 profile·保护形）。
 */
export function resolveSeatModelProfile(def: Pick<SeatDefinition, 'seat' | 'model'>, cache: KeyCache | null = getKeyCache()): SessionModelProfile | undefined {
  const model = def.model?.trim() || cache?.defaultModel?.trim() || '';
  if (!model) return undefined;
  const provider = providerOfModel(model);
  if (!provider) return undefined;
  const summary = cache?.entries?.[provider];
  const keyPresent = cache?.keys?.[provider] !== undefined;
  const baseUrl = summary?.base_url ?? cache?.keys?.[provider]?.base_url;
  if (!baseUrl || !keyPresent) return undefined; // 材料缺=不出 profile（fail-closed）
  const wire = inferWireProtocol(baseUrl)
    ?? PROVIDER_BUILTIN_WIRE[provider as keyof typeof PROVIDER_BUILTIN_WIRE]
    ?? 'openai'; // 增补十八①：缺省 wire=openai 试点形
  return {
    model,
    wire: wire === 'anthropic' ? 'anthropic' : 'openai',
    baseUrl,
    keyRef: provider,
  };
}
