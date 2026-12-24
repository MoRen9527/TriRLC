#!/usr/bin/env bash
# ── THC 标准安装器·先行批检查测试族（I1/I3/I5）──
# 正式任务书：docs/workflow/operating-records/2026-W52/coo-thc-installer-task-charter-20261224.md
# （CEO §1160 开工令·D-116 批门已过·IPD minimal）
#
# 架构硬性约束（令文照守）：控制面/业务面分离——本安装器=控制面（安装/自举/连接自举），
# 业务面（域启用/席会话）运行时经 `thc TOS/TriMMC/...` 选域启用·本脚本零域绑定。
#
# 先行批三件（检查测试族·无候裁依赖）：
#   I1 前置检查（node/curl/git 等 thc 运行基础·缺则提示引导补装——不自动装=I6 候裁分界）
#   I5 openssh 检查（已装跳过·缺则装 apt/yum 发行版检测）
#   I3 连通测试（TOS 探活·间接证明外部网络通）
#
# 候裁预留位（CTO 三裁达随形改·预留位已留）：
#   ①I2 TOS IP 来源形：本脚本=env 覆盖（TOS_HOST/TOS_PORT）+内置默认——交互输入/卡面
#     读取候裁①定形后随形改
#   ②I4 公钥上送接收面：本脚本不涉（I4 候裁件）——预留挂点见 main 步骤链注释
#   ③I6 node 安装/keeper：I1 缺 node 只提示引导（不自动装）——I6 候裁③定形后补自动装形
#
# 用法：
#   bash thc-installer.sh              # 全链（I1→I5→I3）
#   bash thc-installer.sh --only I1    # 单步跑（检查测试族自测形）
#   bash thc-installer.sh --list       # 步骤清单

set -uo pipefail

# I2 候裁预留位①：TOS 地址（env 覆盖+内置默认——候 CTO 裁① TOS IP 来源形定后随形改）
TOS_HOST="${TOS_HOST:-39.108.232.105}"
TOS_PORT="${TOS_PORT:-8708}"
CONNECT_TIMEOUT_S=5

log()  { echo "[thc-installer] $*"; }
warn() { echo "[thc-installer][WARN] $*" >&2; }
fail() { echo "[thc-installer][FAIL] $*" >&2; exit 1; }

# ── I1 前置检查（安装环境前置条件检测）──
# node=thc bin 运行基础（thc=node dist/cli-thc.js）·curl=连通测/下载依赖·git=仓面依赖。
# 缺则提示引导补装（不自动装=I6 候裁③分界：node 自动安装形候裁后补）。
check_i1_prerequisites() {
  local missing=()
  local cmd ver
  for cmd in node curl git; do
    if command -v "$cmd" >/dev/null 2>&1; then
      ver=""
      case "$cmd" in
        node) ver="$(node --version 2>/dev/null)" ;;
        curl) ver="$(curl --version 2>/dev/null | head -1 | awk '{print $1, $2}')" ;;
        git)  ver="$(git --version 2>/dev/null)" ;;
      esac
      log "I1 OK: $cmd ${ver}"
    else
      warn "I1 MISSING: $cmd —— 请安装后重跑（提示引导形·自动安装属 I6 候裁③）"
      missing+=("$cmd")
    fi
  done
  if [ "${#missing[@]}" -gt 0 ]; then
    warn "I1 结果：缺 ${missing[*]}（前置检查未全过）"
    return 1
  fi
  log "I1 前置检查全过"
  return 0
}

# ── I5 openssh 检查（openssh 可用性检测环节）──
# 已装跳过·缺则装（apt/yum/apk 发行版检测——fresh 机一次通链内自举形）。
check_i5_openssh() {
  if command -v ssh >/dev/null 2>&1; then
    log "I5 OK: openssh 已装（$(ssh -V 2>&1)）"
    return 0
  fi
  warn "I5 MISSING: openssh —— 发行版检测自动安装（apt/yum/apk）"
  if command -v apt-get >/dev/null 2>&1; then
    apt-get install -y openssh-client >/dev/null 2>&1 || sudo apt-get install -y openssh-client || { warn "I5 apt 安装失败"; return 1; }
  elif command -v yum >/dev/null 2>&1; then
    yum install -y openssh-clients >/dev/null 2>&1 || sudo yum install -y openssh-clients || { warn "I5 yum 安装失败"; return 1; }
  elif command -v apk >/dev/null 2>&1; then
    apk add openssh-client >/dev/null 2>&1 || sudo apk add openssh-client || { warn "I5 apk 安装失败"; return 1; }
  else
    warn "I5 未知发行版——请手动安装 openssh-client"
    return 1
  fi
  command -v ssh >/dev/null 2>&1 || { warn "I5 装后仍缺 ssh"; return 1; }
  log "I5 OK: openssh 已补装（$(ssh -V 2>&1)）"
  return 0
}

