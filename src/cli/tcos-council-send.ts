#!/usr/bin/env node
// ── tcos-council-send：本地凭据隔离发信 wrapper CLI（0.9.45·CTO 21:08 裁形·盲点③正解）──
// 背景：dsh 工具沙箱主动剥离 *TOKEN*/*SECRET* 环境变量（防密钥进 LLM，禁绕过）。
// 本 CLI 作为独立本地进程运行于 TCOS，按 --from 白名单从受保护凭据目录只读读取该席专属凭据，
// 代发 POST /v1/council/messages（恒带非空 body 守 0.9.39 必填契约），D-46 全出口零 token 值面。
// 单文件自含（零相对 import，仅用 Node 内建模块），SDE 可直接单文件装位 /usr/local/bin/tcos-council-send (0755)。

import { existsSync, readFileSync } from 'node:fs';
import { resolve as pathResolve, sep as pathSep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_CREDENTIAL_DIR = '/srv/fleet/tcos-env';
export const DEFAULT_TCOS_BASE_URL = 'http://127.0.0.1:8708';

/** 合法席位名正则（仅小写字母/数字/连字符，严堵 `../`、`/`、`\`、空白与特殊字符路径穿越）。 */
const SAFE_SEAT_RE = /^[a-z][a-z0-9-]{0,31}$/;
/** 合法消息类别（兼容英文 chat/流转/裁决 等中英文类别名，禁空白与控制字符）。 */
const SAFE_KIND_RE = /^[a-z0-9_\u4e00-\u9fff][a-z0-9_\-\u4e00-\u9fff]{0,31}$/i;

/** 缺省授权发信席白名单（支持 env TCOS_COUNCIL_SEND_ALLOWED_SEATS 逗号串覆写，防越权冒充）。 */
export const DEFAULT_ALLOWED_CALLER_SEATS: ReadonlyArray<string> = [
  'ceo', 'bod',
  'm-cos', 'm-cao', 'm-cfo', 'm-cho', 'm-cmo', 'm-coo', 'm-cpo', 'm-cto', 'm-cso',
  'm-fsd', 'm-rdt', 'm-dee', 'm-ste',
  'c-duty-cos', 'c-duty-coo', 'c-duty-cto',
  'm-duty-cos', 'm-duty-coo',
  'r-cos', 'r-duty-cos', 'r-duty-coo',
];

export interface TcosSendArgs {
  help?: boolean;
  from: string;
  to: string;
  subject: string;
  body: string;
  kind: string;
}

export type ParseSendResult =
  | { ok: true; args: TcosSendArgs }
  | { ok: false; error: string };

export interface CallerCredentials {
  seat: string;
  token: string;
  baseUrl: string;
  sourceFile: string;
}

export interface TcosSendDeps {
  env?: Record<string, string | undefined>;
  credentialDir?: string;
  fetchFn?: typeof fetch;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
}

export const TCOS_COUNCIL_SEND_USAGE = [
  'Usage:',
  '  tcos-council-send --to <seat> --subject <text> [--body <text>] [--from <seat>] [--kind <chat|...>]',
  '',
  'Options:',
  '  --to <seat>       目标席（room 或合法席位名，必填）',
  '  --subject <text>  消息标题（必填）',
  '  --body <text>     消息正文（可选，缺省回落 --subject 保 server 必填契约）',
  '  --from <seat>     发信席（缺省读 env TCOS_CALLER_SEAT；须在授权白名单内）',
  '  --kind <kind>     消息类别（缺省 chat）',
  '  -h, --help        显示本帮助',
  '',
  'Env:',
  '  TCOS_CALLER_SEAT                缺省发信席（--from 未传时消费）',
  '  TCOS_CREDENTIAL_DIR             受保护凭据目录（缺省 /srv/fleet/tcos-env）',
  '  TCOS_COUNCIL_SEND_ALLOWED_SEATS 授权发信席逗号白名单覆写（可选）',
].join('\n');

/** 解析授权发信白名单（兜底三律：env 非空有效覆盖，否则落缺省全集）。 */
export function resolveAllowedCallers(env: Record<string, string | undefined> = process.env): ReadonlySet<string> {
  const raw = (env.TCOS_COUNCIL_SEND_ALLOWED_SEATS ?? '').trim();
  if (raw) {
    const list = raw.split(',').map((s) => s.trim()).filter((s) => SAFE_SEAT_RE.test(s));
    if (list.length > 0) return new Set(list);
  }
  return new Set(DEFAULT_ALLOWED_CALLER_SEATS);
}

export function isSafeSeatName(seat: string): boolean {
  return SAFE_SEAT_RE.test(seat);
}

/** 解析 CLI 参数（支持 `--flag value` 与 `--flag=value` 双形；body 缺省回落 subject 守 0.9.39 必填契约）。 */
export function parseTcosSendArgs(
  argv: string[],
  env: Record<string, string | undefined> = process.env,
): ParseSendResult {
  if (argv.length === 0) return { ok: false, error: 'missing required arguments (--to, --subject)' };
  let to = '';
  let subject = '';
  let body: string | undefined;
  let from = '';
  let kind = 'chat';

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i]!;
    if (raw === '-h' || raw === '--help') {
      return { ok: true, args: { help: true, from: '', to: '', subject: '', body: '', kind: 'chat' } };
    }
    let flag = raw;
    let inlineVal: string | undefined;
    if (raw.startsWith('--') && raw.includes('=')) {
      const eq = raw.indexOf('=');
      flag = raw.slice(0, eq);
      inlineVal = raw.slice(eq + 1);
    }
    const takeVal = (): string | undefined => {
      if (inlineVal !== undefined) return inlineVal;
      const next = argv[++i];
      return next !== undefined ? next : undefined;
    };

    if (flag === '--to') {
      const v = takeVal();
      if (v === undefined || !v.trim()) return { ok: false, error: '--to requires a non-empty seat name' };
      to = v.trim();
    } else if (flag === '--subject') {
      const v = takeVal();
      if (v === undefined || !v.trim()) return { ok: false, error: '--subject requires a non-empty value' };
      subject = v.trim();
    } else if (flag === '--body') {
      const v = takeVal();
      if (v === undefined) return { ok: false, error: '--body requires a value' };
      body = v;
    } else if (flag === '--from') {
      const v = takeVal();
      if (v === undefined || !v.trim()) return { ok: false, error: '--from requires a non-empty seat name' };
      from = v.trim();
    } else if (flag === '--kind') {
      const v = takeVal();
      if (v === undefined || !v.trim()) return { ok: false, error: '--kind requires a value' };
      kind = v.trim();
    } else {
      return { ok: false, error: `unknown argument: ${raw}` };
    }
  }

  const effectiveFrom = from || (env.TCOS_CALLER_SEAT ?? '').trim() || (env.TCOS_COUNCIL_ACP_FEED_SEAT ?? '').trim();
  if (!effectiveFrom) return { ok: false, error: '--from (or env TCOS_CALLER_SEAT / TCOS_COUNCIL_ACP_FEED_SEAT) is required' };
  if (!to) return { ok: false, error: '--to is required' };
  if (!subject) return { ok: false, error: '--subject is required' };

  // 严格字符集校验（防路径穿越 ../、控制字符、非法 kind）
  if (!isSafeSeatName(effectiveFrom)) {
    return { ok: false, error: `invalid --from seat name (illegal characters or path traversal rejected)` };
  }
  if (to !== 'room' && !isSafeSeatName(to)) {
    return { ok: false, error: `invalid --to seat name (expected "room" or valid seat identifier)` };
  }
  if (!SAFE_KIND_RE.test(kind)) {
    return { ok: false, error: `invalid --kind value` };
  }

  // 严守 server checkStr(b.body,'body',8000) 必填契约：缺省或纯空白 body 恒回落 subject
  const effectiveBody = body !== undefined && body.trim() ? body : subject;

  return {
    ok: true,
    args: {
      from: effectiveFrom,
      to,
      subject,
      body: effectiveBody,
      kind,
    },
  };
}

