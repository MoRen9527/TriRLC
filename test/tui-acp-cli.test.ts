// tui-acp-cli.test.ts — TriRLC cli.ts --acp/--bod parseArgs 契约（自 tui-acp.test.ts t9 段拆归·
// TUI 共有化段一：acp 域测试随 r-ink-tui 迁 TriCode，cli 域测试留 TriRLC）
// W1-3（B10 C4·M-10 负路径三项·B10-2 v1.1 裁 2026-12-13）：--acp+--resume 并给=
// startup 报错 exit 1——原「并存应同时解析」案语义随 M-10 裁退役（勘正注·令源链
// cto-b10-2-arch-verdict-v11 §二 M-10 行）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const cliPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

function runCli(args: string[]): { status: number; output: string } {
  // 测试隔离债顺手修（2026-12-14 四点修窗·registry 隔离债族+1 实锚）：母链 env 若带
  // TRLC_BOD_RELAY_URL/TOKEN（宿主 daemon 侧合法配置），C4 兜底三律负路径测试的门会被
  // env 供值侧通→startChatTui 无 TTY 挂死→timeout 假败。本文件测 CLI 门语义，洗键面=
  // 与被测行为一致（门判据只认显式旗标+子进程 env 缺省形）。
  const { TRLC_BOD_RELAY_URL: _scrubUrl, TRLC_BOD_RELAY_TOKEN: _scrubToken, ...env } = process.env;
  const r = spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf-8', timeout: 15000, env });
  return { status: r.status ?? -1, output: (r.stderr ?? '') + '\n' + (r.stdout ?? '') };
}

// ── t9: CLI --acp 解析 (段 2 观察项收口: parseArgs 面契约) ──
test('cli parseArgs: --acp flag parsing and default', async () => {
  const { parseArgs } = await import('../src/cli.js');
  assert.equal(parseArgs(['chat', '--acp']).acp, true, '--acp 应解析为 true');
  assert.equal(parseArgs(['chat']).acp, false, '缺省无 --acp 应为 false (daemon 面不动)');
});

// ── W1-3（B10 C4·M-10）: 负路径三断言+兜底三律——子进程形（parseArgs 并给=process.exit(1)）──
test('M-10 负路径①: --acp + --resume 并给=startup 报错 exit 1', () => {
  const r = runCli(['chat', '--acp', '--resume', 'sess-x']);
  assert.equal(r.status, 1, `exit=1（实得 ${r.status}）`);
  assert.match(r.output, /--acp 禁 --resume/, '报错语载 M-10 属主形语义');
});

test('C4 负路径②: --bod + --resume 并给=禁种子 resume exit 1', () => {
  const r = runCli(['chat', '--bod', '--resume', 'sess-x']);
  assert.equal(r.status, 1, `exit=1（实得 ${r.status}）`);
  assert.match(r.output, /禁种子 resume/, '报错语载 J9 裁②属主语义');
});

test('C4 负路径③: --bod + --fork-session=禁 fork exit 1', () => {
  const r = runCli(['chat', '--bod', '--fork-session']);
  assert.equal(r.status, 1, `exit=1（实得 ${r.status}）`);
  assert.match(r.output, /禁 --fork-session/, '报错语载 UX4 硬门语义');
});

test('C4 兜底三律: --bod 零 url=拒启 exit 1（fail-closed·零硬编码兜底）', () => {
  const r = runCli(['chat', '--bod']);
  assert.equal(r.status, 1, `exit=1（实得 ${r.status}）`);
  assert.match(r.output, /中继 url 缺省/, '报错语载 env 键指引（--bod-url/TRLC_BOD_RELAY_URL）');
});
