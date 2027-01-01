// ── thc seat 高危操控 CLI（工③·BOD 值守派工·CEO 00:08 令+registry 补令·CTO 设计段裁定 2027-01-02）──
// 统一入口 `thc seat <action> <seat>`（动作注册表·新动作注册即入集·CLI 骨架零改）。
// 动作白名单制：不开任意键注入——新动作=注册新 action（处理器+权限标签+审计模板）。
// 平台分支器：windows=实实现（AppActivate+SendKeys·§1681 两保险）；mac/linux=占位 stub
// 显式 NOT-IMPLEMENTED（兜底三律：显式失败可探·禁静默失败——候选 osascript/xdotool 注释不实现）。
// 鉴权两级 ACL（CEO 全权+COS 代裁·D-39 对齐）：env THC_SEAT_ACL_TOKENS 未设=拒启形全拒
// （fail-closed·B1-1 清零先例同构）——起步=本机静态 token 对表（HMAC 签名链候窗债 TD-F3）。
// 审计全留痕：谁(role)/何时(ts)/对哪个窗(seat)/发了什么(keysFace)/验证结果(verified) 五要素——
// **鉴权 token 值面禁入审计卷**（D-46 照守·CTO 门审预注②）。

import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// ── usage（CTO 门审预注①入卷：--token 值面=进程列表/history 暴露面——常规走 env 指引照守）──

export const SEAT_USAGE = [
  'Usage:',
  '  thc seat <action> <seat> [--role <ceo|cos>] [--token <值>]   高危操控（动作白名单制·registry）',
  '  thc seat --list                                            列已注册动作集（action·minRole·label）',
  '',
  '鉴权（两级 ACL·CEO 全权+COS 代裁）：',
  '  常规走 env：THC_SEAT_ROLE + THC_SEAT_TOKEN（--token 仅应急——参数形=进程列表/history 值面暴露面）',
  '  ACL 表：env THC_SEAT_ACL_TOKENS（JSON {"ceo":"<token>","cos":"<token>"}）——未设=全拒（fail-closed）',
  '  审计卷：data/seat-acl-audit.jsonl（env THC_SEAT_AUDIT_PATH 可覆）——谁/何时/对哪个窗/发了什么/验证结果全留痕',
  '  窗标题映射：env THC_SEAT_WINDOWS（JSON {"<seat>":"<窗标题>"}·缺省=seat 名直作标题匹配）',
  '',
  '平台：windows=实实现（AppActivate+SendKeys·两保险随行）；mac/linux=NOT-IMPLEMENTED（显式错·候选 osascript/xdotool 候窗）',
].join('\n');

// ── 动作注册表 ──

export type SeatRole = 'ceo' | 'cos';
export type SeatPlatform = 'windows' | 'mac' | 'linux';

/** 动作定义（registry 件·处理器+权限标签+审计模板三件随 action 走）。 */
export interface SeatActionDef {
  /** 动作词（CLI 面 thc seat <action>·registry 键）。 */
  action: string;
  /** 显示/审计用动作名。 */
  label: string;
  /** SendKeys 序列构造（白名单键面·注册时定形）。 */
  buildKeys: (seat: string) => string;
  /** 最低权限角色（ceo=仅 CEO·cos=COS 代裁亦通·CEO 恒通照 D-39 三类保留权语系）。 */
  minRole: SeatRole;
  /** 审计模板（appendLine 形·{role}/{seat} 槽）。 */
  auditTemplate: string;
}

/** 初始动作集（clear/stop 两件·CEO/BOD 派工令定——stop 令文本=保守收尾形·候 CEO/BOD 词面确认）。 */
export const SEAT_ACTION_REGISTRY: SeatActionDef[] = [
  {
    action: 'clear',
    label: '席位窗 /clear（上下文清·新窗）',
    buildKeys: () => '/clear{ENTER}',
    minRole: 'cos',
    auditTemplate: 'seat-clear → {seat}',
  },
  {
    action: 'stop',
    label: '席位窗停工令文本',
    buildKeys: () => '〔停工令〕即刻收尾当前任务：落工作快照、停后续动作、报现状候令。{ENTER}',
    minRole: 'cos',
    auditTemplate: 'seat-stop → {seat}',
  },
];

