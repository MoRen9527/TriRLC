// ── Seat Contract 正形（DEM-055 批 1 P1.1·工单 APPROVE 2026-12-24）──
// 席进程（chat-headless CLI）↔ 域 daemon（SeatSessions）双向帧合同：
//   上行（CLI stdout → daemon）：system:init / assistant / stream_event / tool_call /
//     tool_result / result —— handleProtocolLine 现役六族升格正形（行为零变·schema 化）。
//   下行（daemon stdin → CLI）：user（turn envelope）/ control_request:interrupt。
// 版本：SEAT_CONTRACT_VERSION——帧 schema 变更走版本位（谁改谁签·同域配置纪律）。
// 纯 schema/parse/build 面：零 IO 零状态（Sidecar/日志/SSE fanout 仍归 seat-sessions）。

/** seat contract 帧合同版本（semver·帧族/必填字段变更须 bump）。1.1.0：user 帧增可选 message_id（P1.2 journal 全链）。 */
export const SEAT_CONTRACT_VERSION = '1.1.0';

// ── 上行帧（CLI → daemon）─────────────────────────────────────────────

export interface SeatInitFrame {
  type: 'system';
  subtype: 'init';
  session_id: string;
  model?: string;
  cwd?: string;
  tools?: string[];
}

export interface SeatAssistantFrame {
  type: 'assistant';
  message: { role: 'assistant'; content: string };
  session_id?: string;
  uuid?: string;
}

export interface SeatStreamEventFrame {
  type: 'stream_event';
  delta: string;
  turn?: number;
}

export interface SeatToolCallFrame {
  type: 'tool_call';
  name: string;
  arguments?: string;
  turn?: number;
}

export interface SeatToolResultFrame {
  type: 'tool_result';
  is_error?: boolean;
  content?: string;
  turn?: number;
}

export interface SeatResultFrame {
  type: 'result';
  subtype?: string;
  is_error?: boolean;
  num_turns?: number;
  result?: string;
  error?: string;
  session_id?: string;
  uuid?: string;
}

export type SeatUpstreamFrame =
  | SeatInitFrame
  | SeatAssistantFrame
  | SeatStreamEventFrame
  | SeatToolCallFrame
  | SeatToolResultFrame
  | SeatResultFrame;

// ── 下行帧（daemon → CLI）─────────────────────────────────────────────

export interface SeatUserEnvelopeFrame {
  type: 'user';
  message: { role: 'user'; content: string };
  session_id: string;
  parent_tool_use_id: null;
  /** P1.2（1.1.0 增）：投递帧 id——journal 全链对表键（幂等双投抑制+审计）。 */
  message_id?: string;
}

export interface SeatInterruptFrame {
  type: 'control_request';
  request_id: string;
  request: { subtype: 'interrupt' };
}

export type SeatDownstreamFrame = SeatUserEnvelopeFrame | SeatInterruptFrame;

export type SeatContractFrame = SeatUpstreamFrame | SeatDownstreamFrame;

// ── 解析（上行）────────────────────────────────────────────────────────

export type SeatFrameParseResult =
  | { ok: true; frame: SeatUpstreamFrame }
  | { ok: false; reason: 'empty' | 'invalid_json' | 'unknown_type' | 'schema_mismatch'; detail?: string };

