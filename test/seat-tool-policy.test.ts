// ── TD-005 seat 写面白名单 + 允许工具集 + TD-001 名册视图（白盒） ──
// 覆盖三条路径：允许 / 拒绝 / 未配置（fail-closed）。
// 配置面优先级链：seats-rlocal.json 席条目（per-seat 卡片）?? env ?? 未配置。

import { describe, it, before, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';
import { executeTool } from '@tricompany/agent-core';
import {
  resolveSeatPolicy,
  setActiveSeatPolicy,
  getActiveSeatPolicy,
  checkSeatWritePath,
  checkSeatShellExec,
  isToolAllowedBySeatPolicy,
  isPathWithinRoot,
  parseEnvPathList,
  parseEnvToolList,
  buildDomainRedeclaration,
  type SeatPolicy,
} from '../src/orchestration/seat-policy.js';
import { buildRlocalRosterView } from '../src/orchestration/seat-roster-view.js';
import { listAgentsForDisplay } from '../src/tools/agent-tool.js';
import { registerWriteTool } from '../src/tools/file-write.js';
import { registerEditTool } from '../src/tools/file-edit.js';
import { registerReadTool } from '../src/tools/file-read.js';

let base: string;
let workDir: string;
let dataDir: string;

function writeRosterFile(dir: string, seats: unknown[]): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'seats-rlocal.json'), JSON.stringify({ version: 1, seats }, null, 2), 'utf-8');
}

