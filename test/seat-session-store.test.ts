// ── A1 会话表测试（DEM-055 批 2·CTO 定形卷 fbb354db5 门禁六条对齐）──
// 本文件覆盖：门禁①字段组快照（set→get 往返+configVersion 三态同/差/缺）·
// 门禁②轮界快照（版本差→下一轮 profile 翻转·轮内恒定）·门禁⑤钩子面（cb 抛错→主链零染）。
// 门禁③④⑥（单飞锁 50/50·resume 链 A9 守卫·全量 7 fail 同名单）=既有族回归承载
// （seat-sessions-reliability / agent-core a9-dangling-tool-use / 全量跑基线）·本文件不重复。
// 形=协议层直测（fake proc+procs 注入·零真 spawn·照 seat-sessions-reliability 基建）。
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SeatSessionStore, type SessionModelProfile, type TurnBoundaryEvent } from '../src/orchestration/seat-session-store.js';
import { SeatSessionManager, settleTurn } from '../src/orchestration/seat-sessions.js';

function tmpDataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'a1-store-'));
  process.env.TRILC_DATA_DIR = dir;
  return dir;
}

function fakeProc(seat = 'r-fsd'): any {
  const proc: any = {
    child: {
      stdin: { writes: [] as (string | Buffer)[], write(chunk: string | Buffer) { this.writes.push(chunk); } },
      kill: () => { proc._killed = true; },
      exitCode: null,
      killed: false,
    },
    def: { seat, agent: 'full-stack-developer' },
    sessionId: 'sess-a1',
    lastAssistant: '',
    busyTurn: null,
    restarts: 0,
    lastError: undefined,
  };
  return proc;
}

const PROFILE_V1: SessionModelProfile = { model: 'glm-5.3', wire: 'openai', baseUrl: 'http://127.0.0.1:8460', keyRef: 'glm-main' };
const PROFILE_V2: SessionModelProfile = { model: 'deepseek-v4', wire: 'openai', baseUrl: 'https://api.deepseek.com', keyRef: 'ds-main' };

