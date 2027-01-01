// 工④ wss 建连工厂白盒（undici 显式 dispatcher·A 案最后一块·CTO 主案 APPROVE 2027-01-02）
// 覆盖: ws:// 隧道面照役零动/wss+CA=undici 面（ca 透传断言）/CA 载入败 fail-closed/零配错信可读化/tui 接线词面。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { Agent } from 'undici';
import { createMeetingWebSocket, WssCaLoadError } from '../src/cli/thc-meeting.js';

const here = dirname(fileURLToPath(import.meta.url));

test('WS1 ws:// 隧道面照役零动：内建 WebSocket 构造成功（零 undici 分支）', () => {
  const ws = createMeetingWebSocket('ws://127.0.0.1:1/v1/council/ws?caller=tui');
  assert.ok(ws, '构造成功');
  assert.equal(typeof ws.close, 'function');
  try { ws.close(); } catch { /* 未连照守 */ }
});

test('WS2 wss+CA：caReader 读取+dispatcherFactory 收到 caPem 透传（undici 面构造成功）', () => {
  let readPath = '';
  let gotCa = '';
  const ws = createMeetingWebSocket(
    'wss://39.108.232.105:8709/v1/council/ws?caller=tui',
    { caPath: '/fake/wss-cert.pem' },
    {
      caReader: (p) => { readPath = p; return '-----BEGIN CERT-----MOCK-----END CERT-----'; },
      dispatcherFactory: (caPem) => { gotCa = caPem; return new Agent(); },
    },
  );
  assert.equal(readPath, '/fake/wss-cert.pem', 'caReader 收路径');
  assert.ok(gotCa.includes('BEGIN CERT'), 'dispatcherFactory 收 caPem 透传');
  assert.ok(ws, 'undici 面构造成功');
  try { ws.close(); } catch { /* 未连照守 */ }
});

test('WS3 CA 载入败=WssCaLoadError throw（fail-closed 显性化·name 可识别）', () => {
  assert.throws(
    () => createMeetingWebSocket('wss://x/v1/council/ws', { caPath: join(here, 'no-such-ca.pem') }),
    (e: unknown) => e instanceof WssCaLoadError && e.name === 'WssCaLoadError' && /no-such-ca/.test(e.message),
    '真 readFileSync 面 ENOENT→显式错',
  );
});

test('WS4 wss 零 CA 配=内建默认链照真+错信可读化一次性提示', () => {
  const errSpy: string[] = [];
  const orig = console.error;
  console.error = (...a: unknown[]) => { errSpy.push(String(a[0])); };
  try {
    const ws = createMeetingWebSocket('wss://x/v1/council/ws');
    assert.ok(ws, '内建形构造成功（零配照真）');
    try { ws.close(); } catch { /* 未连照守 */ }
    assert.ok(errSpy.some((s) => s.includes('THC_TUI_WSS_CA 未设')), '错信可读化提示');
    const ws2 = createMeetingWebSocket('wss://x/v1/council/ws');
    try { ws2.close(); } catch { /* 未连照守 */ }
    assert.equal(errSpy.filter((s) => s.includes('THC_TUI_WSS_CA 未设')).length, 1, '一次性 flag 防刷屏');
  } finally {
    console.error = orig;
  }
});

test('WS5 tui 接线词面守恒：createMeetingWebSocket 单点替换+CA_LOAD_FAILED 停腿形（TT-W1 族）', () => {
  const src = readFileSync(join(here, '..', 'src', 'cli', 'thc-meeting-tui.ts'), 'utf8');
  assert.ok(src.includes('createMeetingWebSocket(tuiWsUrl, { caPath: process.env.THC_TUI_WSS_CA })'), '建连单点工厂接线');
  assert.ok(!src.includes('ws = new WebSocket(tuiWsUrl)'), '旧直构词面全摘');
  assert.ok(src.includes('WssCaLoadError'), 'CA 败停腿分支在');
  assert.ok(src.includes('CA_LOAD_FAILED'), '停腿态词面在');
});
