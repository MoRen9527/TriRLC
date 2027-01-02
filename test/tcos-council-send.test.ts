// ── 0.9.45 tcos-council-send 本地凭据隔离发信 wrapper 白盒（CTO 21:08 裁形·盲点③正解）──
// 覆盖：
//   CS-1 参数解析 + 缺省/纯空白 body 回落 subject 契约 + env TCOS_CALLER_SEAT + 未知参 fail-closed
//   CS-2 白名单防越权冒充 + 双重防路径穿越 ../ + env 白名单覆写
//   CS-3 凭据读取优先级（council-acp-<seat>.env → 短名 → tcos.env TCOS_CALLER_TOKENS[seat]）+ 防串席 + 零 shell 执行
//   CS-4 mock HTTP 200 wire payload（含缺省 body 非空）+ 双头鉴权 + 单行回执（零 token）
//   CS-5 HTTP 401 / 422 / 网络异常（含恶意回显 token 场景）→ D-46 全出口 100% 零 token 泄漏
//   CS-6 构建产物 dist/cli/tcos-council-send.js 真实子进程直跑冒烟（单文件自含零相对 import）

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  parseTcosSendArgs,
  parseEnvFileContent,
  resolveCallerCredentials,
  redactTokenInText,
  runTcosCouncilSend,
  DEFAULT_TCOS_BASE_URL,
} from '../src/cli/tcos-council-send.js';

const here = dirname(fileURLToPath(import.meta.url));

function makeCredDir(files: Record<string, string>): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'tcos-send-cred-'));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, 'utf-8');
  }
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// ── CS-1：参数解析 + 缺省 body 契约 ──

test('CS-1 参数解析：全参数/等号形/env TCOS_CALLER_SEAT/缺省与空白 body 恒回落 subject/未知参 fail-closed', () => {
  // 缺省 body → 回落 subject（严守 server checkStr 必填契约）；顺验 TCOS_COUNCIL_ACP_FEED_SEAT 兜底
  const r1 = parseTcosSendArgs(['--to', 'm-cos', '--subject', '请核对路由'], { TCOS_CALLER_SEAT: 'c-duty-cos' });
  const r1Fallback = parseTcosSendArgs(['--to', 'm-cos', '--subject', '请核对路由'], { TCOS_COUNCIL_ACP_FEED_SEAT: 'c-duty-cos' });
  assert.equal(r1Fallback.ok, true);
  if (r1Fallback.ok) assert.equal(r1Fallback.args.from, 'c-duty-cos', 'TCOS_COUNCIL_ACP_FEED_SEAT 兜底生效');
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.equal(r1.args.from, 'c-duty-cos');
    assert.equal(r1.args.to, 'm-cos');
    assert.equal(r1.args.subject, '请核对路由');
    assert.equal(r1.args.body, '请核对路由', '缺省 body 回落 subject 保必填契约');
    assert.equal(r1.args.kind, 'chat', 'kind 缺省 chat');
  }

  // 纯空白 body 同样回落 subject
  const rBlank = parseTcosSendArgs(['--to', 'room', '--subject', '汇报', '--body', '   ', '--from', 'ceo']);
  assert.equal(rBlank.ok, true);
  if (rBlank.ok) assert.equal(rBlank.args.body, '汇报', '纯空白 body 回落 subject');

  // 等号形 + 显式 body + 显式 kind + --from 覆盖 env
  const r2 = parseTcosSendArgs(
    ['--to=room', '--subject=总标题', '--body=完整正文', '--from=m-cos', '--kind=流转'],
    { TCOS_CALLER_SEAT: 'c-duty-cos' },
  );
  assert.equal(r2.ok, true);
  if (r2.ok) {
    assert.equal(r2.args.from, 'm-cos', '--from 优先于 env');
    assert.equal(r2.args.body, '完整正文');
    assert.equal(r2.args.kind, '流转');
  }

  // --help
  const rHelp = parseTcosSendArgs(['--help']);
  assert.equal(rHelp.ok, true);
  if (rHelp.ok) assert.equal(rHelp.args.help, true);

  // 缺参 / 未知参 fail-closed
  assert.equal(parseTcosSendArgs([], {}).ok, false);
  assert.equal(parseTcosSendArgs(['--to', 'room'], {}).ok, false, '缺 --from 与 TCOS_CALLER_SEAT 拒');
  assert.equal(parseTcosSendArgs(['--to', 'room', '--from', 'ceo'], {}).ok, false, '缺 --subject 拒');
  assert.equal(parseTcosSendArgs(['--to', 'room', '--subject', 's', '--from', 'ceo', '--bogus', '1'], {}).ok, false, '未知参拒');
});

