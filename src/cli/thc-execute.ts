// ── thc 执行计划面（DEM-055 批 1 P2.4·执行链接线；P2.5 窗后首批接入分派形扩）──
// 纯 plan 函数（可测）：thc 解析结果 → 执行计划（spawn argv/daemon HTTP 调用/not-wired/
// external-engine）——cli-thc.ts 薄执行层按计划跑。
// P2.5 三批剪裁（CTO 定形卷 2026-12-24·首批=dsh-text+openai 槽）：
//   dsh→external-engine（protocol 'dsh-text'·单发 boot 形照 TriRMC session-bridge 现役实锚）
//   claude-code/dsh-acp→保持 not-wired（次批/三批落·剪裁原文）。
// dsh rc.2 实锚（TriRMC session-bridge 入册）：--session-id 只认带前缀全形 session-<uuid>。

import type { ThcCommand, ThcEngine } from './thc-args.js';
import type { ThcDomainConfigFile } from './thc-domain.js';

export type ExternalEngineProtocol = 'stream-json' | 'dsh-text' | 'acp-jsonrpc';

export type ThcExecutionPlan =
  | { kind: 'foreground-spawn'; argv: string[]; label: string }
  | { kind: 'daemon-start'; argv: string[]; label: string }
  | { kind: 'daemon-deliver'; url: string; body: string; headers: Record<string, string>; label: string }
  | {
      kind: 'external-engine';
      engine: Exclude<ThcEngine, 'thc'>;
      protocol: ExternalEngineProtocol;
      /** 引擎二进制解析链（①TRILC_<ENGINE>_BIN env→②PATH which——实勘位候部署窗·dev 机零二进制照 D-24 机位断言）。 */
      bin: string;
      binSource: 'env' | 'path' | 'unresolved';
      argv: string[];
      label: string;
    }
  | { kind: 'not-wired'; reason: string; exitCode: 2 };

/** dsh 二进制解析链（TriRMC bridge 四链同形简化：env→PATH·unresolved=计划照出执行层显式指引）。 */
export function resolveExternalBin(engine: 'dsh' | 'claude-code' | 'dsh-acp', env: NodeJS.ProcessEnv = process.env): { bin: string; source: 'env' | 'path' | 'unresolved' } {
  const envKey = engine === 'dsh' ? 'TRILC_DSH_BIN' : engine === 'claude-code' ? 'TRILC_CLAUDE_BIN' : 'TRILC_DSH_ACP_BIN';
  const fromEnv = env[envKey]?.trim();
  if (fromEnv) return { bin: fromEnv, source: 'env' };
  // PATH 面照 TriRMC 形：dsh 候补实勘位先于 which（sg 机 /srv/fleet/dsh/node_modules/.bin/dsh）
  const fallbackProbe = engine === 'dsh' ? '/srv/fleet/dsh/node_modules/.bin/dsh' : engine === 'claude-code' ? 'claude' : 'dsh';
  return { bin: fallbackProbe, source: env.PATH ? 'path' : 'unresolved' };
}

/** dsh 文本协议单发 boot 形（TriRMC session-bridge 现役实锚照落·会话续接面候次批如实注记）。 */
export function planDshTextEngine(cmd: Extract<ThcCommand, { mode: 'named' }>, task: string): Extract<ThcExecutionPlan, { kind: 'external-engine' }> {
  const { bin, source } = resolveExternalBin('dsh');
  return {
    kind: 'external-engine',
    engine: 'dsh',
    protocol: 'dsh-text',
    bin,
    binSource: source,
    argv: [bin, '--profile', 'headless', task],
    label: `external dsh boot (${cmd.seat}·profile headless)`,
  };
}

/**
 * daemon internal API 鉴权头（P3·CTO 硬提醒①：X-Internal-Token 非 Bearer——现役实锚
 * app.ts internal 族）。token 读 env 值面零打印（D-46）。
 */
export function daemonAuthHeaders(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const token = env.TRILC_INTERNAL_TOKEN;
  return token ? { 'X-Internal-Token': token } : {};
}