/** 上行协议行解析（fail-closed：不认识的帧=显式 reason·不静默吞）。 */
export function parseSeatUpstreamFrame(line: string): SeatFrameParseResult {
  const t = line.trim();
  if (!t) return { ok: false, reason: 'empty' };
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(t) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  if (!obj || typeof obj !== 'object' || typeof obj.type !== 'string') {
    return { ok: false, reason: 'unknown_type', detail: 'missing type field' };
  }
  const type = obj.type;
  if (type === 'system') {
    if (obj.subtype !== 'init' || typeof obj.session_id !== 'string' || !obj.session_id) {
      return { ok: false, reason: 'schema_mismatch', detail: 'system frame requires subtype=init + non-empty session_id' };
    }
    const frame: SeatInitFrame = { type: 'system', subtype: 'init', session_id: obj.session_id };
    if (typeof obj.model === 'string') frame.model = obj.model;
    if (typeof obj.cwd === 'string') frame.cwd = obj.cwd;
    if (Array.isArray(obj.tools)) frame.tools = obj.tools.filter((x): x is string => typeof x === 'string');
    return { ok: true, frame };
  }
  if (type === 'assistant') {
    const msg = obj.message as { content?: unknown } | undefined;
    if (!msg || typeof msg.content !== 'string') {
      return { ok: false, reason: 'schema_mismatch', detail: 'assistant frame requires message.content string' };
    }
    const frame: SeatAssistantFrame = { type: 'assistant', message: { role: 'assistant', content: msg.content } };
    if (typeof obj.session_id === 'string') frame.session_id = obj.session_id;
    if (typeof obj.uuid === 'string') frame.uuid = obj.uuid;
    return { ok: true, frame };
  }
  if (type === 'stream_event') {
    if (typeof obj.delta !== 'string') {
      return { ok: false, reason: 'schema_mismatch', detail: 'stream_event requires delta string' };
    }
    const frame: SeatStreamEventFrame = { type: 'stream_event', delta: obj.delta };
    if (typeof obj.turn === 'number') frame.turn = obj.turn;
    return { ok: true, frame };
  }
  if (type === 'tool_call') {
    if (typeof obj.name !== 'string') {
      return { ok: false, reason: 'schema_mismatch', detail: 'tool_call requires name string' };
    }
    const frame: SeatToolCallFrame = { type: 'tool_call', name: obj.name };
    if (typeof obj.arguments === 'string') frame.arguments = obj.arguments;
    if (typeof obj.turn === 'number') frame.turn = obj.turn;
    return { ok: true, frame };
  }
  if (type === 'tool_result') {
    const frame: SeatToolResultFrame = { type: 'tool_result', is_error: obj.is_error === true };
    if (typeof obj.content === 'string') frame.content = obj.content;
    if (typeof obj.turn === 'number') frame.turn = obj.turn;
    return { ok: true, frame };
  }
  if (type === 'result') {
    const frame: SeatResultFrame = { type: 'result', is_error: obj.is_error === true };
    if (typeof obj.subtype === 'string') frame.subtype = obj.subtype;
    if (typeof obj.num_turns === 'number') frame.num_turns = obj.num_turns;
    if (typeof obj.result === 'string') frame.result = obj.result;
    if (typeof obj.error === 'string') frame.error = obj.error;
    if (typeof obj.session_id === 'string') frame.session_id = obj.session_id;
    if (typeof obj.uuid === 'string') frame.uuid = obj.uuid;
    return { ok: true, frame };
  }
  return { ok: false, reason: 'unknown_type', detail: `unrecognized frame type: ${String(type)}` };
}

// ── 构造（下行）────────────────────────────────────────────────────────

/** 构造 user turn envelope（deliverSeat 下行·字节形由调用方 stdin.write(Buffer.from(...,'utf-8'))）。 */
export function buildUserEnvelope(content: string, sessionId: string, messageId?: string): string {
  const frame: SeatUserEnvelopeFrame = {
    type: 'user',
    message: { role: 'user', content },
    session_id: sessionId,
    parent_tool_use_id: null,
  };
  if (messageId) frame.message_id = messageId;
  return JSON.stringify(frame) + '\n';
}

/** 构造 interrupt 帧（onTurnTimeout 下行）。 */
export function buildInterruptEnvelope(requestId: string): string {
  const frame: SeatInterruptFrame = {
    type: 'control_request',
    request_id: requestId,
    request: { subtype: 'interrupt' },
  };
  return JSON.stringify(frame) + '\n';
}