// ── CS-2：白名单防越权冒充 + 双重防路径穿越 ──

test('CS-2 防路径穿越 ../ 与白名单防越权冒充（fail-closed）', () => {
  const { dir, cleanup } = makeCredDir({
    'council-acp-c-duty-cos.env': 'THC_TCOS_TOKEN=tok-cos-1\n',
    'council-acp-c-duty-coo.env': 'THC_TCOS_TOKEN=tok-coo-1\n',
  });
  try {
    // 路径穿越全形态在 parse 层与 credential 层双重拒绝
    for (const bad of ['../etc/passwd', '../../secret', 'foo/bar', 'a\\b', 'ceo/../coo', 'CEO', 'a b', '']) {
      assert.equal(parseTcosSendArgs(['--to', 'room', '--subject', 's', '--from', bad], {}).ok, false, `parse 拒非法席名: ${bad}`);
      assert.throws(() => resolveCallerCredentials(bad, { credentialDir: dir, env: {} }), /invalid_caller_seat/, `cred 拒非法席名: ${bad}`);
    }
    // --to 同样防路径穿越
    assert.equal(parseTcosSendArgs(['--to', '../bad', '--subject', 's', '--from', 'ceo'], {}).ok, false);

    // 非白名单席位（防越权冒充）
    assert.throws(
      () => resolveCallerCredentials('attacker', { credentialDir: dir, env: {} }),
      /caller_not_allowed/,
      '未知席位拒',
    );
    assert.throws(
      () => resolveCallerCredentials('root', { credentialDir: dir, env: {} }),
      /caller_not_allowed/,
      'root 越权冒充拒',
    );

    // env TCOS_COUNCIL_SEND_ALLOWED_SEATS 缩小白名单时，未入列席亦拒
    assert.throws(
      () => resolveCallerCredentials('c-duty-coo', {
        credentialDir: dir,
        env: { TCOS_COUNCIL_SEND_ALLOWED_SEATS: 'c-duty-cos' },
      }),
      /caller_not_allowed/,
      '自定义白名单外席位拒',
    );
    const okCred = resolveCallerCredentials('c-duty-cos', {
      credentialDir: dir,
      env: { TCOS_COUNCIL_SEND_ALLOWED_SEATS: 'c-duty-cos' },
    });
    assert.equal(okCred.token, 'tok-cos-1');
  } finally {
    cleanup();
  }
});

// ── CS-3：凭据读取优先级 + 防串席 + 零 shell 执行 ──

test('CS-3 凭据读取：council-acp-<seat>.env 优先 → c-duty 短名兼容 → tcos.env 专属键兜底（防串席+零 shell 执行）', () => {
  const pwnMarker = join(tmpdir(), `tcos-send-pwn-${Date.now()}`);
  const { dir, cleanup } = makeCredDir({
    // ① 精确文件名优先（含 shell 注入字符验证零执行）
    'council-acp-m-cos.env': [
      '# comment',
      `export THC_TCOS_TOKEN="tok-mcos-$(touch ${pwnMarker})"`,
      'THC_TOS_BASE_URL=http://127.0.0.1:8708/',
    ].join('\n'),
    // ② 短名兼容（c-duty-cos → council-acp-cos.env）
    'council-acp-cos.env': 'THC_TCOS_TOKEN=tok-duty-cos-short\nTHC_TOS_BASE_URL=http://127.0.0.1:8708\n',
    // ③ tcos.env 仅含 TCOS_CALLER_TOKENS 映射表
    'tcos.env': `TCOS_CALLER_TOKENS={"ceo":"tok-ceo-from-json","m-coo":"tok-coo-only"}\nTHC_TCOS_TOKEN=should-not-be-used-in-tcos-env\n`,
  });
  try {
    const c1 = resolveCallerCredentials('m-cos', { credentialDir: dir, env: {} });
    assert.equal(c1.sourceFile, 'council-acp-m-cos.env');
    assert.equal(c1.token, `tok-mcos-$(touch ${pwnMarker})`);
    assert.equal(existsSync(pwnMarker), false, '纯字符串解析零 shell 执行');
    assert.equal(c1.baseUrl, 'http://127.0.0.1:8708', '尾斜杠归一化');

    const c2 = resolveCallerCredentials('c-duty-cos', { credentialDir: dir, env: {} });
    assert.equal(c2.sourceFile, 'council-acp-cos.env');
    assert.equal(c2.token, 'tok-duty-cos-short');
    assert.equal(c2.baseUrl, 'http://127.0.0.1:8708');

    const c3 = resolveCallerCredentials('ceo', { credentialDir: dir, env: {} });
    assert.equal(c3.sourceFile, 'tcos.env');
    assert.equal(c3.token, 'tok-ceo-from-json', 'tcos.env 严格按 seat 键抽取');
    assert.equal(c3.baseUrl, DEFAULT_TCOS_BASE_URL);

    // m-cto 不在 TCOS_CALLER_TOKENS 中 → 即使 tcos.env 有 THC_TCOS_TOKEN 亦 fail-closed 绝不串席借用！
    assert.throws(
      () => resolveCallerCredentials('m-cto', { credentialDir: dir, env: {} }),
      /credential_not_found/,
      'tcos.env 兜底绝不串席借用其他席 token',
    );

    // 坏 baseUrl 回落默认
    const parsedBad = parseEnvFileContent('THC_TOS_BASE_URL=not-a-url\n');
    assert.ok(parsedBad.THC_TOS_BASE_URL === 'not-a-url');
  } finally {
    cleanup();
  }
});