/** 动作注册缝（新动作=注册新 action 即入集·CLI 骨架零改——CEO 补令 registry 形核心面）。 */
export function registerSeatAction(def: SeatActionDef): void {
  const existing = SEAT_ACTION_REGISTRY.find((d) => d.action === def.action);
  if (existing) throw new Error(`seat action already registered: ${def.action}`);
  SEAT_ACTION_REGISTRY.push(def);
}

/** 动作集查询（CLI usage/分派消费）。 */
export function lookupSeatAction(action: string): SeatActionDef | null {
  return SEAT_ACTION_REGISTRY.find((d) => d.action === action) ?? null;
}

// ── 平台驱动 ──

export interface SeatDriverResult {
  activated: boolean;
  sent: boolean;
  /** 探针验证三态（§1681 两保险②·null=不可探如实态）。 */
  verified: boolean | null;
  /** 驱动面摘要（审计行补足）。 */
  detail?: string;
}

export interface SeatPlatformDriver {
  platform: SeatPlatform;
  /** 激活目标窗并注入键序列（windows 实实现·mac/linux stub 显式错）。 */
  activateAndSend(windowTitle: string, keys: string): Promise<SeatDriverResult>;
}

/** windows 驱动（powershell EncodedCommand 形——UTF-16LE base64·零转义面·中文令文本安全）。
 *  §1681 两保险随行：①AppActivate 返回 False=中止零盲发 ②SendKeys 后再探窗活=verified 三态
 *  （再聚焦成=高概率旁证 true·失败=null 如实态——真机验收锚①时对 §1681 原形调形）。 */
export const windowsDriver: SeatPlatformDriver = {
  platform: 'windows',
  activateAndSend(windowTitle: string, keys: string): Promise<SeatDriverResult> {
    const script = [
      '$ErrorActionPreference = "Stop"',
      '$ws = New-Object -ComObject WScript.Shell',
      `$target = '${windowTitle.replace(/'/g, "''")}'`,
      '$activated = $ws.AppActivate($target)',
      'if (-not $activated) { Write-Output "ACTIVATE_FALSE"; exit 4 }',
      'Write-Output "ACTIVATED"',
      'Start-Sleep -Milliseconds 300',
      `$ws.SendKeys('${keys.replace(/'/g, "''")}')`,
      'Write-Output "SENT"',
      'Start-Sleep -Milliseconds 300',
      '$again = $ws.AppActivate($target)',
      'if ($again) { Write-Output "VERIFIED" } else { Write-Output "UNVERIFIED" }',
    ].join('\n');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    return new Promise((resolve) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true });
      let out = '';
      const timer = setTimeout(() => { try { child.kill(); } catch { /* 已退照守 */ } }, 10_000);
      child.stdout?.on('data', (d: Buffer) => { out += d.toString('utf-8'); });
      child.on('error', (e) => {
        clearTimeout(timer);
        resolve({ activated: false, sent: false, verified: null, detail: `spawn error: ${String(e).slice(0, 120)}` });
      });
      child.on('close', () => {
        clearTimeout(timer);
        const activated = out.includes('ACTIVATED');
        const sent = out.includes('SENT');
        const verified: boolean | null = out.includes('VERIFIED') ? true : (sent ? null : null);
        resolve({ activated, sent, verified, detail: out.replace(/\r?\n/g, ' ').trim().slice(0, 120) });
      });
    });
  },
};

/** mac 驱动占位 stub（候选=AppleScript osascript 形·注释注候选不实现——显式失败可探照兜底三律）。 */
export const macDriver: SeatPlatformDriver = {
  platform: 'mac',
  activateAndSend(): Promise<SeatDriverResult> {
    return Promise.reject(new SeatPlatformNotImplementedError('mac', '候选=AppleScript osascript 形（激活+键注入）·未实现'));
  },
};

/** linux 驱动占位 stub（候选=xdotool/ydotool 形·注释注候选不实现——显式失败可探照兜底三律）。 */
export const linuxDriver: SeatPlatformDriver = {
  platform: 'linux',
  activateAndSend(): Promise<SeatDriverResult> {
    return Promise.reject(new SeatPlatformNotImplementedError('linux', '候选=xdotool/ydotool 形（windowactivate+key）·未实现'));
  },
};

/** 平台未实现显式错（exitCode 3 可测判据）。 */
export class SeatPlatformNotImplementedError extends Error {
  constructor(platform: SeatPlatform, hint: string) {
    super(`NOT-IMPLEMENTED: ${platform} seat driver 未实现——${hint}（显式失败可探·禁静默失败照兜底三律）`);
    this.name = 'SeatPlatformNotImplementedError';
  }
}