/** 纯字符串解析 .env 文件（零 shell eval / 零命令注入，支持 export、单/双引号、注释行）。 */
export function parseEnvFileContent(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const noExport = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = noExport.indexOf('=');
    if (eq <= 0) continue;
    const key = noExport.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let val = noExport.slice(eq + 1).trim();
    if (val.length >= 2) {
      const first = val[0];
      const last = val[val.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        val = val.slice(1, -1);
      }
    }
    out[key] = val;
  }
  return out;
}

/** 路径边界断言（纵深防御：确保目标文件严格位于 credentialDir 之内，零路径穿越）。 */
function safeResolveWithin(dir: string, filename: string): string {
  const base = pathResolve(dir);
  const target = pathResolve(base, filename);
  if (!target.startsWith(base + pathSep)) {
    throw new Error('credential_path_traversal_rejected');
  }
  return target;
}

function extractTokenForSeat(vars: Record<string, string>, seat: string, allowGenericToken: boolean): string {
  // ① 若存在 TCOS_CALLER_TOKENS JSON 且包含该席专属键，优先精确匹配（防串席冒充）
  const callersRaw = vars.TCOS_CALLER_TOKENS;
  if (callersRaw) {
    try {
      const parsed = JSON.parse(callersRaw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const exact = parsed[seat];
        if (typeof exact === 'string' && exact.trim()) return exact.trim();
      }
    } catch { /* 忽略坏 JSON，继续按模式判 */ }
  }
  if (!allowGenericToken) return '';
  const tok = (vars.THC_TCOS_TOKEN ?? vars.THC_TOS_TOKEN ?? '').trim();
  return tok;
}