/** 命名会话执行计划（thc -n <seat> [-p] [-c engine]）。 */
export function planNamedSession(
  cmd: Extract<ThcCommand, { mode: 'named' }>,
  rosterAgentOf: (seat: string) => string | undefined,
  daemonBaseUrl = 'http://127.0.0.1:8711',
): ThcExecutionPlan {
  if (cmd.engine === 'dsh') {
    // P2.5 首批（CTO 定形三批剪裁）：dsh-text 面=单发 boot（会话续接面候次批注记）
    const task = cmd.headless
      ? `seat session opened (thc -n ${cmd.seat} -p)`
      : `seat session opened (thc -n ${cmd.seat})`;
    return planDshTextEngine(cmd, task);
  }
  if (cmd.engine === 'dsh-acp') {
    // P2.5 三批（CTO 定形卷 2026-12-24）：acp-jsonrpc 面=stdio 常驻子进程计划形——
    // dsh --profile acp-<seat>（v3 §2.6 示例形·--profile 显式传或缺省 acp-<seat> 派生）；
    // 帧层消费=TriCode acp-client 抽包面（@tricompany/protocol-adapter 第二批续抽·执行
    // 分派=cli-thc 薄执行层窗同批）——本计划形=接口位完备可测（bin 解析链同 dsh 面）。
    const profile = cmd.profile ?? `acp-${cmd.seat}`;
    const { bin, source } = resolveExternalBin('dsh-acp');
    return {
      kind: 'external-engine',
      engine: 'dsh-acp',
      protocol: 'acp-jsonrpc',
      bin,
      binSource: source,
      argv: [bin, '--profile', profile],
      label: `external dsh-acp stdio (${cmd.seat}·profile ${profile})`,
    };
  }
  if (cmd.engine !== 'thc') {
    // P2.5 三批剪裁：claude-code=次批——not-wired 保持（可测判据）
    return { kind: 'not-wired', reason: `engine ${cmd.engine} adapter pending（P2.5 三批剪裁：claude-code 次批）`, exitCode: 2 };
  }
  const agent = rosterAgentOf(cmd.seat);
  if (!agent) {
    return { kind: 'not-wired', reason: `seat not in roster: ${cmd.seat}（席位档 seats-rlocal.json 无此席——先配名册）`, exitCode: 2 };
  }
  if (cmd.headless) {
    // -p：headless 懒拉起持续会话=经域 daemon 通道（daemon deliver 内建懒拉起·保持会话）
    return {
      kind: 'daemon-deliver',
      url: `${daemonBaseUrl}/internal/v1/agents/${encodeURIComponent(cmd.seat)}/message`,
      body: JSON.stringify({ message: `seat session opened (thc -n ${cmd.seat} -p)`, timeoutMs: 120_000 }),
      headers: daemonAuthHeaders(),
      label: `daemon-deliver ${cmd.seat}`,
    };
  }
  // 无 -p：命名常驻独立进程 CLI（前台·同 claude code -n 形）
  return {
    kind: 'foreground-spawn',
    argv: [process.execPath, 'dist/cli.js', 'chat', '--headless', '--agent', agent, '-n', cmd.seat, '--timeout-ms', '300000'],
    label: `foreground chat ${cmd.seat} (${agent})`,
  };
}

/** 域模式执行计划（thc <domain>）。 */
export function planDomainLaunch(
  cmd: Extract<ThcCommand, { mode: 'domain' }>,
  domainConfig: ThcDomainConfigFile,
): ThcExecutionPlan {
  const entry = domainConfig.domains[cmd.domain];
  if (!entry) {
    return { kind: 'not-wired', reason: `domain ${cmd.domain} not in config`, exitCode: 2 };
  }
  // IPD minimal 剪裁（v3 §三）：本窗接线=trirlc 本机试点域（daemon start+席位档 thc-resident
  // 面由域 daemon 侧席档管理）；其他域现役 dsh 保持=阶段①零施工（显式 not-wired 可测）。
  if (cmd.domain !== 'trirlc') {
    return {
      kind: 'not-wired',
      reason: `domain ${cmd.domain} launch not wired in this window（试点期现役 seatProfile=${entry.seatProfile} 保持·v3 §三 阶段①零施工）`,
      exitCode: 2,
    };
  }
  if (entry.seatProfile !== 'thc-resident') {
    return { kind: 'not-wired', reason: `domain trirlc seatProfile=${entry.seatProfile}（thc-resident 才走本机域拉起）`, exitCode: 2 };
  }
  return { kind: 'daemon-start', argv: [process.execPath, 'dist/cli.js', 'start'], label: 'domain daemon start (trirlc·thc-resident 14 席档)' };
}
