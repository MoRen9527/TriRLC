// ── R 本地域名册视图（TD-001 per-seat 工具视图过滤·TriRLC 侧名册视图端点数据面） ──
// R 面席工具面名册=R 本地域名册（14 席·r- 系）——数据源=SeatSessionManager 现役名册。
// 视图过滤：仅 r- 系席条目（他域 m- 系零出现）；employeeLookup 提供展示名（缺席降级 agent id）。

export interface RlocalRosterViewEntry {
  id: string;
  seat: string;
  name: string;
  agent: string;
  displayName: string;
  role?: string;
  description: string;
  status: string;
}

export function buildRlocalRosterView(
  roster: Array<{ seat: string; agent: string }>,
  states: Array<{ seat: string; status: string }> = [],
  employeeLookup?: (agentId: string) => { displayName?: string; role?: string } | undefined,
): RlocalRosterViewEntry[] {
  const statusBySeat = new Map(states.map((item) => [item.seat, item.status]));
  return roster
    .filter((def) => typeof def.seat === 'string' && def.seat.startsWith('r-'))
    .map((def) => {
      let info: { displayName?: string; role?: string } | undefined;
      try {
        info = employeeLookup?.(def.agent);
      } catch { /* employee lookup 降级 → 仅 agent id */ }
      const displayName = info?.displayName?.trim() ? info.displayName.trim() : def.agent;
      return {
        id: def.seat,
        seat: def.seat,
        name: def.seat,
        agent: def.agent,
        displayName,
        ...(info?.role ? { role: info.role } : {}),
        description: `${displayName} · ${def.agent}`,
        status: statusBySeat.get(def.seat) ?? 'stopped',
      };
    });
}