before(() => {
  base = mkdtempSync(join(tmpdir(), 'trilc-seat-policy-'));
  workDir = join(base, 'work');
  dataDir = join(base, 'data');
  mkdirSync(workDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  registerReadTool();
  registerWriteTool();
  registerEditTool();
});

after(() => {
  setActiveSeatPolicy(null);
  rmSync(base, { recursive: true, force: true });
});

afterEach(() => {
  setActiveSeatPolicy(null);
});

describe('resolveSeatPolicy — 配置面优先级链（卡片 ?? env ?? fail-closed）', () => {
  it('未配置（无卡片/env）→ 写面 fail-closed 未配置·工具集不过滤', () => {
    const policy = resolveSeatPolicy('r-x', { TRILC_DATA_DIR: join(base, 'no-roster') } as NodeJS.ProcessEnv);
    assert.equal(policy.seat, 'r-x');
    assert.equal(policy.write.configured, false);
    assert.deepEqual(policy.write.allowedRoots, []);
    assert.equal(policy.write.source, 'none');
    assert.equal(policy.tools.allowedTools, null);
    assert.equal(policy.tools.source, 'none');
  });

  it('env 白名单（平台分隔符形）→ configured·source=env', () => {
    const envObj = {
      TRILC_DATA_DIR: join(base, 'no-roster'),
      TRILC_SEAT_WRITE_ALLOWLIST: `${join(base, 'a')}${delimiter}${join(base, 'b')}`,
    } as NodeJS.ProcessEnv;
    const policy = resolveSeatPolicy('r-x', envObj);
    assert.equal(policy.write.configured, true);
    assert.equal(policy.write.source, 'env');
    assert.deepEqual(policy.write.allowedRoots, [join(base, 'a'), join(base, 'b')]);
  });

  it('env 白名单（JSON 数组形）→ configured', () => {
    const policy = resolveSeatPolicy('r-x', {
      TRILC_DATA_DIR: join(base, 'no-roster'),
      TRILC_SEAT_WRITE_ALLOWLIST: JSON.stringify([join(base, 'a'), 'sub']),
    } as NodeJS.ProcessEnv);
    assert.equal(policy.write.configured, true);
    assert.deepEqual(policy.write.allowedRoots, [join(base, 'a'), 'sub']);
  });

  it('per-seat 卡片优先于 env（写面+工具集）', () => {
    const cardDir = join(base, 'card-data');
    writeRosterFile(cardDir, [
      { seat: 'r-cos', agent: 'ceo-chief-of-staff', writeAllowlist: [join(base, 'card-root')], allowedTools: ['Read', 'Write'] },
    ]);
    const policy = resolveSeatPolicy('r-cos', {
      TRILC_DATA_DIR: cardDir,
      TRILC_SEAT_WRITE_ALLOWLIST: join(base, 'env-root'),
      TRILC_SEAT_ALLOWED_TOOLS: 'Grep',
    } as NodeJS.ProcessEnv);
    assert.equal(policy.write.source, 'card');
    assert.deepEqual(policy.write.allowedRoots, [join(base, 'card-root')]);
    assert.equal(policy.tools.source, 'card');
    assert.deepEqual(policy.tools.allowedTools, ['Read', 'Write']);
  });

  it('卡片无字段 → 回落 env；空数组卡片 = configured-empty（仍算已配置·fail-closed）', () => {
    const cardDir = join(base, 'card-empty');
    writeRosterFile(cardDir, [{ seat: 'r-cfo', agent: 'chief-financial-officer', writeAllowlist: [] }]);
    const envObj = {
      TRILC_DATA_DIR: cardDir,
      TRILC_SEAT_WRITE_ALLOWLIST: join(base, 'env-root'),
      TRILC_SEAT_ALLOWED_TOOLS: 'Read, Grep',
    } as NodeJS.ProcessEnv;
    const cardSeat = resolveSeatPolicy('r-cfo', envObj);
    assert.equal(cardSeat.write.source, 'card');
    assert.equal(cardSeat.write.configured, true);
    assert.deepEqual(cardSeat.write.allowedRoots, []);
    assert.equal(cardSeat.tools.source, 'env');
    assert.deepEqual(cardSeat.tools.allowedTools, ['Read', 'Grep']);
    const otherSeat = resolveSeatPolicy('r-cto', envObj);
    assert.equal(otherSeat.write.source, 'env');
    assert.deepEqual(otherSeat.write.allowedRoots, [join(base, 'env-root')]);
  });

  it('坏名册/缺档 → 视同无卡片（走 env → fail-closed）不抛', () => {
    const badDir = join(base, 'bad-roster');
    mkdirSync(badDir, { recursive: true });
    writeFileSync(join(badDir, 'seats-rlocal.json'), '{not json', 'utf-8');
    const policy = resolveSeatPolicy('r-cos', { TRILC_DATA_DIR: badDir } as NodeJS.ProcessEnv);
    assert.equal(policy.write.configured, false);
    assert.equal(policy.tools.allowedTools, null);
  });

  it('env 解析纯函数：空串=未配置；工具集逗号分隔', () => {
    assert.equal(parseEnvPathList(undefined), null);
    assert.equal(parseEnvPathList('   '), null);
    assert.deepEqual(parseEnvToolList(' Read , Write ,'), ['Read', 'Write']);
    assert.equal(parseEnvToolList(''), null);
  });
});

describe('checkSeatWritePath — 允许/拒绝/未配置三路径', () => {
  const unconfigured: SeatPolicy = {
    seat: 'r-cos',
    write: { configured: false, allowedRoots: [], source: 'none' },
    tools: { allowedTools: null, source: 'none' },
  };
  const configured: SeatPolicy = {
    seat: 'r-cos',
    write: { configured: true, allowedRoots: [join(workDir, 'allowed')], source: 'card' },
    tools: { allowedTools: null, source: 'none' },
  };

  it('未配置 → 受控拒写·显式错误码 seat_write_whitelist_unconfigured', () => {
    const denied = checkSeatWritePath(join(workDir, 'allowed', 'a.txt'), workDir, unconfigured, 'Write');
    assert.ok(denied);
    assert.equal(denied.code, 'seat_write_whitelist_unconfigured');
    assert.ok(String(denied.error).includes('seat_write_denied'));
  });

  it('已配置·目标在白名单根内 → 放行（null）', () => {
    assert.equal(checkSeatWritePath(join(workDir, 'allowed', 'a.txt'), workDir, configured, 'Write'), null);
    assert.equal(checkSeatWritePath(join(workDir, 'allowed', 'sub', 'deep.txt'), workDir, configured, 'Edit'), null);
  });

  it('已配置·目标在白名单根外 → 拒绝·seat_write_path_not_allowed', () => {
    const denied = checkSeatWritePath(join(workDir, 'outside', 'a.txt'), workDir, configured, 'Write');
    assert.ok(denied);
    assert.equal(denied.code, 'seat_write_path_not_allowed');
    assert.deepEqual(denied.allowedRoots, [join(workDir, 'allowed')]);
  });

  it('前缀相邻目录不得误放（allowed-evil ≠ allowed）', () => {
    const denied = checkSeatWritePath(join(workDir, 'allowed-evil', 'a.txt'), workDir, configured, 'Write');
    assert.ok(denied);
    assert.equal(denied.code, 'seat_write_path_not_allowed');
    assert.equal(isPathWithinRoot(join(workDir, 'allowed'), join(workDir, 'allowed-evil', 'x')), false);
  });

  it('白名单空数组（configured-empty）→ 零允许路径·受控拒写', () => {
    const emptyPolicy: SeatPolicy = {
      seat: 'r-cos',
      write: { configured: true, allowedRoots: [], source: 'card' },
      tools: { allowedTools: null, source: 'none' },
    };
    const denied = checkSeatWritePath(join(workDir, 'allowed', 'a.txt'), workDir, emptyPolicy, 'Write');
    assert.ok(denied);
    assert.equal(denied.code, 'seat_write_allowlist_empty');
  });

  it('相对白名单根按 cwd 解析', () => {
    const relPolicy: SeatPolicy = {
      seat: 'r-cos',
      write: { configured: true, allowedRoots: ['allowed'], source: 'env' },
      tools: { allowedTools: null, source: 'none' },
    };
    assert.equal(checkSeatWritePath(join(workDir, 'allowed', 'a.txt'), workDir, relPolicy, 'Write'), null);
    assert.ok(checkSeatWritePath(join(workDir, 'other', 'a.txt'), workDir, relPolicy, 'Write'));
  });
});

describe('seat 工具面激活：Write/Edit 执行路径（允许/拒绝/未配置）', () => {
  it('未配置（fail-closed）→ Write 显式拒·不落盘·is_error 可见', async () => {
    const target = join(workDir, 'deny-unconfigured.txt');
    setActiveSeatPolicy({
      seat: 'r-cos',
      write: { configured: false, allowedRoots: [], source: 'none' },
      tools: { allowedTools: null, source: 'none' },
    });
    const raw = await executeTool('Write', { file_path: target, content: 'x' }, { cwd: workDir });
    const result = JSON.parse(raw);
    assert.equal(result.code, 'seat_write_whitelist_unconfigured');
    assert.ok(!existsSync(target), '未配置时受控拒写不得落盘');
    assert.ok(raw.includes('"error"'), 'agentLoop is_error 判据（含 "error" 串）必须成立');
  });

  it('已配置·白名单内 → Write/Edit 放行落盘', async () => {
    const allowedDir = join(workDir, 'allowed');
    const target = join(allowedDir, 'ok.txt');
    setActiveSeatPolicy({
      seat: 'r-cos',
      write: { configured: true, allowedRoots: [allowedDir], source: 'card' },
      tools: { allowedTools: null, source: 'none' },
    });
    const writeRes = JSON.parse(await executeTool('Write', { file_path: target, content: 'hello' }, { cwd: workDir }));
    assert.equal(writeRes.type, 'create');
    assert.equal(readFileSync(target, 'utf-8'), 'hello');
    const editRes = JSON.parse(await executeTool('Edit', {
      file_path: target, old_string: 'hello', new_string: 'hello2',
    }, { cwd: workDir }));
    assert.equal(readFileSync(target, 'utf-8'), 'hello2');
    assert.ok(!editRes.error);
  });

  it('已配置·白名单外 → Write/Edit 显式拒·不落盘', async () => {
    const outside = join(workDir, 'outside-write.txt');
    const existingOutside = join(workDir, 'outside-edit.txt');
    writeFileSync(existingOutside, 'original', 'utf-8');
    setActiveSeatPolicy({
      seat: 'r-cos',
      write: { configured: true, allowedRoots: [join(workDir, 'allowed')], source: 'card' },
      tools: { allowedTools: null, source: 'none' },
    });
    const w = JSON.parse(await executeTool('Write', { file_path: outside, content: 'x' }, { cwd: workDir }));
    assert.equal(w.code, 'seat_write_path_not_allowed');
    assert.ok(!existsSync(outside));
    const e = JSON.parse(await executeTool('Edit', {
      file_path: existingOutside, old_string: 'original', new_string: 'tampered',
    }, { cwd: workDir }));
    assert.equal(e.code, 'seat_write_path_not_allowed');
    assert.equal(readFileSync(existingOutside, 'utf-8'), 'original', '白名单外文件不得被改动');
  });

  it('非席位上下文（active policy=null）→ legacy 工作区守卫照旧（行为不变）', async () => {
    setActiveSeatPolicy(null);
    const inside = join(workDir, 'legacy-inside.txt');
    const res = JSON.parse(await executeTool('Write', { file_path: inside, content: 'legacy' }, { cwd: workDir }));
    assert.equal(res.type, 'create');
    const outside = join(base, 'legacy-outside.txt');
    const denied = JSON.parse(await executeTool('Write', { file_path: outside, content: 'x' }, { cwd: workDir }));
    assert.match(String(denied.error), /outside workspace/);
  });
});

describe('allowedTools 允许工具集 + shell_exec 间接写面闸', () => {
  it('isToolAllowedBySeatPolicy：未配置=全允许；配置=仅清单内', () => {
    const unfiltered: SeatPolicy = {
      seat: 'r-x', write: { configured: false, allowedRoots: [], source: 'none' },
      tools: { allowedTools: null, source: 'none' },
    };
    assert.equal(isToolAllowedBySeatPolicy(unfiltered, 'Write'), true);
    const filtered: SeatPolicy = {
      seat: 'r-x', write: { configured: false, allowedRoots: [], source: 'none' },
      tools: { allowedTools: ['Read', 'Grep'], source: 'card' },
    };
    assert.equal(isToolAllowedBySeatPolicy(filtered, 'Read'), true);
    assert.equal(isToolAllowedBySeatPolicy(filtered, 'Write'), false);
  });

  it('checkSeatShellExec：未配置→拒；已配置但 allowedTools 未显式列入→拒；显式列入→放行', () => {
    const unconfigured: SeatPolicy = {
      seat: 'r-x', write: { configured: false, allowedRoots: [], source: 'none' },
      tools: { allowedTools: null, source: 'none' },
    };
    const d1 = checkSeatShellExec(unconfigured);
    assert.ok(d1);
    assert.equal(d1.code, 'seat_write_whitelist_unconfigured');

    const configuredNoTools: SeatPolicy = {
      seat: 'r-x', write: { configured: true, allowedRoots: [workDir], source: 'env' },
      tools: { allowedTools: null, source: 'none' },
    };
    const d2 = checkSeatShellExec(configuredNoTools);
    assert.ok(d2);
    assert.equal(d2.code, 'seat_shell_exec_not_whitelisted');

    const configuredExplicit: SeatPolicy = {
      seat: 'r-x', write: { configured: true, allowedRoots: [workDir], source: 'env' },
      tools: { allowedTools: ['Read', 'shell_exec'], source: 'card' },
    };
    assert.equal(checkSeatShellExec(configuredExplicit), null);
  });

  it('getActiveSeatPolicy 读回 set 值（进程级策略态）', () => {
    const p: SeatPolicy = {
      seat: 'r-y', write: { configured: false, allowedRoots: [], source: 'none' },
      tools: { allowedTools: null, source: 'none' },
    };
    setActiveSeatPolicy(p);
    assert.equal(getActiveSeatPolicy(), p);
    setActiveSeatPolicy(null);
    assert.equal(getActiveSeatPolicy(), null);
  });
});

describe('TD-001 名册视图过滤（buildRlocalRosterView）', () => {
  it('仅 r- 席进视图（m- 系零出现）·displayName/description/status 映射', () => {
    const roster = [
      { seat: 'r-cos', agent: 'ceo-chief-of-staff' },
      { seat: 'r-cto', agent: 'chief-technology-officer' },
      { seat: 'm-cos', agent: 'ceo-chief-of-staff' },
      { seat: 'm-cto', agent: 'chief-technology-officer' },
    ];
    const states = [
      { seat: 'r-cos', status: 'running' },
      { seat: 'r-cto', status: 'stopped' },
      { seat: 'm-cos', status: 'running' },
    ];
    const lookup = (id: string) => (id === 'ceo-chief-of-staff'
      ? { displayName: 'CEO 总助', role: 'CEOChiefOfStaff' }
      : undefined);
    const view = buildRlocalRosterView(roster, states, lookup);
    assert.deepEqual(view.map((e) => e.seat), ['r-cos', 'r-cto']);
    assert.ok(view.every((e) => e.name.startsWith('r-')));
    assert.ok(!JSON.stringify(view).includes('m-'));
    assert.equal(view[0].displayName, 'CEO 总助');
    assert.equal(view[0].description, 'CEO 总助 · ceo-chief-of-staff');
    assert.equal(view[0].status, 'running');
    assert.equal(view[1].displayName, 'chief-technology-officer');
    assert.equal(view[1].status, 'stopped');
  });

  it('employeeLookup 抛错/缺失 → 降级 agent id 不抛', () => {
    const view = buildRlocalRosterView(
      [{ seat: 'r-fsd', agent: 'full-stack-developer' }],
      [],
      () => { throw new Error('resolver offline'); },
    );
    assert.equal(view.length, 1);
    assert.equal(view[0].displayName, 'full-stack-developer');
    assert.equal(view[0].status, 'stopped');
  });
});

describe('TD-001 listAgentsForDisplay — TriRLC 名册视图端点消费（替代 M 面注册表）', () => {
  it('打 TriRLC 名册视图端点 scope=rlocal·仅输出 r- 席·m- 系过滤零出现', async () => {
    const calledUrls: string[] = [];
    mock.method(globalThis, 'fetch', async (input: unknown) => {
      calledUrls.push(String(input));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          agents: [
            { seat: 'r-cos', agent: 'ceo-chief-of-staff', description: 'CEO 总助 · ceo-chief-of-staff' },
            { seat: 'r-cto', agent: 'chief-technology-officer', description: '技术总裁（CTO） · chief-technology-officer' },
            { seat: 'm-cos', agent: 'ceo-chief-of-staff', description: 'M 面露面（应被视图过滤）' },
          ],
          count: 3,
          scope: 'rlocal',
        }),
      } as unknown as Response;
    });
    try {
      const out = await listAgentsForDisplay();
      assert.ok(calledUrls.length === 1);
      assert.ok(calledUrls[0].includes('/internal/v1/agents?scope=rlocal'), `url=${calledUrls[0]}`);
      assert.ok(!calledUrls[0].includes('8710'), '不得再打 TRIMC_BASE_URL M 面注册表');
      assert.ok(out.includes('r-cos'));
      assert.ok(out.includes('r-cto'));
      assert.ok(out.includes('2 席'));
      assert.ok(!out.includes('m-cos'), 'm- 系零出现');
    } finally {
      mock.restoreAll();
    }
  });

  it('端点 401 → 显式报错回吐（禁静默回退/禁编造名册）', async () => {
    mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 401, json: async () => ({}) }) as unknown as Response);
    try {
      const out = await listAgentsForDisplay();
      assert.ok(out.includes('401'));
      assert.ok(out.includes('不可用'));
      assert.ok(!out.includes('r-cos'));
    } finally {
      mock.restoreAll();
    }
  });
});