describe('A1 门禁① — SeatSessionStore 字段组快照+configVersion 三态', () => {
  it('set→get 往返+getSessionMeta 按 sessionId 反查+listSessions 全量', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1', modelProfile: PROFILE_V1, turnBoundaryAt: 't0' });
    store.set('r-cto', { sessionId: 'sess-2', configVersion: 'v1' });
    const got = store.get('r-fsd');
    assert.deepEqual(got, { sessionId: 'sess-1', configVersion: 'v1', modelProfile: PROFILE_V1, turnBoundaryAt: 't0' });
    // 防御性拷贝：改返回值不污内部态
    got!.modelProfile!.model = 'mutated';
    assert.equal(store.get('r-fsd')!.modelProfile!.model, 'glm-5.3');
    const bySession = store.getSessionMeta('sess-2');
    assert.equal(bySession!.seat, 'r-cto');
    assert.equal(bySession!.configVersion, 'v1');
    assert.equal(store.getSessionMeta('nope'), undefined);
    assert.equal(store.getSessionMeta(''), undefined, '空 sessionId=拒');
    const list = store.listSessions();
    assert.equal(list.length, 2);
    assert.deepEqual(list.map((m) => m.seat).sort(), ['r-cto', 'r-fsd']);
  });

  it('三态之「缺」：首落写版本+首落 profile·configVersionChanged=false', () => {
    const store = new SeatSessionStore();
    const profiles: SessionModelProfile[] = [PROFILE_V1];
    const ev = store.checkTurnBoundary('r-fsd', {
      sessionId: 'sess-1',
      daemonConfigVersion: 'v1',
      resolveProfile: () => profiles[0],
    });
    assert.equal(ev.configVersionChanged, false, '首落=缺态非差态');
    assert.equal(ev.profileRefreshed, true, '首落 profile 照解析');
    assert.equal(ev.prevConfigVersion, undefined);
    assert.equal(ev.nextConfigVersion, 'v1');
    assert.equal(store.get('r-fsd')!.configVersion, 'v1');
    assert.deepEqual(store.get('r-fsd')!.modelProfile, PROFILE_V1);
    assert.ok(store.get('r-fsd')!.turnBoundaryAt, '轮界时刻必落');
  });

  it('三态之「同」：版本同沿用 profile 仅更轮界时刻', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1', modelProfile: PROFILE_V1, turnBoundaryAt: 't0' });
    let resolveCalls = 0;
    const ev = store.checkTurnBoundary('r-fsd', { sessionId: 'sess-1', daemonConfigVersion: 'v1', resolveProfile: () => { resolveCalls++; return PROFILE_V2; } });
    assert.equal(ev.configVersionChanged, false);
    assert.equal(ev.profileRefreshed, false, '同态不重算 profile');
    assert.equal(resolveCalls, 0, '同态 resolver 零调用');
    assert.deepEqual(store.get('r-fsd')!.modelProfile, PROFILE_V1, 'profile 沿用旧值');
    assert.notEqual(store.get('r-fsd')!.turnBoundaryAt, 't0', '轮界时刻已更');
  });

  it('三态之「差」：版本翻转+resolver 重算 profile 替换', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1', modelProfile: PROFILE_V1, turnBoundaryAt: 't0' });
    const ev = store.checkTurnBoundary('r-fsd', { sessionId: 'sess-1', daemonConfigVersion: 'v2', resolveProfile: () => PROFILE_V2 });
    assert.equal(ev.configVersionChanged, true, '差态=翻转');
    assert.equal(ev.profileRefreshed, true);
    assert.equal(ev.prevConfigVersion, 'v1');
    assert.equal(ev.nextConfigVersion, 'v2');
    assert.deepEqual(store.get('r-fsd')!.modelProfile, PROFILE_V2, 'profile 已翻转');
  });

  it('差态 resolver 缺省=保留旧 profile（refreshed:false·增补十九接线前保护形）', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1', modelProfile: PROFILE_V1, turnBoundaryAt: 't0' });
    const ev = store.checkTurnBoundary('r-fsd', { sessionId: 'sess-1', daemonConfigVersion: 'v2' });
    assert.equal(ev.configVersionChanged, true);
    assert.equal(ev.profileRefreshed, false);
    assert.deepEqual(store.get('r-fsd')!.modelProfile, PROFILE_V1, '旧 profile 保留');
    assert.equal(store.get('r-fsd')!.configVersion, 'v2', '版本照翻');
  });

  it('防穿透独立例（CTO A1 审形 7c258b5ec 后窗补）：改读面值→真源零染（含嵌套 profile·session 侧读面同理）', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1', modelProfile: PROFILE_V1, turnBoundaryAt: 't0' });
    // 读面三入口逐一防穿透：get / getSessionMeta / listSessions
    const viaGet = store.get('r-fsd')!;
    viaGet.modelProfile!.model = 'mutated-get';
    viaGet.configVersion = 'mutated-get';
    const viaSession = store.getSessionMeta('sess-1')!;
    viaSession.modelProfile!.baseUrl = 'mutated-session';
    const viaList = store.listSessions().find((m) => m.seat === 'r-fsd')!;
    viaList.modelProfile!.keyRef = 'mutated-list';
    const truth = store.get('r-fsd')!;
    assert.equal(truth.modelProfile!.model, 'glm-5.3', 'get 读面改值不穿真源');
    assert.equal(truth.configVersion, 'v1');
    assert.equal(truth.modelProfile!.baseUrl, 'http://127.0.0.1:8460', 'getSessionMeta 读面改值不穿真源');
    assert.equal(truth.modelProfile!.keyRef, 'glm-main', 'listSessions 读面改值不穿真源');
  });

  it('供给器未接线（daemonConfigVersion 缺）→不进入比较不翻转·轮界时刻照更', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1', modelProfile: PROFILE_V1, turnBoundaryAt: 't0' });
    const ev = store.checkTurnBoundary('r-fsd', { sessionId: 'sess-1' });
    assert.equal(ev.configVersionChanged, false);
    assert.equal(ev.nextConfigVersion, 'v1', '版本不动');
    assert.deepEqual(store.get('r-fsd')!.modelProfile, PROFILE_V1);
    assert.notEqual(store.get('r-fsd')!.turnBoundaryAt, 't0');
  });
});

