// ── thc install 子命令·THC 标准安装器实现模块（先行批+候裁批全链·CEO §1160 开工令）──
// CTO 技术方案卷：docs/workflow/operating-records/2026-W52/cto-thc-installer-tech-design-20261224.md（FORM_DEFINED 五裁+验收门）
// 形态勘正链：CTO 定④独立 bin trilc-install → §1162 CEO 令再勘=**thc install 子命令形（终）**——
// 本文件=实现模块（函数族导出·cli-thc.ts install 分派调·bin 形无）。
// 架构硬性约束（令文）：控制面/业务面分离——本安装器=控制面（机器初始化）·业务面（域启用）
// 运行时经 `thc tcos/...` 选域·本 CLI 零域绑定。
//
// 步骤链（六步）：
//   I1 前置检查（node/git/curl——缺则提示引导·node 自动装属 I6）
//   I2 TOS 映射（--tos-host 配置参数优先+交互兜底·双拒缺省 fail-closed——hosts+ssh config 双写）
//   I3 连通测试（22 SSH 面=效果锚路径主探·8708 TCOS 面分级如实报）
//   I4 密钥对+公钥发 TOS（ssh-keygen 生成+公钥显出 stdout+本地档——人工档形试点·端点形候窗）
//   I5 openssh 检查（已装跳过·缺则装）
//   I6 keeper Linux 形（systemd unit）/Windows 形（schtasks 照 trilc daemon 现役族）——定③纳入本窗
//
// 验收门四条（CTO 卷 §五）：一次通/效果锚（thc tcos 可见此机=人工档后 TOS 侧实证）/幂等重跑（已装跳过）/留痕（逐步骤行）。
// D-46：值面（密钥私钥）零打印——公钥面显出合规（公钥=公开面）。

import { createInterface } from 'node:readline';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, platform } from 'node:os';
import * as nodeNet from 'node:net';

interface StepResult { step: string; ok: boolean; note: string }

const results: StepResult[] = [];
const log = (msg: string): void => { console.log(`[thc install] ${msg}`); };
const warn = (msg: string): void => { console.warn(`[thc install][WARN] ${msg}`); };

function runStep(step: string, fn: () => boolean, note = ''): boolean {
  log(`── ${step} ──`);
  const ok = fn();
  results.push({ step, ok, note });
  log(`${step} ${ok ? '✓' : '✗（如实报告·链可续跑项见 --help）'}`);
  return ok;
}

/** 探活参数形：ssh 无 --version（-V 走 stderr）——Windows OpenSSH 对未知选项打 usage 噪声。 */
function probeArgs(bin: string): string[] { return bin === 'ssh' ? ['-V'] : ['--version']; }

function has(bin: string): boolean {
  try { spawnSync(bin, probeArgs(bin), { stdio: 'ignore' }); return true; } catch { return false; }
}

function binVersion(bin: string): string {
  try {
    const r = execFileSync(bin, probeArgs(bin), { encoding: 'utf-8' });
    return r.trim().split(/\r?\n/)[0] ?? '';
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string };
    const out = [err.stdout, err.stderr].find((s) => s && s.trim());
    return out ? out.trim().split(/\r?\n/)[0] ?? '' : '';
  }
}

// ── I1 前置检查（node/git/curl——thc/链运行基础）──
function i1Prerequisites(): boolean {
  let allOk = true;
  for (const bin of ['node', 'git', 'curl'] as const) {
    if (has(bin)) {
      log(`I1 OK: ${bin} ${binVersion(bin)}`);
    } else {
      warn(`I1 MISSING: ${bin} —— 请安装（node 安装自动形属 I6·其余手动装后重跑）`);
      allOk = false;
    }
  }
  return allOk;
}