describe('TD-023 域认知重声明（每回合硬钉）', () => {
  it('含 domainNote 原文 + 自称 r- 席 + 旧误勿沿用硬钉', () => {
    const note = '你是 r-cos（R 面本地域·TriRLC 域常驻席）。';
    const text = buildDomainRedeclaration('r-cos', note);
    assert.ok(text.includes('域认知重声明'));
    assert.ok(text.includes(note));
    assert.ok(text.includes('自称一律用 r-cos'));
    assert.ok(text.includes('旧误'));
    assert.ok(text.includes('不沿用'));
  });

  it('无席名无 domainNote → 空串（不注入）；仅任一项亦可生成', () => {
    assert.equal(buildDomainRedeclaration(null, ''), '');
    assert.ok(buildDomainRedeclaration('r-cfo', '').includes('r-cfo'));
    assert.ok(buildDomainRedeclaration(null, '域认知段').includes('域认知段'));
  });
});

// ── R0 read 类（DEM-055 增补二十七·CTO 给形「read 类新增·非默认放行」）──
// 验收锚：writeAllowlist 配 'read' 后 ls/cat 通·写面仍拒·未配维持全拒。
import { isReadonlyShellCommand, writeAllowlistHasReadClass } from '../src/orchestration/seat-policy.js';

