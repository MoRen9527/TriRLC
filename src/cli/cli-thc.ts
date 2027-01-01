#!/usr/bin/env node
// ── thc bin 入口（DEM-055 批 1 P2.1·v3 §2.1/§2.7 定形）──
// package bin: "thc" → dist/cli/cli-thc.js（Windows npm 安装自动生成 thc.cmd shim）。
// Linux npm 安装=裸 symlink→bin 目标必须自带 node shebang（与 dist/cli.js 同形；
// 2026-12-28 TOS 部署实锚：无 shebang 则 Linux shim 被 bash 当 shell 跑=JS 语法错）。
// 复用 parseThcArgs 语法层（help 即真源）；执行体接线：
//   --version/--help → 直出；
//   域模式/命名会话 → P2.3 域配置+P2.4 执行链（本件先落入口骨架·未接线段显式
//   "not-wired-yet" 退出码 2=可测判据·防静默假成功）。

import { parseThcArgs, THC_USAGE } from './thc-args.js';
import { createRequire } from 'node:module';

function readVersion(): string {
  try {
    // dist 形：cli-thc.js 与 package.json 相对位=dist/ → 上一级
    const pkg = new URL('../../package.json', import.meta.url);
    return createRequire(pkg.href)('./package.json').version as string;
  } catch {
    return '0.0.0-dev';
  }
}

export async function runThcCli(argv: string[]): Promise<{ exitCode: number; output: string }> {
  const version = readVersion();
  const r = parseThcArgs(argv, version);
  if (!r.ok) {
    return { exitCode: r.exitCode ?? 1, output: `thc: ${r.reason}\n\n${r.usage}` };
  }
  if (r.parsed.mode === 'version') return { exitCode: 0, output: `thc ${r.parsed.version}` };
  if (r.parsed.mode === 'help') return { exitCode: 0, output: THC_USAGE };
  // §1162 勘正形：thc install 子命令分派（THC 标准安装器·实现体 cli-install.ts 模块）
  if (r.parsed.mode === 'install') {
    const { runInstallCli } = await import('./cli-install.js');
    const installArgs: string[] = [];
    if (r.parsed.tosHost) installArgs.push('--tos-host', r.parsed.tosHost);
    if (r.parsed.only) installArgs.push('--only', r.parsed.only);
    if (r.parsed.list) installArgs.push('--list');
    const code = await runInstallCli(installArgs);
    return { exitCode: code, output: '' };
  }
  // T1·§1314②：会议室命令族分派（thc tcos --meeting …·实现体 thc-meeting.ts 模块·挂 TCOS council API）
  // §1405：入会旗在=动作前 journal 尾段前置（入会即恢复内建）·§1416 别名全摘（唯 supreme·无效词教学拒在 parse 层）
  // §1408/§1412：join-only+交互 TTY=入 meeting 视图层交互面（journal 先吐+轮询+输入发信）；管道/测试面照役零扰动
  if (r.parsed.mode === 'meeting') {
    const { runMeetingAction } = await import('./thc-meeting.js');
    const cmd = r.parsed;
    if (cmd.action.action === 'join' && process.stdout.isTTY) {
      const { startMeetingTui } = await import('./thc-meeting-tui.js');
      return startMeetingTui({});
    }
    return runMeetingAction(cmd.action, {}, { journalPrelude: cmd.joinFlag === true });
  }
  // §1581 board 读写入口分派（CLI 面②·实现体 thc-board.ts 模块——DEM-061 第三屏读写底座·TUI 投影候 CPO keys 定形）
  if (r.parsed.mode === 'board') {
    const { runBoardAction } = await import('./thc-board.js');
    return runBoardAction(r.parsed.action, {});
  }
  // 工③：thc seat 高危操控分派（registry 动作白名单·两级 ACL·审计全留痕——实现体 thc-seat.ts 模块）
  if (r.parsed.mode === 'seat') {
    const { executeSeatAction, SEAT_ACTION_REGISTRY } = await import('./thc-seat.js');
    const cmd = r.parsed;
    if (cmd.list) {
      const rows = SEAT_ACTION_REGISTRY.map((d) => `  ${d.action.padEnd(8)} minRole=${d.minRole.padEnd(3)}  ${d.label}`);
      return { exitCode: 0, output: `已注册动作集（${rows.length} 件·新动作 registerSeatAction 注册即扩）：\n${rows.join('\n')}` };
    }
    const env = process.env;
    const role = cmd.role || env.THC_SEAT_ROLE || '';
    const token = cmd.token ?? env.THC_SEAT_TOKEN ?? '';
    if (!cmd.action || !cmd.seat) return { exitCode: 1, output: `thc seat: action/seat 缺\n\n${(await import('./thc-seat.js')).SEAT_USAGE}` };
    return executeSeatAction(cmd.action, cmd.seat, role, token, {});
  }
  // ①域化 --daemon 子命令分派（§1413 施工形①·MVP 三读·实现体 thc-daemon.ts 模块·domain-machines.tsv 单源消费）
  if (r.parsed.mode === 'daemon') {
    const { runDaemonAction } = await import('./thc-daemon.js');
    return runDaemonAction(r.parsed.domain, r.parsed.read);
  }
  // P2.3/P2.4 执行体接线前：显式 not-wired（退出码 2=可测判据·防静默假成功）
  if (r.parsed.mode === 'domain') {
    return { exitCode: 2, output: `thc: domain mode (${r.parsed.domain}) not wired yet — P2.3/P2.4 pending (daemon=${r.parsed.daemon}, orchestrationDefault=${r.parsed.orchestrationDefault})` };
  }
  return {
    exitCode: 2,
    output: `thc: named-session mode (${r.parsed.seat}) not wired yet — P2.3/P2.4 pending (headless=${r.parsed.headless}, daemon=${r.parsed.daemon}, engine=${r.parsed.engine}${r.parsed.profile ? `, profile=${r.parsed.profile}` : ''})`,
  };
}

// 直跑入口（dist/cli-thc.js 被作 thc 命令执行时）
// Linux npm 安装=裸 symlink（argv[1]=…/bin/thc）→守卫须兼认安装 bin 名；
// Windows npm shim 经 node 实路径调用（argv[1]=…cli-thc.js）→endsWith 形仍覆盖。
const __thcBin = process.argv[1] ? process.argv[1].replace(/\\/g, '/').split('/').pop() : '';
if (__thcBin === 'cli-thc.js' || __thcBin === 'cli-thc.ts' || __thcBin === 'thc') {
  void runThcCli(process.argv.slice(2)).then(({ exitCode, output }) => {
    if (output) console.log(output);
    process.exit(exitCode);
  });
}
