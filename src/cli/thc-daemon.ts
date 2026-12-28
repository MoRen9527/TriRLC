// ── thc 域化 --daemon 子命令（§1413 施工形①·MVP 三读先行·2026-12-28）──
// 五域部署矩阵管理面：thc <domain> --daemon --healthz|--status|--list（只读 MVP·
// start/stop 写面候窗）——domain-machines.tsv 单源消费（daemon-url+token-env 扩列·
// TriMetaverse/scripts/ssh-domain-mesh/·token-env=env 键名引用面值面零进表 D-46 照守）。
// 五域组合语义=域配置层（CLI 承载形零改·照 CTO 施工形①「不改 CLI 承载形」）。
// healthz=五域通用面（各 daemon /healthz 现役形）；--status=healthz 全读数投影；
// --list=席位面（TriRLC 形 /internal/v1/roster 现役·他域 404=如实读数候扩）。
// token 面：token-env 列读 env 键名→值进 x-internal-token 头（TriRLC 族形实锚·
// TOS healthz 公开形免 token 照 server 现役）。

import { readFileSync, existsSync } from 'node:fs';

export interface DaemonCommand {
  mode: 'daemon';
  domain: string;
  read: 'healthz' | 'status' | 'list';
}

export type DaemonParseResult = {
  ok: true;
  command: DaemonCommand;
} | {
  ok: false;
  reason: string;
}

export const DAEMON_USAGE = [
  'Usage (daemon·五域部署矩阵管理面·MVP 三读只读形):',
  '  thc <domain> --daemon --healthz    活性探（GET /healthz·五域通用）',
  '  thc <domain> --daemon --status     状态读数（healthz 全读数投影）',
  '  thc <domain> --daemon --list       席位面（TriRLC 形 roster·他域 404=如实读数候扩）',
  '  domain ∈ tcos|trimmc|trimlc|trirlc|trirmc（domain-machines.tsv daemon-url 列消费）',
  '  start/stop 写面候窗（MVP 只读先行照施工形①）',
  'Env: daemon token 照 domain-machines.tsv token-env 列（env 键名引用·值面零进表）',
].join('\n');

/** --daemon 旗后 argv 解析（MVP 三读·fail-closed）。 */
export function parseDaemonArgs(rest: string[]): DaemonParseResult {
  let read: DaemonCommand['read'] | undefined;
  for (const arg of rest) {
    if (arg === '--healthz') read = 'healthz';
    else if (arg === '--status') read = 'status';
    else if (arg === '--list') read = 'list';
    else return { ok: false, reason: `unknown daemon flag: ${arg}（MVP 三读=--healthz|--status|--list·start/stop 候窗）` };
  }
  if (!read) return { ok: false, reason: 'no daemon read action (--healthz | --status | --list)' };
  return { ok: true, command: { mode: 'daemon', domain: '', read } };
}

export interface DaemonCliDeps {
  fetchFn?: typeof fetch;
  machinesTsv?: string;          // domain-machines.tsv 路径（缺省 TriMetaverse/scripts/ssh-domain-mesh/ 形·env THC_DOMAIN_MACHINES）
  env?: NodeJS.ProcessEnv;
}

export interface DaemonCliResult {
  exitCode: number;
  output: string;
}

interface MachineRow {
  domain: string;
  sshTarget: string;
  daemonUrl: string;
  tokenEnv: string;
}

/** tsv 单源读（daemon-url+token-env 列·首活候选形照表序——daemon-url 空=候部署如实注）。 */
export function readMachineRows(tsvPath: string): MachineRow[] {
  if (!existsSync(tsvPath)) return [];
  const rows: MachineRow[] = [];
  for (const line of readFileSync(tsvPath, 'utf-8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const cols = line.split('\t');
    rows.push({
      domain: cols[0] ?? '',
      sshTarget: cols[1] ?? '',
      daemonUrl: (cols[6] ?? '').trim(),
      tokenEnv: (cols[7] ?? '').trim(),
    });
  }
  return rows;
}

/** MVP 三读执行（域配置层读 tsv→daemon-url 首活候选→HTTP 读·token-env 键名引用面）。 */
export async function runDaemonAction(domain: string, read: DaemonCommand['read'], deps: DaemonCliDeps = {}): Promise<DaemonCliResult> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetchFn ?? fetch;
  const tsvPath = deps.machinesTsv ?? env.THC_DOMAIN_MACHINES ?? 'D:/Code/ai/TriMetaverse/scripts/ssh-domain-mesh/domain-machines.tsv';
  const rows = readMachineRows(tsvPath).filter((r) => r.domain === domain);
  if (!rows.length) {
    return { exitCode: 2, output: `thc daemon: domain ${domain} 无机器行（domain-machines.tsv 零命中——新机上架加行照表注释面）` };
  }
  const candidates = rows.filter((r) => r.daemonUrl);
  if (!candidates.length) {
    return { exitCode: 2, output: `thc daemon: domain ${domain} 各候选行 daemon-url 空面（候部署·§1413 五域矩阵空面如实读数）` };
  }
  // 表序=探活序：首活接·失败退下一候选（照表注释面轮法）
  let lastErr = '';
  for (const row of candidates) {
    const path = read === 'list' ? '/internal/v1/roster' : '/healthz';
    const headers: Record<string, string> = {};
    if (row.tokenEnv) {
      const token = env[row.tokenEnv] ?? '';
      if (token) headers['x-internal-token'] = token;   // 值面只进请求头（零回显零进 log D-46）
    }
    try {
      const resp = await doFetch(`${row.daemonUrl}${path}`, { method: 'GET', headers });
      const text = await resp.text();
      if (read === 'healthz') {
        // 活性探：ok 面+status 短读数（全 body 照 output——healthz JSON 形）
        return { exitCode: resp.ok ? 0 : 2, output: `[${domain}·${row.daemonUrl}] healthz http=${resp.status}\n${text.slice(0, 800)}` };
      }
      if (read === 'status') {
        return { exitCode: resp.ok ? 0 : 2, output: `[${domain}·${row.daemonUrl}] status http=${resp.status}\n${text.slice(0, 1200)}` };
      }
      // list（TriRLC 形 roster·他域 404=如实读数候扩）
      if (resp.status === 404) {
        return { exitCode: 2, output: `[${domain}·${row.daemonUrl}] roster 404（该域 daemon 零 roster 面——域形差如实读数·候扩照施工形①）` };
      }
      return { exitCode: resp.ok ? 0 : 2, output: `[${domain}·${row.daemonUrl}] roster http=${resp.status}\n${text.slice(0, 1200)}` };
    } catch (e) {
      lastErr = `${e instanceof Error ? e.name : 'Error'}: ${String(e instanceof Error ? e.message : e).slice(0, 100)}`;
      // 首活接失败退下一候选（照表序轮法）
    }
  }
  return { exitCode: 3, output: `thc daemon: domain ${domain} 全候选不可达（${candidates.length} 行轮毕）——末错 ${lastErr}·活性候查（daemon 面零静默假成功照守）` };
}
