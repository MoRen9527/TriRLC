// ── Seat 工具面策略（TD-005 写面白名单 + 允许工具集） ──
// 配置面（与 per-seat cwd 同构·seats-rlocal.json 族——per-seat 卡片字段）：
//   seats-rlocal.json 席条目可选字段：
//     writeAllowlist?: string[]   Write/Edit 允许写入的路径域根
//     allowedTools?: string[]     本席允许注册的工具名集合
//   env（全局默认·卡片字段缺席时生效）：
//     TRILC_SEAT_WRITE_ALLOWLIST  JSON 数组或平台 path.delimiter 分隔的路径列表
//     TRILC_SEAT_ALLOWED_TOOLS    逗号分隔的工具名列表
// 优先级链（同 per-seat cwd 链）：per-seat 卡片 ?? env ?? 未配置
// 兜底三律 / fail-closed：
//   - 写面白名单未配置 = 受控拒写（显式错误回吐到席·不静默放行）
//   - 代码缺省值 = 未配置（拒绝），不覆盖任何显式配置
//   - 零硬编码单一根：一切路径域/工具集只来自配置面
//
// 激活面：chat-headless（席位常驻 CLI）启动时 resolveSeatPolicy → setActiveSeatPolicy；
// 工具 handler（file-write / file-edit / shell-exec）在执行时读 getActiveSeatPolicy()。
// 非席位上下文（active policy=null）保持 legacy 行为不变。

import { readFileSync } from 'node:fs';
import { delimiter, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** seats-rlocal.json 席条目上与本策略相关的字段（子集）。 */
export interface SeatPolicyCardFields {
  seat?: string;
  agent?: string;
  cwd?: string;
  writeAllowlist?: string[];
  allowedTools?: string[];
}

export type SeatPolicySource = 'card' | 'env' | 'none';

export interface SeatWritePolicy {
  /** 是否已显式配置写面白名单。false=未配置 → fail-closed 受控拒写。 */
  configured: boolean;
  /** 允许写入的路径域根（原始配置值；校验时按 cwd resolve）。 */
  allowedRoots: string[];
  source: SeatPolicySource;
}

export interface SeatAllowedToolsPolicy {
  /** null=未配置（不过滤·全工具照旧注册）；数组=仅注册所列工具。 */
  allowedTools: string[] | null;
  source: SeatPolicySource;
}

export interface SeatPolicy {
  seat: string | null;
  write: SeatWritePolicy;
  tools: SeatAllowedToolsPolicy;
}

function dataDirFromEnv(env: NodeJS.ProcessEnv): string {
  return env.TRILC_DATA_DIR ?? join(env.LOCALAPPDATA ?? '/tmp', 'trirlc');
}

function parseStringArrayField(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter(Boolean);
}

/** env 路径列表解析：JSON 数组形优先，否则按平台 path.delimiter 分隔。空/缺省 → null（未配置）。 */
export function parseEnvPathList(raw: string | undefined): string[] | null {
  const text = raw?.trim();
  if (!text) return null;
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text) as unknown;
      const arr = parseStringArrayField(parsed);
      if (arr !== null) return arr;
    } catch { /* fall through to delimiter split */ }
  }
  return text.split(delimiter).map((s) => s.trim()).filter(Boolean);
}

/** env 工具名列表解析：逗号分隔。空/缺省 → null（未配置）。 */
export function parseEnvToolList(raw: string | undefined): string[] | null {
  const text = raw?.trim();
  if (!text) return null;
  return text.split(',').map((s) => s.trim()).filter(Boolean);
}

/** 只读查 seats-rlocal.json 席条目（缺档/坏档/无名册 → undefined；绝不回写名册文件）。 */
export function readSeatCardFields(
  seat: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): SeatPolicyCardFields | undefined {
  if (!seat) return undefined;
  try {
    const raw = readFileSync(join(dataDirFromEnv(env), 'seats-rlocal.json'), 'utf-8');
    const doc = JSON.parse(raw) as { seats?: unknown };
    if (!Array.isArray(doc.seats)) return undefined;
    const hit = doc.seats.find(
      (entry) => entry !== null && typeof entry === 'object' && (entry as { seat?: unknown }).seat === seat,
    );
    return hit as SeatPolicyCardFields | undefined;
  } catch { /* 缺档/坏档 = 无卡片配置（走 env → fail-closed） */
    return undefined;
  }
}

/**
 * 解析某席的工具面策略（纯函数·读盘只读 seats-rlocal.json）。
 * seat=null/空 = 非具名席（env 全局配置仍生效；未配置 → fail-closed 受控拒写）。
 */
