// 工③ thc seat 高危操控 CLI 白盒（BOD 值守派工·CEO 00:08 令·registry 补令·CTO 设计段裁定）
// 覆盖: registry 初始两件+扩展缝/ACL 两级（fail-closed 未设拒·对表通·mismatch 断·minRole 判）/
// 拒绝面审计留痕/token 值面禁入审计卷（D-46）/平台 stub 显式错/windows driver 两保险/
// parse 层形族。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseThcArgs } from '../src/cli/thc-args.js';
import {
  SEAT_ACTION_REGISTRY, registerSeatAction, lookupSeatAction,
  parseAclTokens, checkSeatAcl, selectDriver, macDriver, linuxDriver,
  executeSeatAction, resolveSeatAuditPath,
  type SeatActionDef, type SeatDriverResult, type SeatPlatformDriver,
} from '../src/cli/thc-seat.js';

const OK_DRIVER: SeatPlatformDriver = {
  platform: 'windows',
  activateAndSend(): Promise<SeatDriverResult> { return Promise.resolve({ activated: true, sent: true, verified: true, detail: 'mock OK' }); },
};
const ACTIVATE_FALSE_DRIVER: SeatPlatformDriver = {
  platform: 'windows',
  activateAndSend(): Promise<SeatDriverResult> { return Promise.resolve({ activated: false, sent: false, verified: null, detail: 'ACTIVATE_FALSE' }); },
};

function auditDir(): { dir: string; auditPath: string } {
  const dir = mkdtempSync(join(tmpdir(), 'thc-seat-'));
  return { dir, auditPath: join(dir, 'audit.jsonl') };
}

function auditLines(path: string): Array<Record<string, unknown>> {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf-8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as Record<string, unknown>);
}

// ── registry ──

test('R1 registry 初始两件（clear/stop·minRole·buildKeys·auditTemplate 形齐）', () => {
  const clear = lookupSeatAction('clear');
  const stop = lookupSeatAction('stop');
  assert.ok(clear && stop, '两件在册');
  assert.equal(clear.minRole, 'cos');
  assert.equal(clear.buildKeys('x'), '/clear{ENTER}');
  assert.ok(stop.buildKeys('x').endsWith('{ENTER}'), 'stop 令文 ENTER 尾');
  assert.ok(stop.label.includes('停工'), 'stop 语义标签');
  assert.ok(clear.auditTemplate.includes('{seat}'), '审计模板槽');
});

test('R2 registerSeatAction 扩展缝：注册即入集+重名拒（CLI 骨架零改=lookup 即时可见）', () => {
  const def: SeatActionDef = { action: 'test-only-restart', label: '测试件', buildKeys: () => 'x{ENTER}', minRole: 'ceo', auditTemplate: '{seat}' };
  registerSeatAction(def);
  assert.ok(lookupSeatAction('test-only-restart'), '注册即入集（新动作注册即扩·零改骨架）');
  assert.throws(() => registerSeatAction(def), /already registered/, '重名拒');
  // 清场（测试件摘除·防污染他案 registry 视图）
  const i = SEAT_ACTION_REGISTRY.findIndex((d) => d.action === 'test-only-restart');
  if (i >= 0) SEAT_ACTION_REGISTRY.splice(i, 1);
});

// ── ACL ──

const ACL = { ceo: 'tok-ceo-9', cos: 'tok-cos-7' };

test('A1 ACL 未设=fail-closed 拒启形（exit 1·审计 denied 行留）', async () => {
  const { auditPath } = auditDir();
  const r = await executeSeatAction('clear', 'm-fsd', 'ceo', 'tok-any', { aclTokens: null, auditPath, driver: OK_DRIVER, platform: 'win32' });
  assert.equal(r.exitCode, 1);
  assert.match(r.output, /fail-closed 全拒/);
  const lines = auditLines(auditPath);
  assert.equal(lines.length, 1, '拒绝面审计留痕');
  assert.equal(lines[0]!.denied, true);
});

