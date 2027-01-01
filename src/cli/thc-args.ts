// ── thc 命令族 argv 语法层（DEM-055 批 1 P2.2·v3 卷 §2.2/§2.3 定形照抄）──
// 二模式 + 四旗，判定矩阵 fail-closed：
//   thc <domain>                                 域模式（五域名·域自动带 daemon 属性）
//   thc -n <seat> [-p] [--daemon] [-c <engine>] [--profile <p>]  命名会话模式
//   thc --version | --help
// 引擎四值枚举（v3 §2.6·B3 dsh 类裁已收）：thc（缺省自研）/claude-code/dsh/dsh-acp。
// 非法组合/未知值 → usage 拒（fail-closed·分锚③三例测化可测）。

// 域面词正形=tcos（CEO 10:38/20:32 两道勘正·元认知面）；'tos'=过渡期机器别名（parser 容错
// 照守·CPO 定形卷别名先例形——text 面一律 tcos·别名零文本出正）。
export const THC_DOMAINS = ['tcos', 'tos', 'trimmc', 'trimlc', 'trirmc', 'trirlc'] as const;
export type ThcDomain = Exclude<(typeof THC_DOMAINS)[number], 'tos'>;

import { parseMeetingArgs, MEETING_USAGE, MEETING_JOIN_FLAGS, MEETING_JOIN_ALIAS_RETIRED, MEETING_JOIN_TEACHING_HINT } from './thc-meeting.js';
import { parseBoardArgs, BOARD_USAGE } from './thc-board.js';
import { parseDaemonArgs, DAEMON_USAGE } from './thc-daemon.js';
import { SEAT_USAGE } from './thc-seat.js';

// §1405 补令①：--meeting 顶层化=第五模式旗族（与 domain/named/version/help 并列·域词元零需·隐含 tcos）
// §1416 过配裁：别名全摘后 MEETING_JOIN_FLAGS 唯 --supreme——retired 别名词=教学拒（无效词报错非开门）
const MEETING_TOP_FLAGS = ['--meeting', ...MEETING_JOIN_FLAGS] as const;
const isMeetingTopFlag = (s: string | undefined): boolean =>
  s !== undefined && (MEETING_TOP_FLAGS as readonly string[]).includes(s);
const retiredAliasHint = (arg: string): string => MEETING_JOIN_TEACHING_HINT.replace('{arg}', arg);

export const THC_ENGINES = ['thc', 'claude-code', 'dsh', 'dsh-acp'] as const;
export type ThcEngine = (typeof THC_ENGINES)[number];

export interface ThcDomainCommand {
  mode: 'domain';
  domain: ThcDomain;
  /** 域自动带 daemon 属性（v3 §2.2·不用 --daemon 参数）——恒 true。 */
  daemon: true;
  /** 总编排缺省随域：tcos=开·其余域=关（v3 §2.2）。 */
  orchestrationDefault: boolean;
}

export interface ThcNamedCommand {
  mode: 'named';
  seat: string;
  /** -p=headless 懒拉起持续会话；无 -p=命名常驻独立进程。 */
  headless: boolean;
  /** --daemon=守候属性独占进程（无 --daemon 不是守候进程）。 */
  daemon: boolean;
  /** -c 引擎（缺省=thc 自研）。 */
  engine: ThcEngine;
  /** -c dsh-acp 时的 acp profile（v3 §2.6 示例 --profile acp-<seat>）。 */
  profile?: string;
  /** 引擎附加旗（透传引擎面·THC 不解释）。 */
  engineExtraArgs: string[];
}

/** §1162 勘正形：thc install 子命令（THC 标准安装器·trilc-install 独立 bin 废）。 */
export interface ThcInstallCommand {
  mode: 'install';
  /** --tos-host 显式参数（定①配置参数优先·缺参交互兜底双拒缺省）。 */
  tosHost?: string;
  /** --only 单步（I1..I6）。 */
  only?: string;
  /** --list 步骤清单。 */
  list?: boolean;
}