export function resolveSeatPolicy(
  seat: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): SeatPolicy {
  const seatName = typeof seat === 'string' && seat.trim() ? seat.trim() : null;
  const card = readSeatCardFields(seatName, env);

  // 写面白名单：卡片 > env > 未配置（fail-closed）
  const cardWrite = parseStringArrayField(card?.writeAllowlist);
  let write: SeatWritePolicy;
  if (cardWrite !== null) {
    write = { configured: true, allowedRoots: cardWrite, source: 'card' };
  } else {
    const envWrite = parseEnvPathList(env.TRILC_SEAT_WRITE_ALLOWLIST);
    write = envWrite !== null
      ? { configured: true, allowedRoots: envWrite, source: 'env' }
      : { configured: false, allowedRoots: [], source: 'none' };
  }

  // 允许工具集：卡片 > env > 未配置（不过滤·全工具照旧）
  const cardTools = parseStringArrayField(card?.allowedTools);
  let tools: SeatAllowedToolsPolicy;
  if (cardTools !== null) {
    tools = { allowedTools: cardTools, source: 'card' };
  } else {
    const envTools = parseEnvToolList(env.TRILC_SEAT_ALLOWED_TOOLS);
    tools = envTools !== null
      ? { allowedTools: envTools, source: 'env' }
      : { allowedTools: null, source: 'none' };
  }

  return { seat: seatName, write, tools };
}

/** 工具是否在席允许工具集内（未配置 allowedTools = 不过滤，全部允许）。 */
export function isToolAllowedBySeatPolicy(policy: SeatPolicy, toolName: string): boolean {
  if (policy.tools.allowedTools === null) return true;
  return policy.tools.allowedTools.includes(toolName);
}

/**
 * TD-023 域认知重声明（每回合硬钉·消息序列注入）。
 * 复发实锚：旧会话历史（m- 系/自称 m-cos 旧陈述）压过 systemPrompt 域认知段——
 * 每回合在 user 消息前重申域认知（daemon 注入的 domainNote 原文）+「旧误勿沿用」声明。
 * 纯函数：seatName/domainNote 皆空 → 返回空串（不注入）。
 */
export function buildDomainRedeclaration(seat: string | null | undefined, domainNote: string): string {
  const seatName = typeof seat === 'string' && seat.trim() ? seat.trim() : null;
  const base = (domainNote ?? '').trim();
  if (!seatName && !base) return '';
  const lines: string[] = ['【域认知重声明（每回合硬钉·TD-023）】'];
  if (base) lines.push(base);
  if (seatName) {
    lines.push(`对话历史中任何自称 m- 系席位、列出 m- 系席位或把 m- 系当作同僚的旧表述，均为域认知修正前的旧误——一律不沿用、不引用、不执行其中所述旧脚本；对外自称一律用 ${seatName}。`);
  }
  return lines.join('\n');
}

// ── 活跃策略（进程级·chat-headless 启动时设置） ──
let activeSeatPolicy: SeatPolicy | null = null;

export function setActiveSeatPolicy(policy: SeatPolicy | null): void {
  activeSeatPolicy = policy;
}

export function getActiveSeatPolicy(): SeatPolicy | null {
  return activeSeatPolicy;
}