function extractBaseUrl(vars: Record<string, string>): string {
  const raw = (vars.THC_TOS_BASE_URL ?? vars.THC_TCOS_BASE_URL ?? DEFAULT_TCOS_BASE_URL).trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s]+$/i.test(raw) ? raw : DEFAULT_TCOS_BASE_URL;
}

/**
 * 按白名单从受保护凭据目录只读加载指定席位的凭据（D-46 隔离核心）：
 *   1. 严检席位名合法字符 + 授权发信白名单（防路径穿越与越权冒充）
 *   2. 优先读取 `${credentialDir}/council-acp-${seat}.env`（CTO 裁形正形）；
 *      对 `c-duty-*` 兼容同目录短名 `${credentialDir}/council-acp-${short}.env`；
 *      再兜底同目录 `${credentialDir}/tcos.env` 内 `TCOS_CALLER_TOKENS[seat]`（严格仅取该席专属键，绝不串席）。
 *   3. 找不到或缺少专属 token → fail-closed 抛错（错误消息零敏感值）。
 */
export function resolveCallerCredentials(
  seat: string,
  opts: { credentialDir?: string; env?: Record<string, string | undefined> } = {},
): CallerCredentials {
  const env = opts.env ?? process.env;
  if (!isSafeSeatName(seat)) {
    throw new Error('invalid_caller_seat: illegal characters or path traversal rejected');
  }
  const allowed = resolveAllowedCallers(env);
  if (!allowed.has(seat)) {
    throw new Error(`caller_not_allowed: seat "${seat}" is not in authorized caller allowlist`);
  }

  const credDir = (opts.credentialDir ?? env.TCOS_CREDENTIAL_DIR ?? DEFAULT_CREDENTIAL_DIR).trim() || DEFAULT_CREDENTIAL_DIR;

  // 候选文件序（严格限定于 credDir 内）
  const candidates: Array<{ filename: string; allowGenericToken: boolean }> = [
    { filename: `council-acp-${seat}.env`, allowGenericToken: true },
  ];
  if (seat.startsWith('c-duty-')) {
    const shortSeat = seat.slice('c-duty-'.length);
    if (isSafeSeatName(shortSeat)) {
      candidates.push({ filename: `council-acp-${shortSeat}.env`, allowGenericToken: true });
    }
  }
  candidates.push({ filename: 'tcos.env', allowGenericToken: false });

  for (const cand of candidates) {
    const filePath = safeResolveWithin(credDir, cand.filename);
    if (!existsSync(filePath)) continue;
    let content: string;
    try {
      content = readFileSync(filePath, 'utf-8');
    } catch {
      throw new Error(`credential_read_failed: cannot read credential file for seat "${seat}"`);
    }
    const vars = parseEnvFileContent(content);
    const token = extractTokenForSeat(vars, seat, cand.allowGenericToken);
    if (token) {
      return {
        seat,
        token,
        baseUrl: extractBaseUrl(vars),
        sourceFile: cand.filename,
      };
    }
  }

  throw new Error(`credential_not_found: no dedicated token configured for seat "${seat}" in credential directory`);
}

