// ── Seat Session Store（DEM-055 批 2 A1·CTO 定形卷 fbb354db5 门禁六条）──
// 会话表本体：daemon 内存态·字段组 {sessionId, configVersion, modelProfile, turnBoundaryAt}。
// 定形卷 §二：不建第二张表——store 即 SeatSessionManager 持有的唯一会话态面（key=seat 单
// 索引·防双源）；getSessionMeta 按 sessionId 线性反查（14 席规模 YAGNI·副索引候窗不排工，
// 同 A7 幂等 O(N) 口径）。
// 持久化边界（定形卷 §二两分）：会话表=daemon 内存态不落盘本体（daemon 重启由 roster+resume
// 链重建）；transcript/落盘归 SessionHistoryStore 现役（A9 尾悬挂守卫照用）。
// configVersion 语义（增补十六 D2 同源）：daemon 侧 TriModel 配置 sha256[:16]（非密字段·
// 不含 api_key 值）——本 store 只持值+比较三态（同/差/缺），产生面=key-cache 侧供给器
// （manager.configVersionProvider·A3① 段接线，缺省未接线=不翻转保护）。
// modelProfile 语义（增补十九席级 profile）：{model, wire, baseUrl, keyRef}——keyRef=键
// 引用名非值面（D-46 值面零入卷零入日志）；解析器=manager.profileResolver 接线位（增补十九
// 席级叠加·试点 openai），缺省未接线=版本差时保留旧 profile（refreshed:false）。

export type WireProtocolKind = 'openai' | 'anthropic';

/** 席级本轮生效 profile（增补十九 schema 四字段承载体·fallback 候 P2.5 兜底窗另接）。 */
export interface SessionModelProfile {
  model: string;
  wire: WireProtocolKind;
  baseUrl: string;
  /** 键引用名（非值面·D-46：真键值零入 store 零入投影零入日志）。 */
  keyRef: string;
}

export interface SessionMeta {
  /** resume 锚（现役 sessionId 同值同源·system 帧落定后回填）。 */
  sessionId?: string;
  /** daemon configVersion 轮界快照值（增补十六 D2·缺=未首落）。 */
  configVersion?: string;
  /** 本轮生效席级 profile（轮界翻转时由 resolver 重算）。 */
  modelProfile?: SessionModelProfile;
  /** 最近轮界时刻（ISO·每次轮界检查必更——与 configVersion 是否变化无关）。 */
  turnBoundaryAt?: string;
}

export interface TurnBoundaryEvent {
  seat: string;
  sessionId?: string;
  /** configVersion 是否翻转（差=true·同/缺首落=false·供给器未接线恒 false）。 */
  configVersionChanged: boolean;
  prevConfigVersion?: string;
  nextConfigVersion?: string;
  /** profile 是否经 resolver 重算替换（首落/差+resolver 在=true）。 */
  profileRefreshed: boolean;
  turnBoundaryAt: string;
}

export type TurnBoundaryCallback = (event: TurnBoundaryEvent) => void;

export interface TurnBoundaryCheckInput {
  /** 本轮受理时的会话锚（proc.sessionId·可缺=会话未建立）。 */
  sessionId?: string;
  /** daemon configVersion 供给器现值（undefined=供给器未接线·不进入比较·不翻转）。 */
  daemonConfigVersion?: string;
  /** 版本差翻转时的 profile 重算器（缺省不重算·保留旧 profile）。 */
  resolveProfile?: () => SessionModelProfile | undefined;
}

/**
 * 会话表（A1 块①·纯态可测）：set/get 往返+configVersion 三态比较+两读一钩。
 * 轮界检查唯一入口=checkTurnBoundary（结构保证「轮内恒定」：无定时器无被动触发·
 * 仅由 turn runner 在轮界显式调用——定形卷 §三 轮内不翻转）。
 */
export class SeatSessionStore {
  private entries = new Map<string, SessionMeta>();
  /** 轮界钩（定形卷 §五·A4 session-history 钩子接此位）：键=sessionId（照定形卷字面）。 */
  private hooks = new Map<string, Set<TurnBoundaryCallback>>();

  /** 读面防御拷贝（定形卷 §二「投影单向禁回写」）：modelProfile 为嵌套对象——浅拷贝
   * 会内外共享引用，消费方改读面值将穿透污染真源（A1 门禁①测试实锚）。 */
  private cloneMeta(meta: SessionMeta): SessionMeta {
    return { ...meta, ...(meta.modelProfile ? { modelProfile: { ...meta.modelProfile } } : {}) };
  }

