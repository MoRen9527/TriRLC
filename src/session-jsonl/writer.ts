// ── DEM-041 批 1·会话 jsonl 真源写入面（SessionJsonlWriter）──
// 认裁基（CTO gate 认裁卷 e6c27fdb6 四项）:
//   ①对照物=sessions.db（session-store·全量 flush 形）——v2.db 零会话内容不参与
//   ②双写实形=候选 a: jsonl 新面+激活 sessions.db 并行（dsh 不采·单写不采）
//   ③建面源头=daemon 会话流直写（agent-loop 事件点流式 append·真源自产自写与 CC 同构
//     ·dsh=格式对表参照面非数据源·「对齐」=格式对齐非数据镜像）
//   ④一致性时序锚=loop 毕 flush 完成点（sessions.db saveMessages 全量点=对表点）
// 格式基准（T1 卷四条·格式基准卷 5ec687364）:
//   行形=JSON Lines append-only 一行一 typed SessionLogEvent；
//   压缩形=在役裸 jsonl（zstd=归档面·归档 v2 批 4 联动）；
//   分桶=<dataDir>/session-logs/<project-slug>/<sessionId>.jsonl（CC ~/.claude/projects 同构映射形）；
//   事件族=T1 首批六族（session_meta/turn/user/assistant/tool_use/tool_result——
//   TriRLC 现役会话内容映射裁形·persistence-schema.json 逐节点深对表候专项窗·AST hash 形解析独立面如实注）。
// 开关形（兜底三律）: DEM041_JSONL_ENABLE 缺省 off=完全旁路（回滚通道）+DEM041_JSONL_SEATS
//   席位过滤（试跑席单列·空=全部启用面）——env 显式配置优先·代码缺省不覆盖。
// D-46: 零 console；写入失败不阻主链（会话日志面非关键路径——swallow+debug 注入观察面）。
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** typed 事件族（T1 首批六族·TriRLC 会话内容映射裁形）。 */
export type SessionLogEvent =
  | { type: 'session_meta'; sessionId: string; ts: string; kind: 'created'; model: string; cwd: string }
  | { type: 'session_meta'; sessionId: string; ts: string; kind: 'status'; status: string }
  | { type: 'turn'; sessionId: string; ts: string; turnIndex: number }
  | { type: 'user'; sessionId: string; ts: string; seq: number; content: string }
  | { type: 'assistant'; sessionId: string; ts: string; seq: number; content: string; reasoning?: string }
  | { type: 'tool_use'; sessionId: string; ts: string; seq: number; name: string; input: string }
  | { type: 'tool_result'; sessionId: string; ts: string; seq: number; toolCallId: string; content: string };

export interface SessionJsonlWriterOptions {
  /** jsonl 根目录（缺省 <dataDir>/session-logs）。 */
  root?: string;
  /** project-slug（分桶一级·T1 格式四条③ CC 同构——缺省 daemon cwd 派生单值）。 */
  slug?: string;
  /** 写失败观察面（D-46: 只记路径与错误类型·零内容面）。 */
  onWriteError?: (err: unknown, filePath: string) => void;
  /** ts 来源注入（测试形·缺省 Date.now→ISO）。 */
  now?: () => string;
}

export function projectSlugFromCwd(cwd: string): string {
  // CC 同构 slug 派生: 路径分隔与特殊字符→'-'（D--Code-ai-TriRLC 形）。
  return cwd.replace(/[^A-Za-z0-9]/g, '-');
}

export class SessionJsonlWriter {
  private readonly root: string;
  private readonly slug: string;
  private readonly onWriteError: (err: unknown, filePath: string) => void;
  private readonly now: () => string;
  /** 已确保存在的目录集（进程内 memo·防重复 mkdir）。 */
  private readonly ensuredDirs = new Set<string>();

  constructor(opts: SessionJsonlWriterOptions = {}) {
    this.root = opts.root ?? join(process.env.TRILC_DATA_DIR ?? '.trirlc', 'session-logs');
    this.slug = opts.slug ?? projectSlugFromCwd(process.cwd());
    this.onWriteError = opts.onWriteError ?? (() => {});
    this.now = opts.now ?? (() => new Date().toISOString());
  }

  private dirFor(): string {
    return join(this.root, this.slug);
  }

