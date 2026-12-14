// ── trirlc chat --agent → daemon 常驻席 attach 发现（失败=现有自起形优雅降级）──
// 冷启动修（BOD 派·CEO 2026-12-15 00:08 实测②③全败）：daemon 重启后全席 stopped
// （懒拉起形），旧 running-only 过滤=冷场景零候选必回退自起。现形=stopped 配置席
// 亦为候选（attach WS 侧懒拉起 ignite·照 deliver 同构），running 优先直连。
export interface AttachSeatState {
  seat: string;
  agent: string;
  status: 'running' | 'stopped';
  sessionId?: string;
}

export interface DaemonAttachOptions {
  seat: string;
  url: string;
  historyUrl: string;
  deliverUrl: string;
  token: string;
}

export function selectAttachSeat(seats: AttachSeatState[], agent: string): AttachSeatState | null {
  const aliases = new Set([agent, `r-${agent}`]);
  if (agent === 'cos' || agent === 'ceo-chief-of-staff') {
    aliases.add('r-cos'); aliases.add('cos'); aliases.add('ceo-chief-of-staff');
  }
  const running = seats.filter((seat) => seat.status === 'running' && !!seat.sessionId);
  const runningHit = running.find((seat) => aliases.has(seat.seat))
    ?? running.find((seat) => seat.agent === agent);
  if (runningHit) return runningHit; // 活席优先直连（原形保留）
  // 冷启动修(a)：stopped 配置席=合法候选（sessionId 缺席亦可——ignite 新起/续档兜底）
  const stopped = seats.filter((seat) => seat.status === 'stopped');
  return stopped.find((seat) => aliases.has(seat.seat))
    ?? stopped.find((seat) => seat.agent === agent)
    ?? null;
}

/** 回退原因诊断面（附笔·CEO 令）：预检失败回退自起须显式 stderr 禁静默换形。 */
export type AttachFallbackReason =
  | 'no_token' | 'discovery_http_fail' | 'discovery_body_invalid'
  | 'no_candidate' | 'probe_failed' | 'probe_error';

export async function discoverDaemonAttach(params: {
  port: number;
  agent: string;
  token?: string;
  fetchImpl?: typeof fetch;
  probe?: (options: DaemonAttachOptions, timeoutMs?: number) => Promise<boolean>;
  /** 预检失败原因回吐（CLI 用于显式 stderr·附笔令）。 */
  onFallback?: (reason: AttachFallbackReason, detail?: string) => void;
}): Promise<DaemonAttachOptions | null> {
  if (!params.token) { params.onFallback?.('no_token'); return null; }
  const fetchImpl = params.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`http://127.0.0.1:${params.port}/internal/v1/agents?scope=seat`, {
      headers: { 'x-internal-token': params.token },
    });
    if (!response.ok) { params.onFallback?.('discovery_http_fail', `HTTP ${response.status}`); return null; }
    const body = await response.json() as { ok?: boolean; agents?: AttachSeatState[] };
    if (!body.ok || !Array.isArray(body.agents)) { params.onFallback?.('discovery_body_invalid'); return null; }
    const seat = selectAttachSeat(body.agents, params.agent);
    if (!seat) { params.onFallback?.('no_candidate', `agent=${params.agent} 名册零映射`); return null; }
    const encoded = encodeURIComponent(seat.seat);
    const options: DaemonAttachOptions = {
      seat: seat.seat,
      url: `ws://127.0.0.1:${params.port}/internal/v1/seats/${encoded}/attach`,
      historyUrl: `http://127.0.0.1:${params.port}/internal/v1/seats/${encoded}/history`,
      deliverUrl: `http://127.0.0.1:${params.port}/internal/v1/seats/${encoded}/deliver`,
      token: params.token,
    };
    const probe = params.probe ?? (async (opts, timeoutMs) => {
      const { probeDaemonAttach } = await import('@trimetaverse/tricode/r-ink-tui/daemon-attach-client.js');
      return probeDaemonAttach(opts, timeoutMs);
    });
    try {
      if (await probe(options, 2500)) return options;
      params.onFallback?.('probe_failed', `seat=${seat.seat} WS 预检超时/拒连`);
      return null;
    } catch (error) {
      params.onFallback?.('probe_error', error instanceof Error ? error.message : String(error));
      return null;
    }
  } catch (error) {
    params.onFallback?.('discovery_http_fail', error instanceof Error ? error.message : String(error));
    return null;
  }
}
