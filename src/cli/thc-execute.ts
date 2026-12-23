// ── thc 执行计划面（DEM-055 批 1 P2.4·执行链接线）──
// 纯 plan 函数（可测）：thc 解析结果 → 执行计划（spawn argv/daemon HTTP 调用/not-wired）；
// cli-thc.ts 薄执行层（spawn/fetch 按计划跑）。外引擎（claude-code/dsh/dsh-acp）实现体
// 候窗（CTO 裁·接口位留）→ not-wired 计划（exit 2）。

import type { ThcCommand } from './thc-args.js';
import type { ThcDomainConfigFile } from './thc-domain.js';

export type ThcExecutionPlan =
  | { kind: 'foreground-spawn'; argv: string[]; label: string }
  | { kind: 'daemon-start'; argv: string[]; label: string }
  | { kind: 'daemon-deliver'; url: string; body: string; headers: Record<string, string>; label: string }
  | { kind: 'not-wired'; reason: string; exitCode: 2 };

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
  if (cmd.engine !== 'thc') {
    // CTO 裁：外引擎实现体候窗（接口位已留）——not-wired 可测判据
    return { kind: 'not-wired', reason: `engine ${cmd.engine} adapter pending（外引擎薄适配器候窗·thc 壳接口位已留）`, exitCode: 2 };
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