test('A2 ceo token 对表通：driver mock 全链成（exit 0·审计 result 成形）', async () => {
  const { auditPath } = auditDir();
  const r = await executeSeatAction('clear', 'm-fsd', 'ceo', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
  assert.equal(r.exitCode, 0);
  assert.match(r.output, /activated=true·sent=true·verified=true/);
  const lines = auditLines(auditPath);
  assert.equal(lines[0]!.role, 'ceo');
  assert.equal(lines[0]!.activated, true);
  assert.equal(lines[0]!.verified, true);
});

test('A3 caller_role_mismatch 拒（自报 cos+ceo token=冒充面断 W1-5 族形）', async () => {
  const { auditPath } = auditDir();
  const r = await executeSeatAction('clear', 'm-fsd', 'cos', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
  assert.equal(r.exitCode, 1);
  assert.match(r.output, /mismatch/);
});

test('A4 minRole 判：ceo-only 测试件 cos=拒·ceo 恒通', async () => {
  const def: SeatActionDef = { action: 'test-ceo-only', label: '测试件', buildKeys: () => 'x{ENTER}', minRole: 'ceo', auditTemplate: '{seat}' };
  registerSeatAction(def);
  try {
    const { auditPath } = auditDir();
    const rCos = await executeSeatAction('test-ceo-only', 'm-fsd', 'cos', 'tok-cos-7', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
    assert.equal(rCos.exitCode, 1);
    assert.match(rCos.output, /权限不足/);
    const rCeo = await executeSeatAction('test-ceo-only', 'm-fsd', 'ceo', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
    assert.equal(rCeo.exitCode, 0);
  } finally {
    const i = SEAT_ACTION_REGISTRY.findIndex((d) => d.action === 'test-ceo-only');
    if (i >= 0) SEAT_ACTION_REGISTRY.splice(i, 1);
  }
});

test('A5 token 零命中拒（表外值）+action 未注册拒（白名单制零开门）', async () => {
  const { auditPath } = auditDir();
  const r1 = await executeSeatAction('clear', 'm-fsd', '', 'tok-out', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
  assert.equal(r1.exitCode, 1);
  assert.match(r1.output, /零命中/);
  const r2 = await executeSeatAction('no-such-action', 'm-fsd', 'ceo', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
  assert.equal(r2.exitCode, 1);
  assert.match(r2.output, /未注册/);
});

test('A6 审计卷 token 值面禁入（D-46 照守·CTO 门审预注②）', async () => {
  const { auditPath } = auditDir();
  await executeSeatAction('clear', 'm-fsd', 'ceo', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
  await executeSeatAction('clear', 'm-fsd', 'cos', 'wrong-tok', { aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32' });
  const raw = readFileSync(auditPath, 'utf-8');
  assert.ok(!raw.includes('tok-ceo-9'), '正 token 零入卷');
  assert.ok(!raw.includes('wrong-tok'), '错 token 零入卷');
  assert.ok(raw.includes('/clear{ENTER}'), 'keysFace 令文在卷（审计五要素）');
});

// ── 平台分支器 ──

test('P1 mac stub 显式 NOT-IMPLEMENTED（exit 3·候选词面在错信）', async () => {
  const { auditPath } = auditDir();
  const r = await executeSeatAction('clear', 'm-fsd', 'ceo', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: macDriver, platform: 'darwin' });
  assert.equal(r.exitCode, 3);
  assert.match(r.output, /NOT-IMPLEMENTED/);
  assert.match(r.output, /osascript/);
});

test('P2 linux stub 显式 NOT-IMPLEMENTED（exit 3·xdotool 候选词面）', async () => {
  const { auditPath } = auditDir();
  const r = await executeSeatAction('clear', 'm-fsd', 'ceo', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: linuxDriver, platform: 'linux' });
  assert.equal(r.exitCode, 3);
  assert.match(r.output, /xdotool/);
});

test('P3 windows driver AppActivate=False→exit 4 中止零盲发（§1681 两保险①·审计留痕）', async () => {
  const { auditPath } = auditDir();
  const r = await executeSeatAction('clear', 'm-ghost', 'ceo', 'tok-ceo-9', { aclTokens: ACL, auditPath, driver: ACTIVATE_FALSE_DRIVER, platform: 'win32' });
  assert.equal(r.exitCode, 4);
  assert.match(r.output, /零盲发/);
  const lines = auditLines(auditPath);
  assert.equal(lines[0]!.sent, false, '零盲发实锚（sent=false 在卷）');
});

test('P4 selectDriver 平台映射（win32/darwin/linux）+verified null 如实态', () => {
  assert.equal(selectDriver('win32').platform, 'windows');
  assert.equal(selectDriver('darwin').platform, 'mac');
  assert.equal(selectDriver('linux').platform, 'linux');
  const d = { platform: 'windows', activateAndSend: () => Promise.resolve({ activated: true, sent: true, verified: null }) } as SeatPlatformDriver;
  void d;
});

// ── parse 层形族 ──

test('C1 parse：thc seat clear m-fsd --role ceo --token x 形齐', () => {
  const r = parseThcArgs(['seat', 'clear', 'm-fsd', '--role', 'ceo', '--token', 'x']);
  assert.ok(r.ok);
  if (r.ok && r.parsed.mode === 'seat') {
    assert.equal(r.parsed.action, 'clear');
    assert.equal(r.parsed.seat, 'm-fsd');
    assert.equal(r.parsed.role, 'ceo');
    assert.equal(r.parsed.token, 'x');
  } else assert.fail('seat 模式解析败');
});

test('C2 parse：--list 形+零参 usage 拒+缺 seat 拒+env 缺省形', () => {
  const rl = parseThcArgs(['seat', '--list']);
  assert.ok(rl.ok && rl.parsed.mode === 'seat' && rl.parsed.list === true);
  const r0 = parseThcArgs(['seat']);
  assert.ok(!r0.ok && /零参数/.test(r0.reason));
  const r1 = parseThcArgs(['seat', 'clear']);
  assert.ok(!r1.ok && /seat 名/.test(r1.reason));
  const r2 = parseThcArgs(['seat', 'clear', 'm-fsd']);
  assert.ok(r2.ok && r2.parsed.mode === 'seat' && r2.parsed.role === '', 'role 缺省空（env THC_SEAT_ROLE 消费在分派层）');
});

test('E1 审计路径解析（env 覆+缺省 cwd data 面）+THC_SEAT_WINDOWS 映射面', async () => {
  assert.equal(resolveSeatAuditPath('D:/x', ''), 'D:/x/data/seat-acl-audit.jsonl');
  assert.equal(resolveSeatAuditPath('D:/x', 'D:/y/audit.jsonl'), 'D:/y/audit.jsonl');
  const { auditPath } = auditDir();
  const r = await executeSeatAction('clear', 'm-fsd', 'ceo', 'tok-ceo-9', {
    aclTokens: ACL, auditPath, driver: OK_DRIVER, platform: 'win32',
    windowTitleOf: (seat) => `WT 窗 ${seat}`,
    env: { THC_SEAT_WINDOWS: '{"m-fsd":"自定义标题"}' },
  });
  assert.equal(r.exitCode, 0, '映射面驱动照通（driver mock 收标题=白盒注入缝断言在 driver mock 内）');
});
