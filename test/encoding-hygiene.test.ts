// ── RLC 消息编码双点修（CTO 2026-12-23·「你好」全链字节级对照）──
// 背景：新机现象「你好」存为「浣犲ソ」形（UTF-8 字节被 GBK/CP936 解读）。
// 本测试钉死三面：
//   A. daemon→席位 stdin envelope 字节形（UTF-8 直写·读回无损）
//   B. 落盘面显式 utf-8 roundtrip（含中文 JSON 落盘→读回对照）
//   C. mojibake 产点指纹锚（TextDecoder('gbk') 解 UTF-8 字节 = 「浣犲ソ」——
//      识别面用：任何载体再出现此形态即可判定读取链存在 GBK 解码，非写面）
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'path';

const HELLO = '你好';
const HELLO_UTF8_HEX = 'e4bda0e5a5bd';
const MOJIBAKE = '浣犲ソ';

describe('encoding hygiene · 「你好」全链字节级对照（CTO 2026-12-23 双点修验收锚）', () => {
  it('A. stdin envelope 字节形：UTF-8 直写→行解回→JSON.parse 无损', () => {
    // 模拟 seat-sessions.ts deliverSeat 的 envelope 构造 + stdin.write(Buffer.from(envelope,'utf-8'))
    const envelope = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: HELLO },
      session_id: 'sess_x',
      parent_tool_use_id: null,
    }) + '\n';
    const written = Buffer.from(envelope, 'utf-8');

    // 模拟 CLI 侧 readline（StringDecoder utf8）按行收→JSON.parse
    const lines = written.toString('utf-8').split('\n').filter(Boolean);
    assert.equal(lines.length, 1);
    const parsed = JSON.parse(lines[0]) as { message: { content: string } };
    assert.equal(parsed.message.content, HELLO);
    // 字节断言：写出的 content 字节=干净 UTF-8（禁「浣犲ソ」形）
    const contentBytes = Buffer.from(JSON.parse(lines[0]).message.content, 'utf-8').toString('hex');
    assert.equal(contentBytes, HELLO_UTF8_HEX);
    assert.ok(!written.toString('utf-8').includes(MOJIBAKE));
  });

  it('B. 落盘面显式 utf-8 roundtrip：含中文 JSON 落盘→读回对照', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trirlc-enc-test-'));
    try {
      const p = join(dir, 'roster.json');
      const doc = { version: 1, description: 'R 本地域 14 席名册（trirlc chat 常驻形·M4.5）', note: HELLO };
      writeFileSync(p, JSON.stringify(doc, null, 2) + '\n', 'utf-8');
      const back = JSON.parse(readFileSync(p, 'utf-8'));
      assert.equal(back.note, HELLO);
      assert.equal(back.description.includes('席名册'), true);
      // 盘上字节=干净 UTF-8
      const raw = readFileSync(p).toString('hex');
      assert.ok(raw.includes(HELLO_UTF8_HEX));
      assert.ok(!readFileSync(p, 'utf-8').includes(MOJIBAKE));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('C. mojibake 产点指纹锚：GBK 解码器解 UTF-8 字节=「浣犲ソ」（识别面）', () => {
    // 实锚（2026-12-23 本机勘定）：『浣犲ソ』唯一产地=读取链的 GBK 解码
    // （PS5.1 Get-Content 无 -Encoding 读 UTF-8 无 BOM 文件同形）。node 写面无此路径。
    const decoded = new TextDecoder('gbk').decode(Buffer.from(HELLO, 'utf-8'));
    assert.equal(decoded, MOJIBAKE);
    // 反向自证：干净 UTF-8 字节经 utf-8 解码恒为「你好」
    assert.equal(Buffer.from(HELLO_UTF8_HEX, 'hex').toString('utf-8'), HELLO);
  });

  it('D. GBK 解读产物可被精确识别（浣犲ソ 的 UTF-8 字节≠你好 的 UTF-8 字节）', () => {
    assert.notEqual(Buffer.from(MOJIBAKE, 'utf-8').toString('hex'), HELLO_UTF8_HEX);
    assert.equal(Buffer.from(MOJIBAKE, 'utf-8').length, 9); // 3 字 × 3 字节
    assert.equal(Buffer.from(HELLO, 'utf-8').length, 6);    // 2 字 × 3 字节
  });
});
