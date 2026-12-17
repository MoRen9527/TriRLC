// ── DEM-041 批 1·双写 Sink 组合（sessions.db 既有面+jsonl 新面同点并行）──
// 认裁②承: 双写实形=候选 a——jsonl 新面+激活 sessions.db 并行（「既有」=代码面既有·
//   数据面随试跑席首会话激活——观察项 a: 首会话后落位首验）。
// 接线形: SessionSink 三方法桥（app.ts heartbeatRunner/cronEngine 两装配点同构）——
//   makeDualSink 包既有 sqlite sink+jsonl writer——同调用点双落（一致性时序锚=批 1 验收锚④）。
// 开关门: resolveDualWriteGate+seatAllowed（writer.ts·off=完全旁路零行为——回滚通道）。
// 失败面: jsonl 写失败不阻 sqlite 主链（writer 内 swallow+onWriteError——非关键路径面）。
import type { SessionJsonlWriter } from './writer.js';
import { messagesToEvents, resolveDualWriteGate, seatAllowed, type DualWriteGate, type SinkMessageRecord } from './writer.js';

/** SessionSink 三方法桥形（app.ts 装配点同构最小面·透传惯形照原桥 as 形）。 */
export interface SessionSinkLike {
  createSession(s: unknown): void;
  saveMessages(id: string, msgs: SinkMessageRecord[]): void;
  updateSessionStatus(id: string, status: string): void;
}

export interface DualSinkOptions {
  /** 试跑席名（DEM041_JSONL_SEATS 过滤键·headless/cron 面传席名·缺省 undefined）。 */
  seat?: string;
  /** gate 注入（测试形·缺省 env 解析）。 */
  gate?: DualWriteGate;
}

/**
 * 双写组合: 返回与既有 sink 同形的桥——createSession/saveMessages/updateSessionStatus
 * 先走 sqlite（原序原语义）·再按 gate 落 jsonl（jsonl 面零改 sqlite 语义零触）。
 * off/席位不过滤=纯透传（零行为变化——回滚通道=env off 即回到批前形态）。
 */
export function makeDualSink(
  sqliteSink: SessionSinkLike,
  jsonl: SessionJsonlWriter | null,
  opts: DualSinkOptions = {},
): SessionSinkLike {
  const gate = opts.gate ?? resolveDualWriteGate();
  const active = jsonl !== null && seatAllowed(gate, opts.seat);
  if (!active) return sqliteSink; // 旁路形: 零包装零行为变化
  return {
    createSession(s) {
      (sqliteSink.createSession as (x: unknown) => void)(s);
      // session-store 现役形=createSession({id, model, systemPrompt, cwd})——id 键优先（agent-runner L100 实锚）
      const rec = s as { id?: string; sessionId?: string; model?: string; cwd?: string };
      const sessionId = String(rec.id ?? rec.sessionId ?? '');
      jsonl!.append({
        type: 'session_meta', sessionId, ts: new Date().toISOString(), kind: 'created',
        model: String(rec.model ?? ''), cwd: String(rec.cwd ?? ''),
      });
    },
    saveMessages(id, msgs) {
      (sqliteSink.saveMessages as (x: string, y: unknown) => void)(id, msgs);
      // 同源投影: sessions.db 行↔jsonl 事件共用 messagesToEvents 产形（验收锚①逐字段等值对照正身）
      for (const ev of messagesToEvents(id, msgs)) jsonl!.append(ev);
    },
    updateSessionStatus(id, status) {
      (sqliteSink.updateSessionStatus as (x: string, y: string) => void)(id, status);
      jsonl!.append({ type: 'session_meta', sessionId: id, ts: new Date().toISOString(), kind: 'status', status });
    },
  };
}
