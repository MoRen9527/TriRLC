// ── daemon 常驻席 attach WebSocket 窄面（loopback·token 首帧鉴权）──
// TUI 是渲染/输入前端；本模块只扇出 SeatSessionManager 事件与回填，不持有/复制会话。
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import type { SeatSessionManager, SeatStreamEvent } from '../orchestration/seat-sessions.js';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_CLIENT_FRAME = 64 * 1024;
const AUTH_TIMEOUT_MS = 5_000;

export function seatAttachPath(url: string | undefined): string | null {
  const match = url?.match(/^\/internal\/v1\/seats\/([^/?]+)\/attach(?:\?.*)?$/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function wsAcceptKey(key: string): string {
  return createHash('sha1').update(key + WS_GUID).digest('base64');
}

function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  if (aa.length !== bb.length) { timingSafeEqual(aa, aa); return false; }
  return timingSafeEqual(aa, bb);
}

function encodeFrame(opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  let header: Buffer;
  if (payload.length < 126) {
    header = Buffer.alloc(2);
    header[1] = payload.length;
  } else if (payload.length <= 0xffff) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, payload]);
}

function sendJson(socket: Duplex, value: unknown): void {
  socket.write(encodeFrame(0x1, Buffer.from(JSON.stringify(value), 'utf-8')));
}

interface DecodedFrame { fin: boolean; opcode: number; payload: Buffer }
interface DecodeResult { frames: DecodedFrame[]; rest: Buffer; fatal?: string }

export function decodeClientFrames(input: Buffer): DecodeResult {
  const frames: DecodedFrame[] = [];
  let rest = input;
  for (;;) {
    if (rest.length < 2) return { frames, rest };
    const fin = (rest[0]! & 0x80) !== 0;
    const opcode = rest[0]! & 0x0f;
    const masked = (rest[1]! & 0x80) !== 0;
    let length = rest[1]! & 0x7f;
    let offset = 2;
    if (length === 126) {
      if (rest.length < 4) return { frames, rest };
      length = rest.readUInt16BE(2); offset = 4;
    } else if (length === 127) {
      if (rest.length < 10) return { frames, rest };
      const big = rest.readBigUInt64BE(2);
      if (big > BigInt(MAX_CLIENT_FRAME)) return { frames, rest: Buffer.alloc(0), fatal: 'frame too large' };
      length = Number(big); offset = 10;
    }
    if (length > MAX_CLIENT_FRAME) return { frames, rest: Buffer.alloc(0), fatal: 'frame too large' };
    if (!masked) return { frames, rest: Buffer.alloc(0), fatal: 'client frame must be masked' };
    if (rest.length < offset + 4 + length) return { frames, rest };
    const mask = rest.subarray(offset, offset + 4); offset += 4;
    const payload = Buffer.from(rest.subarray(offset, offset + length));
    for (let i = 0; i < payload.length; i++) payload[i] = payload[i]! ^ mask[i & 3]!;
    frames.push({ fin, opcode, payload });
    rest = rest.subarray(offset + length);
  }
}

export interface SeatAttachRegistration {
  closeAll: () => void;
}

export function registerSeatAttachServer(
  server: Server,
  deps: { manager: SeatSessionManager; getToken: () => string | undefined },
): SeatAttachRegistration {
  const sockets = new Set<Duplex>();
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const seat = seatAttachPath(req.url);
    if (!seat) { socket.destroy(); return; }
    const key = req.headers['sec-websocket-key'];
    if (req.method !== 'GET' || typeof key !== 'string' || !key.trim()) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    sockets.add(socket);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\nConnection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${wsAcceptKey(key)}\r\n\r\n`,
    );
    let buffer: Buffer = Buffer.alloc(0);
    let authenticated = false;
    let ready = false;
    let closed = false;
    let unsubscribe: (() => void) | null = null;
    const pending: SeatStreamEvent[] = [];
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearTimeout(authTimer);
      try { unsubscribe?.(); } catch { /* best-effort */ }
      sockets.delete(socket);
    };
    const closeWs = (code: number, reason: string) => {
      if (closed) return;
      const body = Buffer.alloc(2 + Buffer.byteLength(reason));
      body.writeUInt16BE(code, 0);
      body.write(reason, 2);
      try { socket.write(encodeFrame(0x8, body)); } catch { /* gone */ }
      cleanup();
      socket.end();
    };
    const emit = (event: SeatStreamEvent) => {
      if (closed) return;
      if (!ready) { pending.push(event); return; }
      try { sendJson(socket, event); } catch { cleanup(); }
    };
    const attach = () => {
      // 冷启动修(b)：席 stopped=先懒拉起再 attach（照 deliver 懒拉起同构）——冷 daemon
      // 场景（重启后全席 stopped）attach 合法，不再 4004 必回退自起。
      let running = deps.manager.state().find((item) => item.seat === seat && item.status === 'running');
      if (!running) {
        try {
          deps.manager.ignite(seat);
          running = deps.manager.state().find((item) => item.seat === seat && item.status === 'running');
        } catch (error) {
          closeWs(4004, `seat ignite failed: ${error instanceof Error ? error.message.slice(0, 60) : 'unknown'}`);
          return;
        }
        if (!running) { closeWs(4004, 'seat not running after ignite'); return; }
      }
      try {
        unsubscribe = deps.manager.subscribe(seat, emit);
        const history = deps.manager.transcript(seat, 200);
        sendJson(socket, {
          type: 'attached', origin: 'system', seat,
          sessionId: history.sessionId ?? running.sessionId,
          messages: history.messages,
        });
        ready = true;
        for (const event of pending.splice(0)) emit(event);
      } catch (error) {
        closeWs(4004, error instanceof Error ? error.message.slice(0, 80) : 'attach failed');
      }
    };
    const consume = (frame: DecodedFrame) => {
      if (closed || !frame.fin) { closeWs(1003, 'fragmented client frames unsupported'); return; }
      if (frame.opcode === 0x8) { closeWs(1000, ''); return; }
      if (frame.opcode === 0x9) { socket.write(encodeFrame(0xA, frame.payload)); return; }
      if (frame.opcode !== 0x1) return;
      if (authenticated) return; // 输入走 HTTP deliver；WS 仅鉴权+订阅。
      let message: { type?: unknown; token?: unknown };
      try { message = JSON.parse(frame.payload.toString('utf-8')); } catch { closeWs(4000, 'invalid auth frame'); return; }
      const expected = deps.getToken();
      if (!expected) { closeWs(4003, 'internal auth disabled'); return; }
      if (message.type !== 'auth' || typeof message.token !== 'string' || !safeEqual(message.token, expected)) {
        closeWs(4001, 'auth rejected');
        return;
      }
      authenticated = true;
      clearTimeout(authTimer);
      attach();
    };
    const onData = (chunk: Buffer) => {
      if (closed) return;
      buffer = Buffer.concat([buffer, chunk]);
      const decoded = decodeClientFrames(buffer);
      buffer = decoded.rest;
      if (decoded.fatal) { closeWs(1002, decoded.fatal); return; }
      for (const frame of decoded.frames) consume(frame);
    };
    const authTimer = setTimeout(() => closeWs(4000, 'auth timeout'), AUTH_TIMEOUT_MS);
    authTimer.unref();
    socket.on('data', onData);
    socket.on('close', cleanup);
    socket.on('error', cleanup);
    if (head.length > 0) onData(head);
  });
  return {
    closeAll: () => {
      for (const socket of sockets) { try { socket.destroy(); } catch { /* gone */ } }
      sockets.clear();
    },
  };
}