# ── I3 连通测试（TOS 连通性测试环节）──
# 连通测=间接证明外部网络通。双层探：curl HTTP（任意响应形=connect 层通·非 2xx 也算）
# + TCP 层兜底（bash /dev/tcp 形——POSIX 无 nc 依赖·Git Bash 可用）。
# 候裁预留位①：TOS_HOST/TOS_PORT env 覆盖（候 CTO 裁① TOS IP 来源形定后随形改）。
check_i3_tos_connectivity() {
  log "I3 PROBE: TOS ${TOS_HOST}:${TOS_PORT}（connect-timeout ${CONNECT_TIMEOUT_S}s）"
  # 层1 curl HTTP：--connect-timeout 只管 connect 层——2xx/3xx/4xx/5xx 皆=网络通（应用层状态另论）
  local http_code=""
  http_code="$(curl -s -o /dev/null --connect-timeout "$CONNECT_TIMEOUT_S" -w '%{http_code}' "http://${TOS_HOST}:${TOS_PORT}/" 2>/dev/null || true)"
  if [ -n "$http_code" ] && [ "$http_code" != "000" ]; then
    log "I3 OK: TOS 可达（HTTP ${http_code}·${TOS_HOST}:${TOS_PORT}）——外部网络通"
    return 0
  fi
  # 层2 bash /dev/tcp 兜底（纯 TCP 连接探·curl 缺/HTTP 面不响应时）
  if (exec 3<>"/dev/tcp/${TOS_HOST}/${TOS_PORT}") 2>/dev/null; then
    exec 3>&- 3<&- 2>/dev/null || true
    log "I3 OK: TOS TCP 可达（${TOS_HOST}:${TOS_PORT}）——外部网络通"
    return 0
  fi
  warn "I3 FAIL: TOS ${TOS_HOST}:${TOS_PORT} 不可达（双层探均败）——检查网络/候裁①地址形"
  return 1
}

# ── 主链（安装步骤链·先行批段）──
# 后批预留挂点（候裁三件·CTO 裁达补派）：
#   I2 TOS 映射（候裁①）→ 挂 I3 前
#   I4 密钥对+公钥发 TOS（候裁②）→ 挂 I5 后
#   I6 同窗项 keeper/隧道/node（候裁③）→ 挂 I1 后
run_all() {
  log "=== THC 标准安装器·先行批检查测试族（I1/I5/I3）==="
  check_i1_prerequisites || fail "I1 前置检查未过（见 MISSING 清单·补装后重跑）"
  check_i5_openssh       || fail "I5 openssh 就绪失败"
  check_i3_tos_connectivity || fail "I3 TOS 连通测试失败"
  log "=== 先行批检查族全过（I1/I5/I3）==="
  log "后批候裁位：I2 TOS 映射（裁①）/I4 密钥对+公钥发 TOS（裁②）/I6 同窗项（裁③）——候 CTO 裁达补派"
}

# ── 入口（--only 单步=检查族自测形/--list 清单）──
main() {
  local only="${1:-}"
  case "$only" in
    --list)
      echo "步骤清单（先行批）: I1=前置检查 I5=openssh 检查 I3=TOS 连通测试"
      echo "候裁批（随 CTO 裁补派）: I2=TOS 映射 I4=密钥对+公钥发 TOS I6=同窗项"
      return 0 ;;
    --only\ I1) check_i1_prerequisites ;;
    --only\ I5) check_i5_openssh ;;
    --only\ I3) check_i3_tos_connectivity ;;
    "") run_all ;;
    *) fail "unknown arg: $only（用法：bash thc-installer.sh [--only I1|I5|I3|--list]）" ;;
  esac
}

main "$@"
