// thc 域化 --daemon 子命令白盒（§1413 施工形①·MVP 三读·2026-12-28）
// 覆盖: args 解析（三读/未知旗/零动作 fail-closed）/tsv 单源读（daemon-url+token-env 列·
// 首活候选轮法）/HTTP mock 三读（healthz/status/list·token 头面+全候选不可达 exit3+
// 404 域形差如实读数）/空面候部署读数。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseThcArgs } from '../src/cli/thc-args.js';
import { parseDaemonArgs, readMachineRows, runDaemonAction } from '../src/cli/thc-daemon.js';

const TSV_FIXTURE = [
  '# 格式：domain<TAB>order<TAB>ssh-target<TAB>expected-hostname-regex<TAB>jump<TAB>whost<TAB>daemon-url<TAB>token-env',
  'tcos\tfleet@39.108.232.105\t^tcos$\t\t\t\thttp://127.0.0.1:18708\t',
  'trimmc\tfleet@47.245.122.61\t^x$\t\t\t\thttp://127.0.0.1:18712\tTRIMMC_INTERNAL_TOKEN',
  'trirlc\tjedih@127.0.0.1\t^T$\t\t\t\thttp://127.0.0.1:18711\tTRILC_INTERNAL_TOKEN',
  'trirlc\tfleet@jedih\t^TBD$\t\t\t\t\t',
  'trimlc\tjedih@127.0.0.1\t^T$\t\t\t\t\tTRIMLC_INTERNAL_TOKEN',   // daemon-url 空=候部署
].join('\n');

function mkTsv(): { dir: string; tsv: string } {
  const dir = mkdtempSync(join(tmpdir(), 'thc-daemon-'));
  const tsv = join(dir, 'domain-machines.tsv');
  writeFileSync(tsv, TSV_FIXTURE, 'utf-8');
  return { dir, tsv };
}

test('DM-A1 args 解析：三读全通+未知旗拒+零动作拒（fail-closed）', () => {
  for (const flag of ['--healthz', '--status', '--list']) {
    const r = parseDaemonArgs([flag]);
    assert.equal(r.ok, true, flag);
    if (r.ok) assert.equal(r.command.read, flag.slice(2));
  }
  const bad1 = parseDaemonArgs(['--bogus']);
  assert.equal(bad1.ok, false);
  if (!bad1.ok) assert.match(bad1.reason, /unknown daemon flag/);
  const bad2 = parseDaemonArgs([]);
  assert.equal(bad2.ok, false);
  if (!bad2.ok) assert.match(bad2.reason, /no daemon read action/);
  // parseThcArgs 域模式接线：thc trirlc --daemon --healthz → daemon 模式
  const r = parseThcArgs(['trirlc', '--daemon', '--healthz']);
  assert.equal(r.ok, true);
  if (r.ok && r.parsed.mode === 'daemon') {
    assert.equal(r.parsed.domain, 'trirlc');
    assert.equal(r.parsed.read, 'healthz');
  } else {
    assert.fail('应解析为 daemon 模式');
  }
});

test('DM-A2 tsv 单源读：daemon-url+token-env 列解析+空 url 行过滤面', () => {
  const { tsv } = mkTsv();
  const rows = readMachineRows(tsv);
  const trirlc = rows.filter((r) => r.domain === 'trirlc');
  assert.equal(trirlc.length, 2);
  assert.equal(trirlc[0].daemonUrl, 'http://127.0.0.1:18711');
  assert.equal(trirlc[0].tokenEnv, 'TRILC_INTERNAL_TOKEN');
  const trimlc = rows.find((r) => r.domain === 'trimlc');
  assert.equal(trimlc?.daemonUrl, '', 'daemon-url 空面=候部署行如实读');
});

test('DM-H1 healthz mock：首活候选+token 头面（token-env 键名引用·值面零 log）+exit0', async () => {
  const { tsv } = mkTsv();
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetchFn = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string> });
    return { ok: true, status: 200, text: async () => '{"ok":true,"service":"trirlc"}' } as Response;
  }) as typeof fetch;
  const env = { TRILC_INTERNAL_TOKEN: 'test-token-value-never-log' };
  const r = await runDaemonAction('trirlc', 'healthz', { fetchFn, machinesTsv: tsv, env });
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /healthz http=200/);
  assert.match(r.output, /"ok":true/);
  // token 值面进头零进 output（D-46）
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.headers['x-internal-token'], 'test-token-value-never-log');
  assert.equal(r.output.includes('test-token-value-never-log'), false, 'token 值面零回显');
});

test('DM-H2 首活轮法：首候选失败退下一候选（trirlc 两行·fleet@jedih 无 url 跳+trirlc 行候补）+全败 exit3', async () => {
  const { tsv } = mkTsv();
  // trirlc 候选=18711 一行（fleet@jedih 无 url 跳）——mock 首拍 18711 拒→候选尽 exit3
  const fetchFn = (async () => { throw new Error('ECONNREFUSED'); }) as typeof fetch;
  const r = await runDaemonAction('trirlc', 'healthz', { fetchFn, machinesTsv: tsv, env: { TRILC_INTERNAL_TOKEN: 't' } });
  assert.equal(r.exitCode, 3);
  assert.match(r.output, /全候选不可达/);
  assert.match(r.output, /ECONNREFUSED/);
});

test('DM-H3 list 域形差 404 如实读数+空面候部署读数', async () => {
  const { tsv } = mkTsv();
  const fetchFn = (async () => ({ ok: false, status: 404, text: async () => 'not found' } as Response)) as typeof fetch;
  const r = await runDaemonAction('trirlc', 'list', { fetchFn, machinesTsv: tsv, env: {} });
  assert.equal(r.exitCode, 2);
  assert.match(r.output, /roster 404/);
  assert.match(r.output, /域形差如实读数/);
  // 空面行（trimlc daemon-url 空）→候部署读数
  const r2 = await runDaemonAction('trimlc', 'healthz', { fetchFn, machinesTsv: tsv, env: {} });
  assert.equal(r2.exitCode, 2);
  assert.match(r2.output, /候部署/);
});