  /** 事件流 append（一行一 JSON·文件按需建/目录按需建·同步面——单席低频批 1 量级）。 */
  append(ev: SessionLogEvent): void {
    const sessionId = ev.sessionId;
    const dir = this.dirFor();
    const filePath = join(dir, `${sessionId}.jsonl`);
    try {
      if (!this.ensuredDirs.has(dir)) {
        mkdirSync(dir, { recursive: true });
        this.ensuredDirs.add(dir);
      }
      appendFileSync(filePath, JSON.stringify(ev) + '\n', 'utf-8');
    } catch (err) {
      this.onWriteError(err, filePath); // 不阻主链（会话日志面非关键路径）
    }
  }

  /** 会话文件路径（对表/验收锚消费面·<root>/<slug>/<sessionId>.jsonl）。 */
  filePathFor(sessionId: string): string {
    return join(this.dirFor(), `${sessionId}.jsonl`);
  }
}

// ── 消息→事件映射（sessions.db saveMessages 同源投影·双写一致性面）──

/** session-store SessionMessageRecord 判别投影（src/session-store/types 同构语义·最小面）。 */
export interface SinkMessageRecord {
  role: string;
  content?: string | null;
  tool_calls?: string | null;
  tool_call_id?: string | null;
  reasoning_content?: string | null;
  [k: string]: unknown;
}

/**
 * saveMessages 消息数组→typed 事件数组（与 sessions.db 同源同序投影——双写一致性断言的
 * 投影正身：sqlite 行↔jsonl 事件逐字段等值对照共用本函数产形）。
 * role 判别: user→user / assistant→assistant（含 reasoning） / tool 消息带 tool_calls→tool_use /
 *   带 tool_call_id→tool_result / 其余→不落事件（如实跳过·零伪造）。
 */
export function messagesToEvents(sessionId: string, msgs: SinkMessageRecord[], now: () => string = () => new Date().toISOString()): SessionLogEvent[] {
  const ts = now();
  const out: SessionLogEvent[] = [];
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const seq = i;
    const content = typeof m.content === 'string' ? m.content : '';
    // 判别序: 载荷字段优先于 role（DeepSeek 形 assistant+tool_calls=工具调用消息→tool_use）
    if (typeof m.tool_calls === 'string' && m.tool_calls !== '') {
      out.push({ type: 'tool_use', sessionId, ts, seq, name: 'tool_call', input: m.tool_calls });
    } else if (typeof m.tool_call_id === 'string' && m.tool_call_id !== '') {
      out.push({ type: 'tool_result', sessionId, ts, seq, toolCallId: m.tool_call_id, content });
    } else if (m.role === 'user') {
      out.push({ type: 'user', sessionId, ts, seq, content });
    } else if (m.role === 'assistant') {
      const ev: SessionLogEvent = { type: 'assistant', sessionId, ts, seq, content };
      if (typeof m.reasoning_content === 'string' && m.reasoning_content !== '') {
        (ev as { reasoning?: string }).reasoning = m.reasoning_content;
      }
      out.push(ev);
    }
    // 其余 role→不落事件（如实跳过·零伪造）
  }
  return out;
}

// ── 开关形（兜底三律·env 显式优先）──

export interface DualWriteGate {
  enabled: boolean;
  seats: string[] | null; // null=全部启用面（未配置=不过滤）
}

/** env 解析: DEM041_JSONL_ENABLE=1 开 / 缺省 off；DEM041_JSONL_SEATS=逗号分隔席名（试跑席单列）。 */
export function resolveDualWriteGate(env: NodeJS.ProcessEnv = process.env): DualWriteGate {
  const enabled = env.DEM041_JSONL_ENABLE === '1';
  const raw = env.DEM041_JSONL_SEATS;
  const seats = raw !== undefined && raw.trim() !== '' && raw.trim().toLowerCase() !== 'null'
    ? raw.split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  return { enabled, seats };
}

/** 席位门: 未配置 seats=全部启用面过；配置=名单内过。 */
export function seatAllowed(gate: DualWriteGate, seat: string | undefined): boolean {
  if (!gate.enabled) return false;
  if (gate.seats === null) return true;
  if (seat === undefined) return false; // 配置了名单=无席名不落（过滤语义从严）
  return gate.seats.includes(seat);
}