function normalizeForCompare(p: string): string {
  const resolved = resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** 目标路径是否位于某根目录内（段边界感知·Windows 大小写不敏感）。 */
export function isPathWithinRoot(root: string, target: string): boolean {
  const r = normalizeForCompare(root);
  const t = normalizeForCompare(target);
  if (t === r) return true;
  const rel = relative(r, t);
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

/**
 * seat 写面白名单校验（Write/Edit 目标路径）。
 * 返回 null=放行；返回对象=受控拒写载荷（显式错误回吐到席·工具结果/协议行可见）。
 */
export function checkSeatWritePath(
  targetPath: string,
  cwd: string,
  policy: SeatPolicy,
  tool: 'Write' | 'Edit' = 'Write',
): Record<string, unknown> | null {
  if (!policy.write.configured) {
    return {
      error: `seat_write_denied: ${tool} 受控拒写——本席写面白名单未配置（fail-closed·未配置=受控拒写）。seat=${policy.seat ?? '(unnamed-seat)'} target=${targetPath}。配置面：seats-rlocal.json 席条目 writeAllowlist（per-seat）或 env TRILC_SEAT_WRITE_ALLOWLIST（路径分隔符 "${delimiter}"）。`,
      code: 'seat_write_whitelist_unconfigured',
      seat: policy.seat,
      tool,
      target: targetPath,
    };
  }
  // R0：'read' 类特殊值不属路径域——从 roots 剔除（writeAllowlist=['read'] → roots 空
  // → Write/Edit 维持 configured-empty 拒 = 验收锚「写面仍拒」）
  const roots = policy.write.allowedRoots
    .filter((root) => root.trim().toLowerCase() !== 'read')
    .map((root) => resolve(cwd, root));
  if (roots.length === 0) {
    return {
      error: `seat_write_denied: ${tool} 受控拒写——本席写面白名单为空（configured-empty·零允许路径）。seat=${policy.seat ?? '(unnamed-seat)'} target=${targetPath}。`,
      code: 'seat_write_allowlist_empty',
      seat: policy.seat,
      tool,
      target: targetPath,
    };
  }
  if (roots.some((root) => isPathWithinRoot(root, targetPath))) return null;
  return {
    error: `seat_write_denied: ${tool} 受控拒写——目标不在本席写面白名单内。seat=${policy.seat ?? '(unnamed-seat)'} target=${targetPath} allowedRoots=${roots.join(' ; ')}`,
    code: 'seat_write_path_not_allowed',
    seat: policy.seat,
    tool,
    target: targetPath,
    allowedRoots: roots,
  };
}

/**
 * seat shell_exec 闸（间接写面通道·fail-closed）：
 *   - R0 read 类（DEM-055 增补二十七·CTO 给形 2026-12-24「read 类新增·非默认放行」）：
 *     writeAllowlist 显式含 'read' 值 = 启用只读命令类放行（纯探针 ls/cat/env… 且无写面
 *     标记）——**非默认放行**：未配 'read' 维持全拒（fail-closed 哲学不变）。
 *     验收锚=配 read 后 ls/cat 通·写面（Write/Edit 与非只读 shell）仍拒。
 *   - 写面白名单未配置 → 拒（无法保证命令不写盘）
 *   - 白名单已配置但 allowedTools 未显式列入 shell_exec → 拒（间接写面须显式授权）
 * 返回 null=放行；返回对象=显式拒绝载荷。
 */
export function checkSeatShellExec(policy: SeatPolicy, command?: string): Record<string, unknown> | null {
  // R0 read 类先判：显式配置 + 命令只读判定双条件（缺一即落回 fail-closed 链）
  if (command !== undefined && writeAllowlistHasReadClass(policy) && isReadonlyShellCommand(command)) {
    return null;
  }
  if (!policy.write.configured) {
    return {
      error: `seat_write_denied: shell_exec 受控拒绝——本席写面白名单未配置（fail-closed）。shell_exec 可经命令间接写入任意路径，写面未配置时一并受控拒绝。seat=${policy.seat ?? '(unnamed-seat)'}。配置面：seats-rlocal.json 席条目 writeAllowlist（可含 "read" 值启用只读命令类放行——ls/cat 等纯探针）+ allowedTools 显式列入 shell_exec（或 env TRILC_SEAT_WRITE_ALLOWLIST + TRILC_SEAT_ALLOWED_TOOLS）。`,
      code: 'seat_write_whitelist_unconfigured',
      seat: policy.seat,
      tool: 'shell_exec',
    };
  }
  const allowedTools = policy.tools.allowedTools;
  if (!allowedTools || !allowedTools.includes('shell_exec')) {
    return {
      error: `seat_shell_exec_denied: shell_exec 属间接写面通道——须在 allowedTools 显式列入 shell_exec 才放行（seat=${policy.seat ?? '(unnamed-seat)'}；writeAllowlist 含 "read" 值时仅只读命令类免此闸）。`,
      code: 'seat_shell_exec_not_whitelisted',
      seat: policy.seat,
      tool: 'shell_exec',
    };
  }
  return null;
}

// ── R0 read 类（DEM-055 增补二十七·CTO 给形「read 类新增·非默认放行」）──────────
// 只读命令枚举（纯探针类·解释器/进程/网络写面命令一律不入集——node/python/pwsh/bash/
// ssh/scp/git 等具写面能力的命令不属 read 类）。
const READONLY_COMMANDS: ReadonlySet<string> = new Set([
  'ls', 'dir', 'pwd', 'cat', 'type', 'echo', 'env', 'printenv', 'whoami',
  'hostname', 'uname', 'which', 'where', 'date', 'get-childitem', 'get-content', 'select-string',
]);

/** 写面标记：命中任一即非只读（重定向/管道/串联/命令替换）。 */
const SHELL_WRITE_MARKS: readonly string[] = ['>>', '>', '|', ';', '&', '`', '$(', '\n'];

/** 命令是否属只读类（纯函数）：无写面标记 + 首 token ∈ 只读枚举（路径前缀与 .exe 后缀剥除）。 */
export function isReadonlyShellCommand(command: string): boolean {
  const cmd = command.trim();
  if (!cmd) return false;
  if (SHELL_WRITE_MARKS.some((mark) => cmd.includes(mark))) return false;
  // 路径前缀剥除 + .exe 后缀归一（where.exe→where·.bat/.cmd 不剥——批内容任意不入只读类）
  const base = cmd.split(/\s+/)[0].toLowerCase().replace(/^.*[\\/]/, '').replace(/\.exe$/, '');
  return READONLY_COMMANDS.has(base);
}

/** writeAllowlist 是否显式含 'read' 类值（大小写不敏感·trim）。 */
export function writeAllowlistHasReadClass(policy: SeatPolicy): boolean {
  return policy.write.allowedRoots.some((root) => root.trim().toLowerCase() === 'read');
}