describe('A1 门禁⑤ — 钩子面（cb 抛错主链零染）', () => {
  it('registerTurnBoundary 按 sessionId 注册→轮界触发；退订后不触发', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1' });
    const got: TurnBoundaryEvent[] = [];
    const unsub = store.registerTurnBoundary('sess-1', (e) => got.push(e));
    store.checkTurnBoundary('r-fsd', { sessionId: 'sess-1', daemonConfigVersion: 'v2' });
    assert.equal(got.length, 1);
    assert.equal(got[0]!.configVersionChanged, true);
    unsub();
    store.checkTurnBoundary('r-fsd', { sessionId: 'sess-1', daemonConfigVersion: 'v3' });
    assert.equal(got.length, 1, '退订后零再触发');
  });

  it('cb 抛错→warn 留痕·其他 cb 照执行·checkTurnBoundary 正常返回', () => {
    const store = new SeatSessionStore();
    store.set('r-fsd', { sessionId: 'sess-1', configVersion: 'v1' });
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => { warnings.push(args.join(' ')); };
    try {
      const good: TurnBoundaryEvent[] = [];
      store.registerTurnBoundary('sess-1', () => { throw new Error('hook boom'); });
      store.registerTurnBoundary('sess-1', (e) => good.push(e));
      const ev = store.checkTurnBoundary('r-fsd', { sessionId: 'sess-1', daemonConfigVersion: 'v2' });
      assert.equal(ev.configVersionChanged, true, '主链正常返回');
      assert.equal(good.length, 1, '抛错 cb 不染同会话其他 cb');
      assert.ok(warnings.some((w) => w.includes('turn-boundary hook error')), 'warn 留痕');
      assert.ok(warnings.some((w) => w.includes('hook boom')), 'warn 含错误消息');
    } finally {
      console.warn = origWarn;
    }
  });

  it('sessionId 未建立（无会话锚）→钩子零触发不炸', () => {
    const store = new SeatSessionStore();
    const got: TurnBoundaryEvent[] = [];
    store.registerTurnBoundary('sess-x', (e) => got.push(e));
    const ev = store.checkTurnBoundary('r-fsd', { daemonConfigVersion: 'v1' });
    assert.equal(ev.sessionId, undefined);
    assert.equal(got.length, 0);
  });
});