  set(seat: string, meta: SessionMeta): void {
    this.entries.set(seat, this.cloneMeta(meta));
  }

  get(seat: string): SessionMeta | undefined {
    const meta = this.entries.get(seat);
    return meta ? this.cloneMeta(meta) : undefined;
  }

  /** 两读①（定形卷 §五）：按 sessionId 反查（线性扫·14 席规模 YAGNI）。 */
  getSessionMeta(sessionId: string): (SessionMeta & { seat: string }) | undefined {
    if (!sessionId) return undefined;
    for (const [seat, meta] of this.entries) {
      if (meta.sessionId === sessionId) return { ...this.cloneMeta(meta), seat };
    }
    return undefined;
  }

  /** 两读②（定形卷 §五）：registry 投影同源读面。 */
  listSessions(): Array<SessionMeta & { seat: string }> {
    return [...this.entries.entries()].map(([seat, meta]) => ({ ...this.cloneMeta(meta), seat }));
  }

  /** 两读③钩（定形卷 §五）：轮界回调注册·返回退订函数。cb 抛错不阻断轮推进（fire 侧隔离）。 */
  registerTurnBoundary(sessionId: string, cb: TurnBoundaryCallback): () => void {
    const set = this.hooks.get(sessionId) ?? new Set<TurnBoundaryCallback>();
    set.add(cb);
    this.hooks.set(sessionId, set);
    return () => {
      set.delete(cb);
      if (set.size === 0) this.hooks.delete(sessionId);
    };
  }

  /**
   * 轮界检查（A1 块②接线面的被调端·turn runner 轮界处唯一调用点）：
   * - 同（meta.configVersion === daemonConfigVersion）→ 沿用 profile·仅更 turnBoundaryAt。
   * - 差 → 版本翻转+resolver 重算 profile（resolver 缺省保留旧 profile·refreshed:false）。
   * - 缺（首落）→ 写入当前版本+首落 profile（changed=false·与「差」区分供观测面）。
   * - 供给器未接线（daemonConfigVersion 缺）→ 不进入比较不翻转·仅更 turnBoundaryAt。
   * 钩子纪律（定形卷 §五）：cb 抛错 warn 留痕不阻断轮推进——单 cb 异常不染其他 cb/主链。
   */
  checkTurnBoundary(seat: string, input: TurnBoundaryCheckInput): TurnBoundaryEvent {
    const at = new Date().toISOString();
    const prev = this.entries.get(seat);
    let changed = false;
    let refreshed = false;
    const next: SessionMeta = { ...(prev ?? {}) };
    if (typeof input.daemonConfigVersion === 'string' && input.daemonConfigVersion) {
      const prevVersion = next.configVersion;
      if (prevVersion !== input.daemonConfigVersion) {
        changed = prevVersion !== undefined; // 缺（首落）=false·差=true
        next.configVersion = input.daemonConfigVersion;
        if (input.resolveProfile) {
          const profile = input.resolveProfile();
          if (profile) {
            next.modelProfile = profile;
            refreshed = true;
          }
        }
      }
    }
    if (input.sessionId) next.sessionId = input.sessionId;
    next.turnBoundaryAt = at;
    this.entries.set(seat, next);
    const event: TurnBoundaryEvent = {
      seat,
      ...(next.sessionId ? { sessionId: next.sessionId } : {}),
      configVersionChanged: changed,
      ...(prev?.configVersion !== undefined ? { prevConfigVersion: prev.configVersion } : {}),
      ...(next.configVersion !== undefined ? { nextConfigVersion: next.configVersion } : {}),
      profileRefreshed: refreshed,
      turnBoundaryAt: at,
    };
    this.fireHooks(event);
    return event;
  }

  private fireHooks(event: TurnBoundaryEvent): void {
    if (!event.sessionId) return;
    const set = this.hooks.get(event.sessionId);
    if (!set) return;
    for (const cb of set) {
      try {
        cb(event);
      } catch (err) {
        // 钩子失败 warn 留痕（定形卷 §五·会话主链不受染）——消息面零密值（event 全非密面）。
        console.warn(`[seat-session-store] turn-boundary hook error (session=${event.sessionId} seat=${event.seat}):`, err instanceof Error ? err.message : err);
      }
    }
  }
}