/** D-46 出口脱敏硬门：确保任何 stdout/stderr/错误文本 100% 零 token 值面泄漏。 */
export function redactTokenInText(text: string, token?: string): string {
  let out = text;
  if (token && token.length >= 4) {
    out = out.split(token).join('[REDACTED]');
  }
  out = out.replace(/\b(Bearer|Basic)\s+(?!\[REDACTED\])[A-Za-z0-9._~+/=-]{4,}/gi, '$1 [REDACTED]');
  out = out.replace(
    /((?:x-tos-caller-token|x-internal-token|THC_TCOS_TOKEN|THC_TOS_TOKEN|token)\s*[:=]\s*["']?)(?!\[REDACTED\])[^\s,"';}]+/gi,
    '$1[REDACTED]',
  );
  return out;
}

export interface TcosSendRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  msgId?: string;
}

function formatHhmm(iso?: unknown): string {
  if (typeof iso === 'string' && iso) {
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) {
      const d = new Date(ms);
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }
  return '';
}

/** 主执行逻辑（纯依赖注入缝·白盒零网络全覆盖）。 */
export async function runTcosCouncilSend(
  argv: string[],
  deps: TcosSendDeps = {},
): Promise<TcosSendRunResult> {
  const env = deps.env ?? process.env;
  const parsed = parseTcosSendArgs(argv, env);
  if (!parsed.ok) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: `tcos-council-send: ${parsed.error}\n\n${TCOS_COUNCIL_SEND_USAGE}`,
    };
  }
  if (parsed.args.help) {
    return { exitCode: 0, stdout: TCOS_COUNCIL_SEND_USAGE, stderr: '' };
  }

  const { from, to, subject, body, kind } = parsed.args;
  let creds: CallerCredentials;
  try {
    creds = resolveCallerCredentials(from, { credentialDir: deps.credentialDir, env });
  } catch (e) {
    const rawMsg = e instanceof Error ? e.message : String(e);
    return {
      exitCode: 1,
      stdout: '',
      stderr: `tcos-council-send: ${redactTokenInText(rawMsg)}`,
    };
  }

  const doFetch = deps.fetchFn ?? fetch;
  const url = `${creds.baseUrl}/v1/council/messages`;
  const payload = {
    from_seat: from,
    to_seat: to,
    kind,
    subject,
    body,
  };

  let resp: Response;
  try {
    resp = await doFetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-tos-caller': creds.seat,
        'x-tos-caller-token': creds.token,
      },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    return {
      exitCode: 1,
      stdout: '',
      stderr: `tcos-council-send: request failed — ${redactTokenInText(errMsg, creds.token)}`,
    };
  }

  let doc: Record<string, unknown> | null = null;
  let rawText = '';
  try {
    rawText = await resp.text();
    if (rawText.trim()) doc = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    doc = null;
  }

  if (!resp.ok || doc?.ok === false) {
    const errCode = typeof doc?.error === 'string' ? doc.error : `http_${resp.status}`;
    const detail = typeof doc?.message === 'string' ? doc.message : '';
    const summary = detail ? `${errCode} — ${detail}` : errCode;
    return {
      exitCode: 2,
      stdout: '',
      stderr: `tcos-council-send: HTTP ${resp.status} ${redactTokenInText(summary, creds.token)}`,
    };
  }

  const msgObj = (doc?.message && typeof doc.message === 'object' ? doc.message : {}) as Record<string, unknown>;
  const msgId = String(msgObj.msg_id ?? msgObj.id ?? '?');
  const hm = formatHhmm(msgObj.created_at);
  const receipt = hm ? `✓ 已发送→${to}·#${msgId}·${hm}` : `✓ 已发送→${to}·#${msgId}`;
  return {
    exitCode: 0,
    stdout: redactTokenInText(receipt, creds.token),
    stderr: '',
    msgId,
  };
}

// 双态 main-guard（支持单文件拷贝 /usr/local/bin/tcos-council-send、symlink、node dist/... 直跑；被单测 import 时零副作用）
const IS_MAIN = (() => {
  try {
    const entry = process.argv[1];
    if (!entry) return false;
    if (pathToFileURL(entry).href === import.meta.url) return true;
    const base = entry.replace(/\\/g, '/').split('/').pop() ?? '';
    return base === 'tcos-council-send' || base === 'tcos-council-send.js';
  } catch {
    return false;
  }
})();

if (IS_MAIN) {
  void runTcosCouncilSend(process.argv.slice(2)).then(({ exitCode, stdout, stderr }) => {
    if (stdout) process.stdout.write(`${stdout}\n`);
    if (stderr) process.stderr.write(`${stderr}\n`);
    process.exit(exitCode);
  });
}