/** 工③：thc seat 高危操控子命令（registry 动作白名单制·两级 ACL·审计全留痕）。 */
export interface ThcSeatCommand {
  mode: 'seat';
  /** 动作词（registry 键·白名单外=parse 层拒）。 */
  action: string;
  /** 目标席位窗（=窗标题匹配词·THC_SEAT_WINDOWS 映射可覆）。 */
  seat: string;
  /** 自报角色（缺省读 env THC_SEAT_ROLE——token 反查交叉核对防冒充）。 */
  role: string;
  /** 显式 token（应急形·缺省读 env THC_SEAT_TOKEN——usage 指引照守）。 */
  token?: string;
  /** --list 列 registry 动作集。 */
  list?: boolean;
}

export type ThcCommand = ThcDomainCommand | ThcNamedCommand | ThcInstallCommand | ThcSeatCommand | import('./thc-meeting.js').MeetingCommand | import('./thc-daemon.js').DaemonCommand | import('./thc-board.js').BoardCommand;

export interface ThcVersionInfo {
  mode: 'version';
  version: string;
}

export interface ThcHelpInfo {
  mode: 'help';
}

export type ThcParseOk =
  | { ok: true; parsed: ThcCommand }
  | { ok: true; parsed: ThcVersionInfo | ThcHelpInfo };

export interface ThcParseError {
  ok: false;
  reason: string;
  usage: string;
  /** 专用退出码（缺省 1·meeting 域专属拒=2 可测判据照 §1413 施工形②） */
  exitCode?: number;
}

export type ThcParseResult = ThcParseOk | ThcParseError;

export const THC_USAGE = [
  'Usage:',
  '  thc <domain>                                          域模式（tcos|trimmc|trimlc|trirmc|trirlc·域自动带 daemon）',
  '  thc -n <seat> [-p] [--daemon] [-c <engine>] [--profile <p>] [引擎附加旗...]',
  '      -n <seat>        命名会话（缺省=常驻独立进程·同 claude code -n 形）',
  '      -p               headless 懒拉起持续会话',
  '      --daemon         守候属性独占进程（无 --daemon 不是守候进程）',
  '      -c <engine>      引擎切换（thc|claude-code|dsh|dsh-acp·缺省=thc；-c 出现⇒THC 作 watchdog+注册/投递壳）',
  '      --profile <p>    dsh-acp 池席 profile（如 acp-<seat>）',
  '  thc --meeting | --supreme [动作旗...]         最高会议接入（tcos 域·入会即恢复 journal 尾段内建·详 --help）',
  '  thc --board get|set <entry-json> [旗...]     共享板读写（§1581·per-seat 槽 upsert·详 --help --board）',
  '  thc --version | --help',
  '',
  'Examples:',
  '  thc --supreme                 入最高会议（journal 尾段先吐·恢复缺省内建）',
  '  thc tcos                      开 TCOS 域（总编排默认开·席位面现役 dsh acp）',
  '  thc trirlc                   开 TriRLC 域（daemon+14 席常驻=15 进程试点）',
  '  thc -n t-cos --daemon        守候属性命名常驻会话',
  '  thc -n t-cos -p              headless 懒拉起持续会话',
  '  thc -n m-duty-cos --daemon -c claude-code   watchdog 拉起 claude code 命名会话',
].join('\n');