/** 平台驱动选择（process.platform 真面·deps.platform 测试覆盖缝）。 */
export function selectDriver(platform?: NodeJS.Platform): SeatPlatformDriver {
  const p = platform ?? process.platform;
  if (p === 'win32') return windowsDriver;
  if (p === 'darwin') return macDriver;
  if (p === 'linux') return linuxDriver;
  return linuxDriver;   // 其余平台照 linux stub 形显式错（fail-closed 同族）
}

// ── ACL 两级鉴权（CEO 全权+COS 代裁·D-39 对齐）──

export interface AclCheckResult {
  ok: boolean;
  reason?: string;
  identity?: SeatRole;
}

/** ACL 表解析（env THC_SEAT_ACL_TOKENS JSON {"ceo":…,"cos":…}）——未设/空表/解析败=null=拒启形。 */
export function parseAclTokens(raw: string | undefined): Record<string, string> | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const rec = parsed as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (typeof v === 'string' && v.length > 0) out[k] = v;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/** token 反查身份（值唯一命中=身份真源·零命中/多命中=null——W1-5 族形照守）。 */
function tokenIdentity(tokens: Record<string, string>, token: string): SeatRole | null {
  const matches = Object.keys(tokens).filter((k) => tokens[k] === token);
  if (matches.length !== 1) return null;
  const identity = matches[0]!;
  return identity === 'ceo' || identity === 'cos' ? identity : null;
}

/** ACL 判定（role 自报+token 反查交叉核对·不一致=mismatch 拒；minRole 判 CEO 恒通）。 */
export function checkSeatAcl(
  tokens: Record<string, string> | null,
  role: string,
  token: string,
  actionDef: SeatActionDef | null,
): AclCheckResult {
  if (!tokens) return { ok: false, reason: 'ACL 未配（THC_SEAT_ACL_TOKENS 未设/空表/解析败）——高危操控面 fail-closed 全拒（B1-1 清零先例同构）' };
  if (!token) return { ok: false, reason: 'token 缺（常规走 env THC_SEAT_TOKEN·--token 仅应急）' };
  const identity = tokenIdentity(tokens, token);
  if (!identity) return { ok: false, reason: 'token 零命中/多命中（身份真源=表值唯一匹配）' };
  const claimed = role;
  if (claimed && claimed !== identity) return { ok: false, reason: `caller_role_mismatch（自报 ${claimed}≠反查 ${identity}·冒充面断 W1-5 族形）` };
  if (!actionDef) return { ok: false, reason: 'action 未注册（动作白名单制·registry 外词零开门）' };
  if (identity === 'cos' && actionDef.minRole === 'ceo') return { ok: false, reason: `权限不足（${actionDef.action} minRole=ceo·COS 代裁面零覆盖）` };
  return { ok: true, identity };
}

// ── 审计卷（全留痕·token 值面禁入照 D-46）──

export interface SeatAuditEntry {
  ts: string;
  role: string;
  action: string;
  seat: string;
  /** 发送键面（令文全文·token 零入）。 */
  keysFace: string;
  platform: SeatPlatform;
  activated?: boolean;
  sent?: boolean;
  verified?: boolean | null;
  denied?: boolean;
  result: string;
}

/** 审计路径解析（env THC_SEAT_AUDIT_PATH 可覆·缺省 cwd data/ 面）。 */
export function resolveSeatAuditPath(cwd: string, envPath?: string): string {
  return envPath && envPath.trim() ? envPath : `${cwd.replace(/[\\/]+$/, '')}/data/seat-acl-audit.jsonl`;
}

