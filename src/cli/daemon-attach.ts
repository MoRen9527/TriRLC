// ── trirlc chat --agent → daemon 常驻席 attach 发现（失败=现有自起形优雅降级）──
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
  const running = seats.filter((seat) => seat.status === 'running' && !!seat.sessionId);
  const aliases = new Set([agent, `r-${agent}`]);
  if (agent === 'cos' || agent === 'ceo-chief-of-staff') {
    aliases.add('r-cos'); aliases.add('cos'); aliases.add('ceo-chief-of-staff');
  }
  return running.find((seat) => aliases.has(seat.seat))
    ?? running.find((seat) => seat.agent === agent)
    ?? null;
}

export async function discoverDaemonAttach(params: {
  port: number;
  agent: string;
  token?: string;
  fetchImpl?: typeof fetch;
  probe?: (options: DaemonAttachOptions, timeoutMs?: number) => Promise<boolean>;
}): Promise<DaemonAttachOptions | null> {
  if (!params.token) return null;
  const fetchImpl = params.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`http://127.0.0.1:${params.port}/internal/v1/agents?scope=seat`, {
      headers: { 'x-internal-token': params.token },
    });
    if (!response.ok) return null;
    const body = await response.json() as { ok?: boolean; agents?: AttachSeatState[] };
    if (!body.ok || !Array.isArray(body.agents)) return null;
    const seat = selectAttachSeat(body.agents, params.agent);
    if (!seat) return null;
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
    return await probe(options, 2500) ? options : null;
  } catch {
    return null;
  }
}