function readClassPolicy(writeAllowlist: string[], allowedTools: string[] | null = null): SeatPolicy {
  return {
    seat: 'r-cos',
    write: { configured: writeAllowlist.length > 0, allowedRoots: writeAllowlist, source: 'card' },
    tools: { allowedTools, source: allowedTools ? 'card' : 'none' },
  };
}

describe('R0 read 类 — writeAllowlist "read" 值形（非默认放行）', () => {
  it('配 read 后：ls/cat/env 等纯探针命令放行', () => {
    const p = readClassPolicy(['read']);
    assert.equal(writeAllowlistHasReadClass(p), true);
    assert.equal(checkSeatShellExec(p, 'ls'), null);
    assert.equal(checkSeatShellExec(p, 'ls -la /some/dir'), null);
    assert.equal(checkSeatShellExec(p, 'cat somefile.txt'), null);
    assert.equal(checkSeatShellExec(p, 'env'), null);
    assert.equal(checkSeatShellExec(p, 'Get-ChildItem .'), null);   // 大小写不敏感·路径前缀剥除
    assert.equal(checkSeatShellExec(p, 'C:\\Windows\\system32\\where.exe git'), null); // 全路径剥除
  });

  it('配 read 后：写面命令仍拒（重定向/管道/串联/命令替换/解释器/写命令）', () => {
    const p = readClassPolicy(['read']);
    assert.notEqual(checkSeatShellExec(p, 'echo x > out.txt'), null);      // 重定向
    assert.notEqual(checkSeatShellExec(p, 'ls | sort'), null);             // 管道
    assert.notEqual(checkSeatShellExec(p, 'ls; del f'), null);             // 串联
    assert.notEqual(checkSeatShellExec(p, 'cat f && rm f'), null);         // &&
    assert.notEqual(checkSeatShellExec(p, 'echo $(rm -rf x)'), null);      // 命令替换
    assert.notEqual(checkSeatShellExec(p, 'node -e "1"'), null);           // 解释器（非只读类）
    assert.notEqual(checkSeatShellExec(p, 'del f'), null);                 // 写命令（非枚举）
    assert.notEqual(checkSeatShellExec(p, 'git push'), null);              // 具写面能力（非枚举）
    assert.notEqual(checkSeatShellExec(p), null, '未传 command=read 配置下无法判只读→保守拒（第二闸）');
  });

  it('配 read 后：Write/Edit 写面仍拒（roots 空 → configured-empty 拒）', () => {
    const p = readClassPolicy(['read']);
    const deny = checkSeatWritePath('D:\\some\\file.txt', 'D:\\', p, 'Write');
    assert.notEqual(deny, null);
    assert.equal((deny as { code: string }).code, 'seat_write_allowlist_empty');
  });

  it('混合配置：["read", 真实路径] → 只读 shell 通 + 白名单内 Write 通 + 白名单外拒', () => {
    const p = readClassPolicy(['read', 'D:\\data']);
    assert.equal(checkSeatShellExec(p, 'ls'), null);
    assert.equal(checkSeatWritePath('D:\\data\\x.txt', 'D:\\', p, 'Write'), null);
    assert.notEqual(checkSeatWritePath('D:\\other\\x.txt', 'D:\\', p, 'Write'), null);
  });

  it('未配 read：ls/cat 维持全拒（非默认放行·fail-closed 不变）', () => {
    const unconfigured = readClassPolicy([]);
    assert.equal(unconfigured.write.configured, false);
    assert.equal(writeAllowlistHasReadClass(unconfigured), false);
    assert.notEqual(checkSeatShellExec(unconfigured, 'ls'), null);
    assert.notEqual(checkSeatShellExec(unconfigured, 'cat f'), null);

    const pathOnly = readClassPolicy(['D:\\data']);
    assert.equal(writeAllowlistHasReadClass(pathOnly), false);
    assert.notEqual(checkSeatShellExec(pathOnly, 'ls'), null);
  });

  it('isReadonlyShellCommand 纯函数边界：空串/大小写/路径前缀/写标记', () => {
    assert.equal(isReadonlyShellCommand(''), false);
    assert.equal(isReadonlyShellCommand('   '), false);
    assert.equal(isReadonlyShellCommand('LS'), true);
    assert.equal(isReadonlyShellCommand('/usr/bin/cat f'), true);
    assert.equal(isReadonlyShellCommand('ls\nrm -rf /'), false);  // 换行串联
    assert.equal(isReadonlyShellCommand('cat `id`'), false);      // 命令替换
  });
});