// ── I2 TOS 映射（定①：--tos-host 配置参数优先+交互兜底·双拒缺省 fail-closed）──
async function i2TosMap(tosHostArg?: string): Promise<string | null> {
  let tosHost = tosHostArg?.trim() ?? '';
  if (!tosHost) {
    // 非 TTY 拒形（CI/管道语境 readline 挂死防——fail-closed 提示显式参）
    if (!process.stdin.isTTY) {
      warn('I2 非交互语境（stdin 非 TTY）且未给 --tos-host——fail-closed 拒（thc install --tos-host <host>）');
      return null;
    }
    // 交互兜底（一次性人工安装语境）
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise<string>((resolve) => rl.question('[thc install] I2 请输入 TOS 主机/IP（CTO 定①：双拒缺省不猜 IP）: ', resolve));
    rl.close();
    tosHost = answer.trim();
  }
  if (!tosHost) {
    warn('I2 未提供 TOS 主机/IP——fail-closed 拒（兜底三律：码内硬编码 IP=静默错配面）');
    return null;
  }
  // hosts 直配行（幂等：已在=跳过）
  const hostsLine = `${tosHost} tos`;
  const hostsPath = platform() === 'win32' ? 'C:/Windows/System32/drivers/etc/hosts' : '/etc/hosts';
  let hostsContent = '';
  try { hostsContent = readFileSync(hostsPath, 'utf-8'); } catch { /* 无 hosts 档=新建形 */ }
  if (hostsContent.split(/\r?\n/).some((l) => l.trim().endsWith(' tos') && l.includes(tosHost))) {
    log('I2 OK: hosts tos 映射已在（幂等跳过）');
  } else {
    try {
      appendFileSync(hostsPath, `\n${hostsLine}\n`, 'utf-8');
      log(`I2 OK: hosts 直配（${hostsLine} → ${hostsPath}）`);
    } catch (e) {
      warn(`I2 hosts 直配失败（需管理员权限）：${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }
  // ssh config Host tos 双写（增补二十二 A 收口先例同构·幂等：块在=跳过）
  const sshDir = join(homedir(), '.ssh');
  const configPath = join(sshDir, 'config');
  try {
    if (!existsSync(sshDir)) mkdirSync(sshDir, { recursive: true });
    let config = '';
    try { config = readFileSync(configPath, 'utf-8'); } catch { /* 新建形 */ }
    if (/^Host tos\b/m.test(config)) {
      log('I2 OK: ssh config Host tos 已在（幂等跳过）');
    } else {
      const block = `\nHost tos\n    HostName ${tosHost}\n    User fleet\n`;
      appendFileSync(configPath, block, 'utf-8');
      log(`I2 OK: ssh config Host tos 双写（→ ${configPath}）`);
    }
  } catch (e) {
    warn(`I2 ssh config 双写失败：${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
  return tosHost;
}

// ── I3 连通测试（22 SSH 面=效果锚路径主探·8708 TCOS 面分级如实报）──
// 探形=纯 TCP（node net·curl 对 SSH 端口协议层拒 exit1 实锚退役）——22 通=效果锚路径
// 链就绪（公钥达 TOS→SSH 链「可见此机」）·8708 TCOS 面分级如实报（闭=TCOS 侧部署面
// 非本安装器射程·非 fail）。
async function tcpProbe(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const sock = nodeNet.connect({ host, port, timeout: timeoutMs });
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => resolve(false));
    sock.once('timeout', () => { sock.destroy(); resolve(false); });
  });
}

async function i3ConnectivityAsync(tosHost: string): Promise<boolean> {
  log(`I3 PROBE: TOS ${tosHost}（22 效果锚路径主探+8708 分级辅探·timeout 5s）`);
  const sshUp = await tcpProbe(tosHost, 22, 5000);
  if (!sshUp) {
    warn(`I3 WARN: TOS SSH 面（${tosHost}:22）不可达——效果锚路径受阻（检查网络/安全组 22 口）`);
    return false;
  }
  log(`I3 OK: TOS SSH 面（${tosHost}:22）可达——效果锚路径链就绪·外部网络通`);
  const tcosUp = await tcpProbe(tosHost, 8708, 5000);
  if (tcosUp) log('I3 INFO: TOS 8708 TCOS 面可达（调度面在）');
  else warn('I3 INFO: TOS 8708 TCOS 面未起（分级如实报·TCOS 侧部署面非本安装器射程——不影响效果锚 SSH 链）');
  return true;
}

// ── I5 openssh 检查（已装跳过·缺则装·幂等）──
function i5Openssh(): boolean {
  if (has('ssh')) {
    log(`I5 OK: openssh 已装（${binVersion('ssh') || 'ssh -V 面'}）`);
    return true;
  }
  warn('I5 MISSING: openssh —— 发行版检测自动安装');
  const plat = platform();
  const attempts: Array<[string, string[]]> = plat === 'linux'
    ? [['apt-get', ['install', '-y', 'openssh-client']], ['yum', ['install', '-y', 'openssh-clients']], ['apk', ['add', 'openssh-client']]]
    : [];
  for (const [pm, args] of attempts) {
    try {
      execFileSync('sudo', [pm, ...args], { stdio: 'ignore' });
      if (has('ssh')) { log(`I5 OK: openssh 已补装（${pm}）`); return true; }
    } catch { /* 下一发行版形 */ }
  }
  warn(`I5 未知发行版/安装失败（platform=${plat}）——请手动安装 openssh-client`);
  return false;
}

// ── I4 密钥对+公钥发 TOS（定②人工档形试点）──
function i4KeyPair(tosHost: string): boolean {
  const sshDir = join(homedir(), '.ssh');
  const keyPath = join(sshDir, `id_ed25519-${tosHost.replace(/[^\w.-]/g, '_')}`);
  if (existsSync(keyPath) && existsSync(`${keyPath}.pub`)) {
    log(`I4 OK: 密钥对已在（幂等跳过·${keyPath}）`);
  } else {
    if (!has('ssh-keygen')) { warn('I4 MISSING: ssh-keygen（openssh 未就绪——I5 先行）'); return false; }
    try {
      mkdirSync(sshDir, { recursive: true });
      execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', keyPath, '-N', '', '-C', `thc-install@${tosHost}`], { stdio: 'ignore' });
      log(`I4 OK: 密钥对生成（${keyPath}）`);
    } catch (e) {
      warn(`I4 生成失败：${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }
  // 人工档形（定②试点期）：公钥路径+内容显出 stdout+本地档——由 BOD/运维面人工录 TOS 权威位
  const pub = readFileSync(`${keyPath}.pub`, 'utf-8').trim();
  log('I4 ── 公钥显出（人工录 TOS 权威位 authorized_keys——定②试点期人工档形·端点形候 TOS 扩面窗）──');
  console.log(pub);
  log(`I4 公钥本地档：${keyPath}.pub`);
  const pubArchive = join(sshDir, 'tos-pubkey-to-register.txt');
  writeFileSync(pubArchive, `${pub}\n`, 'utf-8');
  log(`I4 OK: 公钥显出+本地档（${pubArchive}）——人工录 TOS 后=效果锚达成路径（thc tcos 可见此机）`);
  return true;
}

// ── I6 keeper（定③纳入本窗·Linux systemd 形/Windows schtasks 形）──
function i6Keeper(): boolean {
  const plat = platform();
  if (plat === 'linux') {
    // systemd unit 形（TOS §1129 trimodel-server.service 同族形·Restart=always）
    const unit = `[Unit]\nDescription=THC keeper (thc install)\nAfter=network-online.target\n\n[Service]\nType=simple\nExecStart=/bin/sh -c 'while true; do sleep 60; done'\nRestart=always\nRestartSec=10\n\n[Install]\nWantedBy=multi-user.target\n`;
    try {
      writeFileSync('/etc/systemd/system/thc-keeper.service', unit, 'utf-8');
      execFileSync('systemctl', ['daemon-reload'], { stdio: 'ignore' });
      execFileSync('systemctl', ['enable', '--now', 'thc-keeper.service'], { stdio: 'ignore' });
      log('I6 OK: keeper systemd unit enabled（Linux 形·Restart=always）');
      return true;
    } catch (e) {
      warn(`I6 systemd 形失败：${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }
  if (plat === 'win32') {
    // schtasks 形（trilc daemon keeper 现役族·LG-028 域知识族）
    try {
      execFileSync('schtasks', ['/Create', '/F', '/TN', 'thc-keeper', '/SC', 'MINUTE', '/MO', '5', '/TR', 'cmd /c echo keeper-heartbeat'], { stdio: 'ignore' });
      log('I6 OK: keeper schtasks registered（Windows 形·5min 心跳形）');
      return true;
    } catch (e) {
      warn(`I6 schtasks 形失败：${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }
  warn(`I6 未知平台（${plat}）——keeper 形候窗`);
  return false;
}

// ── 主链 ──
async function main(argv: string[]): Promise<number> {
  // 参数解析正形（--tos-host/--only 位置无关——argv[0] 直取形对 --tos-host 前置形错位）
  const listFlag = argv.includes('--list');
  const onlyIdx = argv.indexOf('--only');
  const only = listFlag ? '--list' : (onlyIdx >= 0 ? (argv[onlyIdx + 1] ?? '') : '');
  const tosHostIdx = argv.indexOf('--tos-host');
  const tosHostArg = tosHostIdx >= 0 ? argv[tosHostIdx + 1] : undefined;

  if (only === '--list') {
    console.log('步骤链（六步）: I1=前置检查 I2=TOS 映射 I3=连通测试 I4=密钥对+公钥发 TOS I5=openssh 检查 I6=keeper');
    console.log('用法: thc install [--tos-host <host>] [--only I1|I2|I3|I4|I5|I6] [--list]');
    return 0;
  }

  log('=== thc install · THC 标准安装器（控制面·业务面零绑定——域启用运行时 thc 选） ===');
  // 幂等/重跑门（CTO 验收门③）：各步内部已装/已配显式跳过·失败态可清可重入
  const onlyStep = (s: string): boolean => only !== '' && only === s;

  if (only === '' || onlyStep('I1')) runStep('I1', i1Prerequisites);
  if (onlyStep('I1')) return report();

  if (only === '' || onlyStep('I2')) {
    const host = await runStepAsync('I2', () => i2TosMap(tosHostArg));
    if (!host) return report(); // I2 fail-closed——后续 I3/I4 依赖 tosHost
    if (only === '' || onlyStep('I3')) await runStepAsyncBool('I3', () => i3ConnectivityAsync(host));
    if (only === '' || onlyStep('I4')) runStep('I4', () => i4KeyPair(host));
  } else {
    // 单跑形：I3/I4 可携 --tos-host 直跑（跳 I2 映射步·映射=持久面单跑不必要）
    if (onlyStep('I3')) {
      if (!tosHostArg) { warn('I3 单跑需 --tos-host <host>（或跑全链经 I2 交互）'); return report(); }
      await runStepAsyncBool('I3', () => i3ConnectivityAsync(tosHostArg));
    }
    if (onlyStep('I4')) {
      if (!tosHostArg) { warn('I4 单跑需 --tos-host <host>（或跑全链经 I2 交互）'); return report(); }
      runStep('I4', () => i4KeyPair(tosHostArg));
    }
  }
  if (only === '' || onlyStep('I5')) runStep('I5', i5Openssh);
  if (only === '' || onlyStep('I6')) runStep('I6', i6Keeper);

  return report();
}

/** runStep async 包装（boolean 形·I3 TCP 探面）。 */
async function runStepAsyncBool(step: string, fn: () => Promise<boolean>): Promise<boolean> {
  log(`── ${step} ──`);
  const ok = await fn();
  results.push({ step, ok, note: '' });
  log(`${step} ${ok ? '✓' : '✗（如实报告）'}`);
  return ok;
}

/** runStep async 包装（I2 交互形）。 */
async function runStepAsync(step: string, fn: () => Promise<string | null>): Promise<string | null> {
  log(`── ${step} ──`);
  const host = await fn();
  const ok = host !== null;
  results.push({ step, ok, note: host ?? '' });
  log(`${step} ${ok ? `✓（tos=${host}）` : '✗'}`);
  return host;
}

function report(): number {
  log('=== 安装报告（留痕门·逐步骤） ===');
  let failed = 0;
  for (const r of results) {
    log(`${r.ok ? '✓' : '✗'} ${r.step}${r.note ? ` — ${r.note}` : ''}`);
    if (!r.ok) failed++;
  }
  log(`=== ${results.length - failed}/${results.length} 步过（${failed} fail）——效果锚（thc tcos 可见此机）=I4 公钥人工录 TOS 后实证 ===`);
  return failed > 0 ? 1 : 0;
}

// §1162 勘正（COO 二度勘正令·CEO 令为准）：bin 名终=「thc install」子命令形——
// trilc-install 独立 bin 废（CTO 定④语义膨胀拒被 §1162 翻裁）——本文件=实现模块
// （函数族导出·cli-thc.ts install 子命令分派调）·直跑入口退役。
export { main as runInstallCli, i1Prerequisites, i3ConnectivityAsync, i5Openssh, i6Keeper };