/** argv 解析（判定矩阵·fail-closed）。 */
export function parseThcArgs(argv: string[], version = '0.0.0-dev'): ThcParseResult {
  const fail = (reason: string): ThcParseError => ({ ok: false, reason, usage: THC_USAGE });
  if (argv.length === 0) return fail('no arguments');
  const first = argv[0]!;
  const rest0 = (): string | undefined => argv[1];
  if (first === '--version') return { ok: true, parsed: { mode: 'version', version } };
  if (first === '--help' || first === '-h') return { ok: true, parsed: { mode: 'help' } };

  // §1416 过配裁：退役别名词首参=教学拒（无效词报错非开门·错误消息即教学）
  if ((MEETING_JOIN_ALIAS_RETIRED as readonly string[]).includes(first)) {
    return fail(retiredAliasHint(first));
  }

  // §1405 补令①·§1416 随铸：--meeting 顶层化——thc --meeting / thc --supreme 直入
  // （域词元零需·隐含 tcos 正形；终定正形卡=thc --meeting --supreme·别名全摘唯 supreme）
  if (isMeetingTopFlag(first)) {
    // '--meeting'=模式选择器（剥）·入会旗族=标记自身（保留重入 parse——防旗面吞没）
    const m = parseMeetingArgs(first === '--meeting' ? argv.slice(1) : [first, ...argv.slice(1)]);
    if (!m.ok) return fail(`meeting: ${m.reason}\n\n${MEETING_USAGE}`);
    return {
      ok: true,
      parsed: {
        mode: 'meeting', domain: 'tcos', action: m.action,
        ...(m.joinFlag ? { joinFlag: true } : {}),
      },
    };
  }
  // §1581 board 独立构件（CLI 面②·照 --meeting 顶层族形——DEM-061 第三屏读写底座）
  if (first === '--board') {
    const b = parseBoardArgs(argv.slice(1));
    if (!b.ok) return fail(`board: ${b.reason}\n\n${BOARD_USAGE}`);
    return { ok: true, parsed: b.command };
  }

  // T1·§1314②（CEO 10:38 勘正前置）：thc tcos --meeting …=域显式形照守——**域面词=tcos
  // 元认知面（非 THC_DOMAINS 机器名面·独立前置判）**；旧形 thc tos --meeting=过渡期别名
  // 照通（CPO 定形卷别名先例形·不断手）；§1405 扩：域显式+入会旗族（thc tcos --supreme …）同门；
  // 其余域=拒；纯开域模式零触照守。
  if ((first === 'tcos' || first === 'tos') && isMeetingTopFlag(rest0())) {
    const flag = rest0()!;
    const m = parseMeetingArgs(flag === '--meeting' ? argv.slice(2) : [flag, ...argv.slice(2)]);
    if (!m.ok) return fail(`meeting: ${m.reason}\n\n${MEETING_USAGE}`);
    return {
      ok: true,
      parsed: {
        mode: 'meeting', domain: first === 'tcos' ? 'tcos' : 'tos', action: m.action,
        ...(m.joinFlag ? { joinFlag: true } : {}),
      },
    };
  }

  // 域模式：第一参=五域名之一；域模式与命名会话模式互斥（域名 + -n=拒）
  if ((THC_DOMAINS as readonly string[]).includes(first)) {
    const rest = argv.slice(1);
    // ①域化 --daemon 子命令（§1413 施工形①·MVP 三读只读形·五域全通——daemon-url 单源=domain-machines.tsv）
    if (rest[0] === '--daemon') {
      const d = parseDaemonArgs(rest.slice(1));
      if (!d.ok) return fail(`daemon: ${d.reason}\n\n${DAEMON_USAGE}`);
      return { ok: true, parsed: { mode: 'daemon', domain: first, read: d.command.read } };
    }
    // （meeting 正形判=前置独立分支承载·CEO 10:38 勘正形——此处旧域内分支已撤防双源拒语）
    if (rest.length > 0) {
      // §1416：域模式带退役别名词=教学拒（无效词报错非开门·错误消息即教学·exit 1 无效词面）
      const retired = rest.find((f) => (MEETING_JOIN_ALIAS_RETIRED as readonly string[]).includes(f));
      if (retired !== undefined) return fail(retiredAliasHint(retired));
      // ②meeting 域专属 route 硬门（§1413 施工形②·§1405 扩入会旗族·fail-closed 入口形）：
      // 非 tcos/tos 域带 --meeting/--supreme=专属拒答语+exit 2 可测判据
      const meetingFlag = rest.find((f) => (MEETING_TOP_FLAGS as readonly string[]).includes(f));
      if (meetingFlag !== undefined) {
        return {
          ok: false,
          reason: `meeting=tcos 域专属·请用 thc tcos --meeting（got: ${first} ${meetingFlag}）`,
          usage: THC_USAGE,
          exitCode: 2,
        };
      }
      return fail(`domain mode takes no extra flags (got: ${rest.join(' ')}) — domain and named-session modes are mutually exclusive`);
    }
    return {
      ok: true,
      parsed: {
        mode: 'domain',
        domain: first as ThcDomain,
        daemon: true,
        orchestrationDefault: first === 'tcos' || first === 'tos',
      },
    };
  }

  // 工③：thc seat 高危操控子命令（registry 动作白名单·两级 ACL——先于 named 判定照 install 先例形）
  if (first === 'seat') {
    if (argv.length === 1) return fail(`seat: 零参数——动作集见 usage\n\n${SEAT_USAGE}`);
    if (argv[1] === '--list') return { ok: true, parsed: { mode: 'seat', action: '', seat: '', role: '', list: true } };
    const action = argv[1]!;
    const seat = argv[2];
    if (!seat || seat.startsWith('-')) return fail(`seat: 动作后需 seat 名（got: thc seat ${action}${seat ? ' ' + seat : ''}）\n\n${SEAT_USAGE}`);
    let role = '';
    let token: string | undefined;
    for (let j = 3; j < argv.length; j++) {
      const a = argv[j]!;
      if (a === '--role') {
        const v = argv[++j];
        if (!v) return fail(`seat: --role 需值（ceo|cos）\n\n${SEAT_USAGE}`);
        role = v;
      } else if (a === '--token') {
        const v = argv[++j];
        if (!v) return fail(`seat: --token 需值（常规走 env THC_SEAT_TOKEN·--token 仅应急）\n\n${SEAT_USAGE}`);
        token = v;
      } else return fail(`seat: 未知参数 ${a}\n\n${SEAT_USAGE}`);
    }
    const cmd: ThcSeatCommand = { mode: 'seat', action, seat, role: role || '', ...(token !== undefined ? { token } : {}) };
    return { ok: true, parsed: cmd };
  }

  // §1162 勘正形：thc install 子命令（THC 标准安装器·先于 named 判定）
  if (first === 'install') {
    let tosHost: string | undefined;
    let only: string | undefined;
    let list = false;
    for (let j = 1; j < argv.length; j++) {
      if (argv[j] === '--tcos-host' || argv[j] === '--tos-host') tosHost = argv[j + 1];   // 正形 tcos·旧形 tos 别名照通
      if (argv[j] === '--only') only = argv[j + 1];
      if (argv[j] === '--list') list = true;
    }
    return { ok: true, parsed: { mode: 'install', tosHost, only, list } };
  }

  // 命名会话模式：-n <seat> 起手
  if (first === '-n') {
    const seat = argv[1];
    if (!seat || seat.startsWith('-')) return fail('-n requires a seat name');
    let headless = false;
    let daemon = false;
    let engine: ThcEngine = 'thc';
    let profile: string | undefined;
    const engineExtraArgs: string[] = [];
    // argv[1]=seat 名（-n 值位固定）·旗扫自 i=2（防 seat 名误入引擎附加旗）
    for (let i = 2; i < argv.length; i++) {
      const arg = argv[i]!;
      if (arg === '-p') headless = true;
      else if (arg === '--daemon') daemon = true;
      else if (arg === '-c') {
        const value = argv[++i];
        if (!value) return fail('-c requires an engine value');
        if (!(THC_ENGINES as readonly string[]).includes(value)) {
          return fail(`unknown engine: ${value} (valid: ${THC_ENGINES.join('|')})`);
        }
        engine = value as ThcEngine;
      } else if (arg === '--profile') {
        profile = argv[++i];
        if (!profile) return fail('--profile requires a value');
      } else {
        engineExtraArgs.push(arg); // 引擎附加旗透传（THC 不解释）
      }
    }
    // -c dsh-acp 需 --profile（v3 §2.6：profile acp-<seat>·stdio serve 池席形）
    if (engine === 'dsh-acp' && !profile) return fail('-c dsh-acp requires --profile <acp-<seat>>');
    const cmd: ThcNamedCommand = { mode: 'named', seat, headless, daemon, engine, engineExtraArgs };
    if (profile) cmd.profile = profile;
    return { ok: true, parsed: cmd };
  }

  // 无 -n 且非域名 → 非法（「无 -n 不是常驻」·无席名的会话调用不成立）
  return fail(`invalid command head: "${first}" — expected a domain (${THC_DOMAINS.join('|')}), -n <seat>, --version or --help`);
}