// ── CS-4：mock HTTP 200 wire payload + 单行回执 + 零 token ──

test('CS-4 mock HTTP 200：wire payload 恒含非空 body + 双头鉴权 + 单行回执零 token', async () => {
  const SECRET = 'tok-ultra-secret-cos-998877';
  const { dir, cleanup } = makeCredDir({
    'council-acp-c-duty-cos.env': `THC_TCOS_TOKEN=${SECRET}\nTHC_TOS_BASE_URL=http://127.0.0.1:8708\n`,
  });
  try {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fetchFn = (async (url: unknown, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          message: { msg_id: 'CV-20270102-99ab', created_at: '2027-01-02T13:10:00+08:00' },
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const res = await runTcosCouncilSend(
      ['--to', 'm-cos', '--subject', '值席例行回报', '--from', 'c-duty-cos'],
      { credentialDir: dir, env: {}, fetchFn },
    );
    assert.equal(res.exitCode, 0);
    assert.equal(res.msgId, 'CV-20270102-99ab');
    assert.equal(res.stderr, '');
    assert.match(res.stdout, /^✓ 已发送→m-cos·#CV-20270102-99ab·\d\d:\d\d$/, '单行回执形照 CTO 裁形');
    assert.ok(!res.stdout.includes(SECRET), 'stdout 零 token');

    // 校验 wire 请求契约
    assert.equal(capturedUrl, 'http://127.0.0.1:8708/v1/council/messages');
    assert.equal(capturedInit?.method, 'POST');
    const hdrs = capturedInit?.headers as Record<string, string>;
    assert.equal(hdrs['x-tos-caller'], 'c-duty-cos');
    assert.equal(hdrs['x-tos-caller-token'], SECRET);
    const sentBody = JSON.parse(String(capturedInit?.body)) as Record<string, unknown>;
    assert.equal(sentBody.from_seat, 'c-duty-cos');
    assert.equal(sentBody.to_seat, 'm-cos');
    assert.equal(sentBody.kind, 'chat');
    assert.equal(sentBody.subject, '值席例行回报');
    assert.equal(sentBody.body, '值席例行回报', '缺省 --body 时 wire body 恒非空回落 subject');
  } finally {
    cleanup();
  }
});

// ── CS-5：HTTP 401 / 422 / 网络错 脱敏 + D-46 零 token 泄漏硬门 ──

test('CS-5 D-46 铁律：HTTP 401 / 422 与网络异常即使回显 token 亦 100% 脱敏零泄漏', async () => {
  const SECRET = 'tok-SUPER-SECRET-DO-NOT-LEAK-776655';
  const { dir, cleanup } = makeCredDir({
    'council-acp-c-duty-coo.env': `THC_TCOS_TOKEN=${SECRET}\n`,
  });
  try {
    // ① 401 且服务端响应故意回显 token 与请求头
    const fetch401 = (async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({
        ok: false,
        error: 'unauthorized_caller',
        message: `bad x-tos-caller-token: ${SECRET} (Bearer ${SECRET})`,
      }),
    }) as unknown as Response) as unknown as typeof fetch;

    const r401 = await runTcosCouncilSend(
      ['--to', 'room', '--subject', '测试', '--from', 'c-duty-coo'],
      { credentialDir: dir, env: {}, fetchFn: fetch401 },
    );
    assert.equal(r401.exitCode, 2);
    assert.equal(r401.stdout, '');
    assert.ok(r401.stderr.includes('HTTP 401') && r401.stderr.includes('unauthorized_caller'));
    assert.ok(!r401.stderr.includes(SECRET), '401 stderr 100% 零 token 泄漏');
    assert.ok(r401.stderr.includes('[REDACTED]'), '401 stderr 脱敏占位在');

    // ② 422
    const fetch422 = (async () => ({
      ok: false,
      status: 422,
      text: async () => JSON.stringify({ ok: false, error: 'invalid_body', message: `token=${SECRET}` }),
    }) as unknown as Response) as unknown as typeof fetch;
    const r422 = await runTcosCouncilSend(
      ['--to', 'room', '--subject', '测试', '--from', 'c-duty-coo'],
      { credentialDir: dir, env: {}, fetchFn: fetch422 },
    );
    assert.equal(r422.exitCode, 2);
    assert.equal(r422.stdout, '');
    assert.ok(r422.stderr.includes('HTTP 422') && !r422.stderr.includes(SECRET), '422 stderr 100% 零 token 泄漏');

    // ③ 网络异常消息携带 token → 仍 100% 脱敏
    const fetchNetErr = (async () => {
      throw new Error(`ECONNREFUSED with THC_TCOS_TOKEN=${SECRET} and Bearer ${SECRET}`);
    }) as unknown as typeof fetch;
    const rNet = await runTcosCouncilSend(
      ['--to', 'room', '--subject', '测试', '--from', 'c-duty-coo'],
      { credentialDir: dir, env: {}, fetchFn: fetchNetErr },
    );
    assert.equal(rNet.exitCode, 1);
    assert.equal(rNet.stdout, '');
    assert.ok(!rNet.stderr.includes(SECRET), '网络异常 stderr 100% 零 token 泄漏');
    assert.ok(rNet.stderr.includes('[REDACTED]'));

    // 独立校验 redactTokenInText
    assert.equal(redactTokenInText(`err ${SECRET} ok`, SECRET), 'err [REDACTED] ok');
  } finally {
    cleanup();
  }
});

// ── CS-6：构建产物单文件自含直跑冒烟 ──

test('CS-6 构建产物 dist/cli/tcos-council-send.js 单文件自含子进程冒烟（shebang + --help + 路径穿越拒）', () => {
  const binPath = join(here, '..', 'dist', 'cli', 'tcos-council-send.js');
  assert.equal(existsSync(binPath), true, '构建产物存在');
  const src = existsSync(binPath) ? readFileSync(binPath, 'utf8') : '';
  assert.ok(src.startsWith('#!/usr/bin/env node'), '首行保留 node shebang');

  // 拷贝到孤立临时目录模拟 /usr/local/bin/tcos-council-send 单文件部署，确认零相对 import 依赖！
  const isoDir = mkdtempSync(join(tmpdir(), 'tcos-bin-iso-'));
  try {
    const isoBin = join(isoDir, 'tcos-council-send');
    writeFileSync(isoBin, src, { encoding: 'utf-8', mode: 0o755 });
    const helpOut = execFileSync(process.execPath, [isoBin, '--help'], { encoding: 'utf-8' });
    assert.ok(helpOut.includes('Usage:') && helpOut.includes('--to <seat>'), '孤立单文件 --help 正常');

    let failed = false;
    try {
      execFileSync(process.execPath, [isoBin, '--to', 'room', '--subject', 'x', '--from', '../etc'], {
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e: unknown) {
      failed = true;
      const err = e as { status?: number; stderr?: string };
      assert.equal(err.status, 1, '路径穿越退出码 1');
      assert.ok(String(err.stderr ?? '').includes('invalid --from'), '明确报错');
    }
    assert.equal(failed, true, '路径穿越必须非零退出');
  } finally {
    rmSync(isoDir, { recursive: true, force: true });
  }
});