describe('A1 门禁② — manager 轮界快照接线（deliver 真受理点）', () => {
  it('版本差→下一轮 profile 翻转；轮内（busyTurn 挂起期）不翻转', async () => {
    const dir = tmpDataDir();
    try {
      const mgr = new SeatSessionManager() as any;
      const proc = fakeProc();
      mgr.procs.set('r-fsd', proc);
      let daemonVersion = 'v1';
      let resolvedProfile: SessionModelProfile | undefined;
      mgr.configVersionProvider = () => daemonVersion;
      mgr.profileResolver = () => resolvedProfile;
      resolvedProfile = PROFILE_V1;

      // 第一轮：v1 首落
      const p1 = mgr.deliver('r-fsd', 'turn one', 60_000);
      await Promise.resolve(); // 让 deliver 同步段跑完（受理点+stdin 写+waiter 挂起）
      assert.equal(proc.child.stdin.writes.length, 1, '第一轮已受理');
      let meta = mgr.sessionStore.get('r-fsd');
      assert.equal(meta!.configVersion, 'v1');
      assert.deepEqual(meta!.modelProfile, PROFILE_V1);
      settleTurn(proc, { ok: true, reply: 'r1', sessionId: 'sess-a1' });
      await p1;

      // 第二轮前：daemon 版本差 v2+resolver 出新 profile——下一轮翻转
      daemonVersion = 'v2';
      resolvedProfile = PROFILE_V2;
      const p2 = mgr.deliver('r-fsd', 'turn two', 60_000);
      await Promise.resolve();
      meta = mgr.sessionStore.get('r-fsd');
      assert.equal(meta!.configVersion, 'v2', '轮界翻转');
      assert.deepEqual(meta!.modelProfile, PROFILE_V2, '下一轮新 profile 生效');

      // 轮内恒定：busyTurn 挂起期 daemon 版本再变 v3——store 不动（结构上无检查点）
      daemonVersion = 'v3';
      await Promise.resolve();
      meta = mgr.sessionStore.get('r-fsd');
      assert.equal(meta!.configVersion, 'v2', '轮内不翻转');
      assert.deepEqual(meta!.modelProfile, PROFILE_V2, '轮内 profile 恒定');

      settleTurn(proc, { ok: true, reply: 'r2', sessionId: 'sess-a1' });
      await p2;
      // 第三轮：v3 翻转生效（下轮快照语义）
      resolvedProfile = { ...PROFILE_V2, model: 'deepseek-v4.1' };
      const p3 = mgr.deliver('r-fsd', 'turn three', 60_000);
      await Promise.resolve();
      meta = mgr.sessionStore.get('r-fsd');
      assert.equal(meta!.configVersion, 'v3');
      assert.equal(meta!.modelProfile!.model, 'deepseek-v4.1');
      settleTurn(proc, { ok: true, reply: 'r3', sessionId: 'sess-a1' });
      await p3;
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('重投（duplicate message_id）不算轮界：store 版本不动', async () => {
    const dir = tmpDataDir();
    try {
      const mgr = new SeatSessionManager() as any;
      const proc = fakeProc();
      mgr.procs.set('r-fsd', proc);
      let daemonVersion = 'v1';
      mgr.configVersionProvider = () => daemonVersion;
      const p1 = mgr.deliver('r-fsd', 'first', 60_000, 'daemon', 'msg-1');
      await Promise.resolve();
      settleTurn(proc, { ok: true, reply: 'r1', sessionId: 'sess-a1' });
      await p1;
      assert.equal(mgr.sessionStore.get('r-fsd')!.configVersion, 'v1');
      // 重投同 id：journal 幂等抑制提前 return——轮界检查零触发
      daemonVersion = 'v2';
      const r2 = await mgr.deliver('r-fsd', 'replay', 60_000, 'daemon', 'msg-1');
      assert.equal(r2.ok, false);
      assert.match(r2.error!, /duplicate_message_id/);
      assert.equal(mgr.sessionStore.get('r-fsd')!.configVersion, 'v1', '重投不算轮界·版本不动');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('state() 投影会话字段组（running/stopped 两形均带·真源单向）', async () => {
    const dir = tmpDataDir();
    try {
      const mgr = new SeatSessionManager() as any;
      const proc = fakeProc('r-fsd');
      mgr.procs.set('r-fsd', proc);
      mgr.configVersionProvider = () => 'v9';
      mgr.profileResolver = () => PROFILE_V1;
      const p1 = mgr.deliver('r-fsd', 'prime', 60_000);
      await Promise.resolve();
      settleTurn(proc, { ok: true, reply: 'r', sessionId: 'sess-a1' });
      await p1;
      const st = mgr.state().find((s: any) => s.seat === 'r-fsd');
      assert.equal(st!.configVersion, 'v9');
      assert.deepEqual(st!.modelProfile, PROFILE_V1);
      assert.ok(st!.turnBoundaryAt);
      // 无会话态席：字段组缺省不投影
      const other = mgr.state().find((s: any) => s.seat === 'r-cto');
      assert.equal(other!.configVersion, undefined);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