/** 审计行 append（JSONL 单行·目录自建·落盘败零阻主链照守——但返回落卷成败供 result 面）。 */
export function appendSeatAudit(path: string, entry: SeatAuditEntry): boolean {
  try {
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${JSON.stringify(entry)}\n`, { flag: 'a', encoding: 'utf-8' });
    return true;
  } catch {
    return false;
  }
}

// ── 执行主入口 ──

export interface SeatExecuteDeps {
  /** ACL 表注入缝（测试面·缺省 env THC_SEAT_ACL_TOKENS）。 */
  aclTokens?: Record<string, string> | null;
  /** 驱动注入缝（测试 mock·缺省 process.platform 真面选择）。 */
  driver?: SeatPlatformDriver;
  /** 平台覆盖缝（测试·缺省真面）。 */
  platform?: NodeJS.Platform;
  /** 审计路径注入缝（测试·缺省 resolveSeatAuditPath）。 */
  auditPath?: string;
  /** seat→窗标题映射注入缝（测试·缺省 env THC_SEAT_WINDOWS 或 seat 名直作标题）。 */
  windowTitleOf?: (seat: string) => string;
  env?: Record<string, string | undefined>;
  cwd?: string;
}

export interface SeatExecuteResult {
  exitCode: number;
  output: string;
}

/** 执行动作（registry 分派→ACL 门→平台驱动→审计留痕——拒绝面同入审计照守）。
 *  exitCode：0=全链成·1=参数/ACL 拒·3=平台 NOT-IMPLEMENTED·4=AppActivate 败中止。 */
export async function executeSeatAction(
  action: string,
  seat: string,
  role: string,
  token: string,
  deps: SeatExecuteDeps = {},
): Promise<SeatExecuteResult> {
  const env = deps.env ?? process.env;
  const cwd = deps.cwd ?? process.cwd();
  const tokens = deps.aclTokens !== undefined ? deps.aclTokens : parseAclTokens(env.THC_SEAT_ACL_TOKENS);
  const actionDef = lookupSeatAction(action);
  const auditPath = deps.auditPath ?? resolveSeatAuditPath(cwd, env.THC_SEAT_AUDIT_PATH);
  const platform: SeatPlatform = deps.platform === 'win32' ? 'windows' : deps.platform === 'darwin' ? 'mac' : deps.platform === 'linux' ? 'linux' : (deps.platform ? 'linux' : (process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux'));
  const keys = actionDef ? actionDef.buildKeys(seat) : '';

  const deny = (reason: string, exitCode = 1): SeatExecuteResult => {
    appendSeatAudit(auditPath, { ts: new Date().toISOString(), role, action, seat, keysFace: keys, platform, denied: true, result: `denied: ${reason}` });
    return { exitCode, output: `thc seat: 拒——${reason}` };
  };

  const acl = checkSeatAcl(tokens, role, token, actionDef);
  if (!acl.ok) return deny(acl.reason ?? 'ACL 拒');
  const identity = acl.identity!;

  // seat→窗标题（env THC_SEAT_WINDOWS JSON {"seat":"窗标题"}·缺省=seat 名直作标题匹配形）
  let windowTitle = seat;
  try {
    const mapRaw = env.THC_SEAT_WINDOWS;
    if (mapRaw && mapRaw.trim()) {
      const map = JSON.parse(mapRaw) as Record<string, string>;
      if (map && typeof map === 'object' && typeof map[seat] === 'string' && map[seat]) windowTitle = map[seat]!;
    }
  } catch { /* 解析败=缺省形照守 */ }
  const titleOf = deps.windowTitleOf ?? (() => windowTitle);

  const driver = deps.driver ?? selectDriver(deps.platform);
  let driverResult: SeatDriverResult;
  try {
    driverResult = await driver.activateAndSend(titleOf(seat), keys);
  } catch (e) {
    const notImpl = e instanceof SeatPlatformNotImplementedError;
    const msg = e instanceof Error ? e.message : String(e);
    appendSeatAudit(auditPath, { ts: new Date().toISOString(), role: identity, action, seat, keysFace: keys, platform, denied: notImpl, result: `platform-error: ${msg.slice(0, 160)}` });
    if (notImpl) return { exitCode: 3, output: `thc seat: ${msg}` };
    return { exitCode: 1, output: `thc seat: 驱动错——${msg}` };
  }

  const exitCode = driverResult.activated && driverResult.sent ? 0 : 4;
  const resultFace = exitCode === 0
    ? `成（activated=${driverResult.activated}·sent=${driverResult.sent}·verified=${driverResult.verified ?? 'null(不可探)'}）`
    : `中止（AppActivate 返回 False·零盲发照守——窗 "${titleOf(seat)}" 激活失败）`;
  appendSeatAudit(auditPath, { ts: new Date().toISOString(), role: identity, action, seat, keysFace: keys, platform, activated: driverResult.activated, sent: driverResult.sent, verified: driverResult.verified, result: resultFace });
  return {
    exitCode,
    output: `thc seat ${action} ${seat}：${resultFace}\n审计卷=${auditPath}`,
  };
}
