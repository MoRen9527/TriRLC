// meeting 视图层轻件白盒（§1408+§1412 调形·§1501 呈现层重做随铸·视图纯函数面）
// 覆盖: renderMessages 消息流视图（空面/聊天流三层线性/seen diff [新]/老信 24h 分层/零卡片盒子）+
// renderRoster 单行状态条 IA 形（●在会/○候命灰标）+renderMembers 推导降级形（room 摘除）+
// handleSlashCommand 斜杠治理占位（/add /kick /leave 词面教学回）+
// memberChangeLines 成员变更系统行（加入/退出/增量）+
// MEETING_PROMPT ❯ 形+theme 零第二色源（TUI 文件零 ANSI 字面扫描）+
// pollMessages 轮询一次（端点/双头鉴权/rows 透传/降级态）+
// resolvePollMs 间隔解析（兜底三律：缺省/显式恒覆盖/非法落缺省）。
// readline 循环壳=薄壳手测档（CEO 手测=验收主线照 T1 先例）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderMessages, renderMembers, renderRoster, pollMessages, pollMembers, resolvePollMs, handleSlashCommand, memberChangeLines, filterGroupView, pollFlowState, resolveTuiWsUrl, connectionLabel, wsLegStateLine, activityLabel, formatPromptClearPrefix, claimSendReceipt, MEETING_PROMPT } from '../src/cli/thc-meeting-tui.js';
import { seatColor, C_WHITE, isTestKind, renderNewRows, renderMarkdownAnsi } from '../src/cli/thc-meeting.js';

test('TT-A1 renderMessages 消息流视图（§1501 聊天流形）：空面读数+三层线性+seen diff [新] 标注', () => {
  assert.match(renderMessages([]), /消息流空·0 条/);
  const rows = [
    { id: 'm-1', state: 'pending', kind: '派单', from_seat: 'm-cos', to_seat: 'ceo', subject: '急件', created_at: '2026-12-29T10:00:00+08:00' },
    { id: 'm-2', state: 'ruling_done', kind: '流转', from_seat: 'ceo', to_seat: 'm-coo', subject: '派工', created_at: '2026-12-29T11:00:00+08:00' },
  ];
  const all = renderMessages(rows);
  // §1544 三件形：身份> 行（首行人话·零 ● 零 re:）+dim 尾注（#id·state·HH:MM 机器账）
  assert.ok(all.includes(`${seatColor('ceo')}ceo\x1b[0m>\n  派工`), '发言行=身份> 头行+正文缩进（0.9.36 卡形分行·per-seat 色染·零 ● 零 re: 头行照守）');
  assert.ok(all.includes(`${seatColor('m-cos')}m-cos\x1b[0m>\n  急件`), '身份> 形照守（0.9.36 分行形）');
  assert.ok(!all.includes('[新]'), '零 seen 调用零 [新] 标注');
  assert.ok(!all.includes('→'), '→to 面零出（头行去形·§1544 件③）');
  assert.ok(!all.includes('\x1b[37m'), '正文零 white 包裹（正常前景·§1544 件②正文亮）');
  // dim 尾注形：#id·state·HH:MM（C_DIM 暗形·机器账在尾注）
  assert.ok(all.includes('\x1b[2m#m-1·pending·'), 'dim 尾注=#id·state·HH:MM（§1544 件②·msg_id 引用锚零去尾）');
  // seen diff：新到 [新]·已见零标注
  const seen = new Set(['m-1']);
  const diffed = renderMessages(rows, seen);
  assert.ok(!diffed.split('\n').some((l) => l.includes('急件') && l.includes('[新]')), '已见 m-1 发言行零 [新]');
  const ls = diffed.split('\n');
  assert.ok(ls.some((l) => l.includes('ceo') && l.includes('[新]')) && ls.some((l) => l.includes('派工')), '新到 [新] 标注头行+正文行照显（0.9.36 分行形·seatColor 染夹层零字面）');
  assert.match(diffed, /\n  \x1b\[2m#m-2·ruling_done·\d\d:\d\d\x1b\[0m/, 'dim 尾注照显（机器账在尾注）');
});

test('TT-A1b chat kind 词面摘除+body 续行 dim+信间空行节奏（§1504 件三）', () => {
  const rows = [
    { id: 'm-3', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '房聊发言', body: '正文续行内容', created_at: '2026-12-29T10:30:00+08:00' },
  ];
  const all = renderMessages(rows);
  assert.ok(!all.includes('chat '), 'kind=chat 词面零出（聊天流主体冗余摘除）');
  assert.ok(all.includes(`${seatColor('ceo')}ceo\x1b[0m>\n  房聊发言`), 'chat 信发言行照显（身份> 头行+正文缩进·0.9.36 分行形）');
  assert.match(all, /\n  正文续行内容/, 'body 并入正文渲染（markdown 面·§1544 件①·工⑤卡续行两空格缩进）');
  assert.match(all, /\n  \x1b\[2m#m-3·pending·/, 'dim 尾注照守');
  // 信间空行节奏（两活跃信间 \n\n·CC 排版）
  const two = renderMessages([
    { id: 'a', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: 's1', created_at: '2026-12-29T10:00:00+08:00' },
    { id: 'b', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: 's2', created_at: '2026-12-29T10:05:00+08:00' },
  ]);
  assert.ok(two.includes('\n\n'), '信间空行分隔（排版节奏）');
});

test('TT-A2 老信分层不混排（§1504 件二改铸=自然日界）：今日活跃/昨日及更早往期折叠计数', () => {
  const now = Date.parse('2026-12-29T12:00:00+08:00');
  const rows = [
    { id: 'm-old', state: 'closed', kind: '流转', from_seat: 'm-cos', to_seat: 'ceo', subject: '昨日老信', created_at: '2026-12-28T10:00:00+08:00' },  // 昨日→往期
    { id: 'm-new', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '今日新信', created_at: '2026-12-29T11:30:00+08:00' },  // 今日→活跃
  ];
  const all = renderMessages(rows, undefined, now);
  const pastIdx = all.indexOf('── 往期');
  const newIdx = all.indexOf('今日新信');
  const oldIdx = all.indexOf('昨日老信');
  assert.ok(pastIdx >= 0, '往期段分隔头在（日期+条数摘要形·§1536）');
  assert.ok(newIdx >= 0 && pastIdx >= 0 && oldIdx >= 0, '两信均在面');
  assert.ok(newIdx < pastIdx && pastIdx < oldIdx, '今日活跃段在前·往期段折叠置底·老信零混入活跃流（顺序断言）');
  assert.match(all, /\x1b\[2m── 往期（12-28 及更早·1 件）──\x1b\[0m/, '折叠段标题=日期+条数 dim token（§1536 形·N 件=1）');
  // 跨日界判据语义差实锚（问②）：昨日 22:0x 信（<24h 窗但跨日历日）=往期段（§1501 24h 界下曾误活跃段）
  const lateNight = renderMessages([
    { id: 'm-ln', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '昨夜 22 点信', created_at: '2026-12-28T22:00:00+08:00' },
  ], undefined, now);
  assert.match(lateNight, /── 往期（12-28 及更早·1 件）──/, '昨日 22:0x 信入往期段（跨日历日·CEO 直觉「昨天的=老」对齐）');
  // 纯活跃面零往期头
  const fresh = renderMessages([{ id: 'm-n', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '今信', created_at: '2026-12-29T11:00:00+08:00' }], undefined, now);
  assert.ok(!fresh.includes('往期'), '纯活跃面零往期段头');
  // 无时戳信=活跃面（NaN 零分层·如实）
  const noTs = renderMessages([{ id: 'm-x', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '无时戳信' }], undefined, now);
  assert.ok(!noTs.includes('往期'), 'created_at 缺=活跃面（不误判老信）');
});

test('TT-A3 线性文本流形断言（门判据③）：零卡片零盒子零表格框字符', () => {
  const rows = [
    { id: 'm-1', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: 's1', created_at: '2026-12-29T10:00:00+08:00' },
    { id: 'm-2', state: 'ruling_done', kind: '派单', from_seat: 'm-cos', to_seat: 'ceo', subject: 's2', body: 'b2', created_at: '2026-12-29T10:01:00+08:00' },
  ];
  const all = renderMessages(rows);
  for (const ch of ['│', '┌', '┐', '└', '┘', '├', '┤', '╔', '║', '═', '╭', '╮']) {
    assert.ok(!all.includes(ch), `框字符零出（线性文本流·禁 ${ch}）`);
  }
  assert.ok(all.split('\n').every((l) => !l.includes('|')), '表格竖线零出');
});

test('TT-B1 成员单行状态条 IA 形（§1501 ②+§1537 三值扩位）：零游标=○候命零虚标/灰标逐字', () => {
  const members = [{ seat: 'ceo' }, { seat: 'c-duty-cos' }, { seat: 'c-duty-coo', status: 'standby' }];
  const line = renderRoster(members);
  assert.equal(line, `成员: ceo○候命 c-duty-cos○候命 \x1b[2mc-duty-coo○候命\x1b[0m`, '零游标=○候命（§1537 如实不虚标·灰态 §1446 照守）');
  assert.match(renderRoster([]), /成员: （名录空/, '空名录如实注');
  // 零旧形断言（§1475 在册 N 席/role 括注退役——IA 正形一行式简形）
  assert.ok(!line.includes('在册'), '「在册 N 席」旧形零出');
  assert.ok(!line.includes('('), 'role 括注零出（IA 逐字形）');
});

test('TT-B2 推导降级形（members 拉败兜底）：room 摘除+降级标注', () => {
  const rows = [
    { id: 'm-1', from_seat: 'ceo', to_seat: 'room' },
    { id: 'm-2', from_seat: 'm-cos', to_seat: 'ceo' },
    { id: 'm-3', from_seat: 'room', to_seat: 'm-coo' },
  ];
  const line = renderMembers(rows);
  assert.match(line, /成员（消息流推导降级）: ceo● m-coo● m-cos●/, 'room 摘除（广播目标非席位）+去重排序');
  assert.match(renderMembers([]), /成员面空/);
});

test('TT-E1 房间准入双维复合滤（§1504 件一+§1506 第四件：to∈{room,caller} ∧ from∈名录）', () => {
  const rows = [
    { id: 'r1', from_seat: 'c-duty-cos', to_seat: 'room', subject: '成员 room 广播' },
    { id: 'r2', from_seat: 'c-duty-coo', to_seat: 'ceo', subject: '成员发给我的信' },
    { id: 'r3', from_seat: 'ceo', to_seat: 'room', subject: '我发的 room 广播' },
    { id: 'r4', from_seat: 'm-cos', to_seat: 'm-cto', subject: '他席间信件信' },
    { id: 'r5', from_seat: 'm-cos', to_seat: 'room', subject: '非成员 room 广播（m-cos 自测信形实锚）' },
    { id: 'r6', from_seat: 'm-cto', to_seat: 'ceo', subject: '非成员发给我的信' },
    { id: 'r7', from_seat: 'c-duty-coo', to_seat: 'c-duty-cos', subject: '成员间信件信（双非 room/caller）' },
  ];
  const view = filterGroupView(rows, 'ceo');
  assert.deepEqual(view.map((r) => r.id), ['r1', 'r2', 'r3'], '成员 room 在+成员发 caller 在+caller room 发在·非成员信结构性零入（r5/r6·白盒实锚案）+他席信件信零入（r4）+成员间信件信零入（r7）');
  // caller 参数化（fromSeat 注入·自显名录——r7 在此形=成员发给我的信 to=caller 命中）
  const viewCos = filterGroupView(rows, 'c-duty-cos');
  assert.deepEqual(viewCos.map((r) => r.id), ['r1', 'r3', 'r7'], 'caller=c-duty-cos：成员 room 在+room 广播在+成员发我的信在·非成员信零入（caller 参数化）');
  // 名录注入缝（零硬编码·council-members.json 运行时缓存真源）
  const custom = filterGroupView(rows, 'ceo', new Set(['m-cos']));
  assert.deepEqual(custom.map((r) => r.id), ['r5'], '自定义名录注入（m-cos 在册形准入·零硬编码）');
  assert.deepEqual(filterGroupView([], 'ceo'), [], '空面透传');
});

test('TT-E1b kind∈{smoke,test} 滤（§1506 第四件·新立条款随卷注）', () => {
  // 纯函数面
  assert.equal(isTestKind('smoke'), true);
  assert.equal(isTestKind('test'), true);
  assert.equal(isTestKind('chat'), false);
  assert.equal(isTestKind('验锚'), false);
  assert.equal(isTestKind(undefined), false);
  // 流面集成（smoke 标题滤并存零冲突）
  const ts = '2026-12-29T10:00:00+08:00';
  const rows = [
    { id: 'k1', state: 'pending', kind: 'test', from_seat: 'ceo', to_seat: 'room', subject: '施工自测信', created_at: ts },
    { id: 'k2', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '正常信', created_at: ts },
    { id: 'k3', state: 'pending', kind: 'smoke', from_seat: 'ceo', to_seat: 'room', subject: '探针信', created_at: ts },
  ];
  const all = renderMessages(rows);
  assert.ok(!all.includes('施工自测信'), 'kind=test 信零出（施工自测信封面标注惯例滤）');
  assert.ok(!all.includes('探针信'), 'kind=smoke 信零出（§1475 线并存）');
  assert.match(all, /正常信/, '正常信零误伤');
});

test('TT-E2 per-seat 色稳定映射（§1504 件三·djb2 零硬编码）', () => {
  const c1 = seatColor('ceo');
  assert.equal(seatColor('ceo'), c1, '同 seat 恒同色（稳定映射）');
  assert.ok(c1.startsWith('\x1b['), '值域=ANSI 色码（pool 内取值）');
  assert.equal(seatColor(undefined), seatColor(''), '空安全（undefined/空串同色零炸）');
  // 零硬编码语义映射：本文件零 seat 名字面→色直配（SEAT_COLOR_POOL=纯色族表·映射=djb2 散取模）
  // 分散性抽勘（六色池多 seat 不全同色——非全恒等映射）
  const seats = ['ceo', 'c-duty-cos', 'c-duty-coo', 'm-cto', 'm-fsd', 'm-cos', 'm-coo', 'sde'];
  const distinct = new Set(seats.map((s) => seatColor(s)));
  assert.ok(distinct.size >= 3, '色分实际分散（≥3 色·非退化为单色恒映射）');
});

test('TT-F1 renderNewRows 增量形（§1508 第五件·append-only 拆形）', () => {
  const ts = '2026-12-29T10:00:00+08:00';
  const rows = [
    { id: 'n1', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '新到信甲', created_at: ts },
    { id: 'n2', state: 'pending', kind: 'chat', from_seat: 'c-duty-cos', to_seat: 'room', subject: '新到信乙', created_at: ts },
  ];
  // 空新到=零出（空串零打印·旧屏零触）
  assert.equal(renderNewRows([], new Set()), '');
  assert.equal(renderNewRows(rows, new Set(['n1', 'n2'])), '', '已见行零出（append-only 单元）');
  // 新到块形：全 [新] 标注+聊天流形照守（色染/正文主色）
  const block = renderNewRows(rows, new Set(['n1']));
  assert.ok(block.includes('新到信乙'), '新到行出');
  assert.ok(!block.includes('新到信甲'), '已见行零混入（seen diff 筛）');
  assert.ok(block.includes('[新]'), '新到=全 [新] 标注');
  assert.ok(block.includes(`${seatColor('c-duty-cos')}c-duty-cos`), '质感全链照守（per-seat 色染）');
  // 跨日界分段照守（新到的昨日信=补投形·段头随行）
  const late = renderNewRows([{ id: 'n3', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '昨日补投信', created_at: '2026-12-28T22:00:00+08:00' }], new Set(), Date.parse('2026-12-29T12:00:00+08:00'));
  assert.match(late, /── 往期（12-28 及更早·1 件）──/, '新到昨日信入往期段（日界分段照守）');
});

test('TT-F2 append-only 门判据①②：发送回显 msg_id 预 seen→下拍零流内追加+同信零二次显', () => {
  const ts = '2026-12-29T10:00:00+08:00';
  const sent = { id: 'self-1', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '我发的信', created_at: ts };
  // 门判据①形：发送回显一行后 msg_id 预 seen（TUI handler 接线语义）——下拍 poll 该信零追加
  const seenAfterSend = new Set(['self-1']);
  assert.equal(renderNewRows([sent], seenAfterSend), '', '发送后 msg_id 预 seen→下拍零流内追加（回显即显形·旧屏零重绘）');
  // 门判据②形：两 poll 周期零重复——首拍 seen.add 后二拍零出
  const seen = new Set<string>();
  const first = renderNewRows([sent], seen);
  assert.ok(first.includes('我发的信'), '首拍新到出');
  for (const id of ['self-1']) seen.add(id);   // draw() 尾 seen.add 接线语义
  assert.equal(renderNewRows([sent], seen), '', '次拍同信零出（零二次显·seen 语义保持）');
});

test('TT-F3 append-only 门判据③：历史段首绘一次零重绘（seen 全填后增量=空）', () => {
  const now = Date.parse('2026-12-29T12:00:00+08:00');
  const historyRows = [
    { id: 'h1', state: 'closed', kind: '流转', from_seat: 'c-duty-cos', to_seat: 'ceo', subject: '昨日老信', created_at: '2026-12-28T10:00:00+08:00' },
    { id: 'h2', state: 'pending', kind: 'chat', from_seat: 'c-duty-coo', to_seat: 'room', subject: '今晨信', created_at: '2026-12-29T08:00:00+08:00' },
  ];
  // 首绘=renderMessages 全量（含往期段）
  const fullView = renderMessages(historyRows, new Set(), now);
  assert.match(fullView, /── 往期（12-28 及更早·1 件）──/, '首绘含历史段');
  // 首绘后 seen 全填（draw() 尾接线语义）→后续拍增量=空串（历史段零重出·状态条零重绘）
  const seenAfterFirstDraw = new Set(['h1', 'h2']);
  assert.equal(renderNewRows(historyRows, seenAfterFirstDraw, now), '', '后续 poll 零往期段重出（历史段首绘一次）');
});

test('TT-G1 合一区组合语义（§1512·区级零重复+跨区 msg_id 单现+历史信零 [新]）', () => {
  const now = Date.parse('2026-12-29T12:00:00+08:00');
  const rows = [
    { id: 'u1', state: 'closed', kind: '流转', from_seat: 'c-duty-cos', to_seat: 'ceo', subject: '昨日历史信', created_at: '2026-12-28T10:00:00+08:00' },
    { id: 'u2', state: 'pending', kind: 'chat', from_seat: 'c-duty-coo', to_seat: 'room', subject: '今晨信', created_at: '2026-12-29T08:00:00+08:00' },
  ];
  // 合一区首绘全量（历史段+活跃段一次成形·零尾段独立区·零 seen 参=历史恢复面零 [新]）
  const seen = new Set<string>();
  const firstPaint = renderMessages(rows, undefined, now);
  assert.match(firstPaint, /── 往期（12-28 及更早·1 件）──/, '首绘全量含历史段（入会恢复面）');
  assert.ok(!firstPaint.includes('[新]'), '历史信零 [新]（首绘面·误标实锚根除）');
  // seen 全量入集（draw() 尾接线语义）→增量零重出（同信单现·四卡形根除）
  for (const r of rows) seen.add(String(r.id));
  assert.equal(renderNewRows(rows, seen, now), '', '同信零重出（区级零重复·跨区 msg_id 单现——尾段区废除后零第二区）');
  // 真新到信才 [新]（发新信零误标形）
  const freshBlock = renderNewRows([{ id: 'u3', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '刚发的信', created_at: '2026-12-29T11:55:00+08:00' }], seen, now);
  assert.ok(freshBlock.includes('[新]'), '真新到信 [新] 标注照守');
  assert.ok(!freshBlock.includes('历史信'), '历史信零混入增量块');
});

test('TT-G2 合一区源级断言（§1512·TUI 面零尾段区消费——fetchJournalTail 摘除）', () => {
  // TUI 文件零 fetchJournalTail 字面（尾段区废除·合一区形——CLI join 单命令面另行消费照役）
  const tuiSrc = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(!tuiSrc.includes('fetchJournalTail'), 'TUI 面零尾段区消费（独立区摘除·零跨区复显结构性消除）');
  assert.ok(tuiSrc.includes('renderNewRows'), 'append-only 增量形照役（0.9.10 形回归）');
  // append-only 四断言照役回归（TT-F 族引）+区级断言（TT-G1）——壳面循环域纯函数组合全覆盖
});

test('TT-C1 斜杠治理占位（§1501 ④门判据·/add /kick /leave 词面教学回零进广播）', () => {
  assert.match(handleSlashCommand('/add c-duty-fsd')!, /〔候排〕\/add 治理动作一期词面占位·TriMEM 面 T2 候排/);
  assert.match(handleSlashCommand('/kick ceo')!, /〔候排〕\/kick/);
  assert.match(handleSlashCommand('/leave')!, /〔候排〕\/leave/);
  assert.equal(handleSlashCommand('/list'), undefined, '现役斜杠零拦（/list 照役）');
  assert.equal(handleSlashCommand('/quit'), undefined, '/quit 照役');
  assert.equal(handleSlashCommand('普通发言'), undefined, '非斜杠零拦（走自然语三态）');
  assert.equal(handleSlashCommand('/adddd'), undefined, '前缀近似词零误拦（\\b 词界）');
  assert.equal(handleSlashCommand('@ceo 你好'), undefined, '@定向零拦（§1489 照守）');
});

test('TT-C2 成员变更流内系统行（IA §二·[成员] X 加入/退出·增量 diff）', () => {
  // 增量：A 在→A+B
  const lines1 = memberChangeLines(new Set(['ceo']), [{ seat: 'ceo' }, { seat: 'c-duty-fsd' }]);
  assert.deepEqual(lines1, ['[成员] c-duty-fsd 加入']);
  // 退出：A+B→B
  const lines2 = memberChangeLines(new Set(['ceo', 'c-duty-fsd']), [{ seat: 'c-duty-fsd' }]);
  assert.deepEqual(lines2, ['[成员] ceo 退出']);
  // 双向同时（加入行先·退出行后·各段内排序确定性）
  const lines3 = memberChangeLines(new Set(['b', 'a']), [{ seat: 'c' }, { seat: 'a' }]);
  assert.deepEqual(lines3, ['[成员] c 加入', '[成员] b 退出']);
  // 首拍初始化语义（prev 空=全量加入候选——壳面 memberInit 拦·纯函数如实产出）
  const lines4 = memberChangeLines(new Set(), [{ seat: 'ceo' }, { seat: 'm-cos' }]);
  assert.deepEqual(lines4, ['[成员] ceo 加入', '[成员] m-cos 加入']);
  // 零变更零出
  assert.deepEqual(memberChangeLines(new Set(['ceo']), [{ seat: 'ceo' }]), []);
});

test('TT-C3 ❯ 输入面 prompt（§1501 ③·CC 同构）+theme 零第二色源（门判据①·TUI 文件零 ANSI 字面）', () => {
  assert.equal(MEETING_PROMPT, '❯ ', '单行 ❯ prompt（替现役 meeting> 形）');
  // TUI 文件零 ANSI 字面（token 一律 import 自 thc-meeting C_*·theme 单源）
  const tuiSrc = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  const ansiLiterals = tuiSrc.match(/'\\x1b\[/g) ?? [];
  assert.equal(ansiLiterals.length, 0, 'thc-meeting-tui.ts 零 ANSI 字面定义（import C_* 单源消费）');
  assert.ok(tuiSrc.includes("from './thc-meeting.js'"), 'token 消费面=thc-meeting import');
});

test('TT-D1 pollMessages 轮询一次：GET messages 端点+双头鉴权+rows 透传+降级态', async () => {
  const calls: { url: string; headers?: Record<string, string> }[] = [];
  const fetchFn = (async (url: unknown, init?: { headers?: Record<string, string> }) => {
    calls.push({ url: String(url), headers: init?.headers });
    return { ok: true, status: 200, json: async () => ({ ok: true, messages: [{ id: 'm-1' }] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await pollMessages({ fetchFn, token: 'tk', fromSeat: 'ceo' });
  assert.equal(r.exitCode, 0);
  assert.equal(r.rows?.length, 1);
  assert.equal(r.rows?.[0]?.id, 'm-1');
  assert.match(calls[0]!.url, /\/v1\/council\/messages$/);
  assert.equal(calls[0]!.headers?.['x-tos-caller'], 'ceo');
  assert.equal(calls[0]!.headers?.['x-tos-caller-token'], 'tk');
  // 降级态（unreachable 零静默假成功）
  const failFn = (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch;
  const rf = await pollMessages({ fetchFn: failFn, token: 't' });
  assert.equal(rf.exitCode, 3);
  assert.match(rf.output, /TCOS unreachable/);
});

test('TT-D2 resolvePollMs 兜底三律：缺省 5000/显式恒覆盖/非法落缺省（下限 1s）', () => {
  assert.equal(resolvePollMs(undefined), 5000);
  assert.equal(resolvePollMs('8000'), 8000, '显式配置恒覆盖');
  assert.equal(resolvePollMs('500'), 5000, '低于下限 1s 落缺省（防打爆）');
  assert.equal(resolvePollMs('abc'), 5000, '非法落缺省');
});

test('TT-D3 pollMembers 名录端点：GET members+rows 透传+降级态', async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: unknown) => {
    calls.push(String(url));
    return { ok: true, status: 200, json: async () => ({ ok: true, members: [{ seat: 'ceo' }] }) } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await pollMembers({ fetchFn, token: 'tk', fromSeat: 'ceo' });
  assert.equal(r.exitCode, 0);
  assert.equal(r.rows?.length, 1);
  assert.match(calls[0]!, /\/v1\/council\/members$/);
  const failFn = (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch;
  const rf = await pollMembers({ fetchFn: failFn, token: 't' });
  assert.equal(rf.exitCode, 3);
  assert.match(rf.output, /members 拉取失败/);
});

// ── 0.9.13 件三随铸（❯ 提示符重绘修·输入阻断级——CEO 手测观察③）──

test('TT-H1 追加点 ❯ 重绘源级断言（0.9.13 件三·draw 增量/变更两 out 点后 rl.prompt() 在）', () => {
  // 源级断言（readline 域白盒弱——照 TT-G2 扫描形）：draw() 两追加点（成员变更行/增量块）后 rl.prompt() 调用在
  const tuiSrc = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  const drawSeg = tuiSrc.slice(tuiSrc.indexOf('const draw = async'), tuiSrc.indexOf('const rl = createInterface'));
  assert.ok(/if \(increment\) \{ emitLine\(increment, true\); \}/.test(drawSeg), '增量追加点经 emitLine 清 ❯ 后重绘（0.9.40 activity/prompt 行首清净+输入面不断流）');
  assert.ok(/for \(const line of changes\) emitLine\(`\$\{C_GRAY\}\$\{line\}\$\{C_RESET\}`, true\);/.test(drawSeg), '成员变更追加点经 emitLine 清 ❯ 后重绘（同形）');
});

// ── 0.9.14 随铸（§1536 正序统一+§1537 已读 A 形·CPO 两卷 698b586ae/7575dca13 照卷）──

test('TT-J1 正序统一（§1536 件一）：wire DESC→视图 ASC 旧上新下+段内正序+流尾追加照守', () => {
  const now = Date.parse('2026-12-30T12:00:00+08:00');
  // wire DESC 序输入（最新在前·server listLog wire 照守）
  const rows = [
    { id: 'w3', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '最新信丙', created_at: '2026-12-30T11:30:00+08:00' },
    { id: 'w2', state: 'pending', kind: 'chat', from_seat: 'c-duty-cos', to_seat: 'room', subject: '今日信乙', created_at: '2026-12-30T09:00:00+08:00' },
    { id: 'w1', state: 'closed', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '昨日信甲', created_at: '2026-12-29T10:00:00+08:00' },
  ];
  const all = renderMessages(rows, undefined, now);
  const p2 = all.indexOf('今日信乙');
  const p3 = all.indexOf('最新信丙');
  assert.ok(p2 >= 0 && p3 > p2, '活跃段内 ASC 旧上新下（乙<丙——新在下·往史上翻）');
  // 折叠=空间管理非顺序例外：往期段（甲）折叠置底·段内正序
  const pastHead = all.indexOf('── 往期');
  const p1 = all.indexOf('昨日信甲');
  assert.ok(pastHead > p3, '往期折叠段置底（流尾=今日活跃段）');
  assert.ok(p1 > pastHead, '往期段内甲在折叠段头后（段内正序·旧上新）');
});

test('TT-J2 折叠段标题=日期+条数摘要（§1536 照 CPO 卷·§1512 分层行照守）', () => {
  const now = Date.parse('2026-12-30T12:00:00+08:00');
  const rows = [
    { id: 'p1', state: 'closed', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '老信一', created_at: '2026-12-28T10:00:00+08:00' },
    { id: 'p2', state: 'closed', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '老信二', created_at: '2026-12-29T10:00:00+08:00' },
  ];
  const all = renderMessages(rows, undefined, now);
  assert.match(all, /── 往期（12-29 及更早·2 件）──/, '折叠标题=日期（昨日 MM-DD）+条数（N 件）摘要形');
});

test('TT-K1 已读 A 形三值（§1537 件二）：●已读至#id/○候命/灰 §1446+轮转判渲染侧', () => {
  // 三值形态：已读（游标≥latest）/候命（游标落后或缺·如实不虚标）/灰（standby 照守）
  const members = [
    { seat: 'ceo', last_received: 'CV-20261229-f405' },
    { seat: 'c-duty-cos', last_received: 'CV-20261229-f100' },   // 落后 latest→候命
    { seat: 'c-duty-coo' },                                       // 游标缺→候命（零虚标）
    { seat: 'c-duty-fsd', status: 'standby' },                    // 灰态照守
  ];
  const line = renderRoster(members, 'CV-20261229-f405');
  assert.match(line, /ceo●已读至#CV-20261229-f405/, '已读态=●已读至#游标');
  assert.match(line, /c-duty-cos○候命/, '落后 latest=○候命（轮转判·新广播未达如实）');
  assert.match(line, /c-duty-coo○候命/, '游标缺=○候命（零虚标）');
  assert.match(line, /\x1b\[2mc-duty-fsd○候命\x1b\[0m/, '灰态 dim 照守（§1446）');
  // 轮转：新广播后同席游标相等→翻回已读（收到再翻）
  const line2 = renderRoster([{ seat: 'c-duty-cos', last_received: 'CV-20261229-f500' }], 'CV-20261229-f500');
  assert.match(line2, /c-duty-cos●已读至#CV-20261229-f500/, '收到再翻已读（游标进到位）');
  // 零 latest 基线（无 room 信面）=游标有即已读（零虚标风险——真实游标）
  const line3 = renderRoster([{ seat: 'ceo', last_received: 'CV-x' }], undefined);
  assert.match(line3, /ceo●已读至#CV-x/, '零 latest 基线=已读照标（游标真实面）');
});

// ── 0.9.15 三件随铸（§1544 定形卷 W53/cpo-supreme-tui-presentation-20261230.md 照卷）──

test('TT-M1 markdown 三形（§1544 件①）：加粗 bold/代码块等宽保形/表格列对齐+降级裸文兜底', () => {
  // 加粗：**text**→ANSI bold（\x1b[1m..\x1b[22m）
  assert.equal(renderMarkdownAnsi('前文 **加粗词** 后文'), '前文 \x1b[1m加粗词\x1b[22m 后文', '加粗 ANSI bold');
  // 代码块：``` 围栏内原样行缩进保形（零渲染·终端缺省等宽）
  const code = renderMarkdownAnsi('```ts\nconst x = 1;  **非加粗**\n```');
  assert.ok(code.includes('const x = 1;  **非加粗**'), '代码块内原样保形（零 markdown 渲染·等宽）');
  assert.ok(!code.includes('\x1b[1m'), '代码块内零加粗渲染（保形照守）');
  // 表格：|a|b| 列宽对齐（分隔行零出）·0.9.37 ● 撤（消息流无工具动作语义·语义实锚回修）·缩进照守
  const tbl = renderMarkdownAnsi('| 名称 | 数量 |\n|---|---|\n| 甲 | 1 |\n| 长名称乙 | 22 |');
  const tblLines = tbl.split('\n');
  assert.equal(tblLines.length, 3, '表格三行=表头+两数据行（0.9.37 ● 行撤·分隔行零出照守）');
  assert.ok(!tbl.includes('●'), '消息流零 ●（0.9.37 语义回修·● 归位工具动作行）');
  assert.ok(tblLines[0]!.includes('名称'), '表头行在');
  assert.ok(tblLines[1]!.indexOf('甲') < tblLines[1]!.indexOf('1'), '列对齐（EAW 显示宽 pad·bug④ 照守）');
  // bug④ 实锚断言（EAW 显示列度量——pad 补显示宽·终端列对齐=真目标非字符串 idx）
  const dispCol = (line: string, ch: string): number => {
    let w = 0;
    for (const c of line.slice(0, line.indexOf(ch))) w += c.codePointAt(0)! > 0xffff || (c >= '\u1100' && c <= '\u9fff') || (c >= '\uac00' && c <= '\ud7af') || (c >= '\u3000' && c <= '\u30ff') ? 2 : 1;
    return w;
  };
  assert.equal(dispCol(tblLines[0]!, '数'), dispCol(tblLines[1]!, '1'), 'bug④ 实锚照守：表头/数据行第二列起点显示列对齐（EAW pad·列首字符度量）');
  // 降级裸文兜底（宁裸文不错排——try/catch 全包裹面·异常输入零炸零错排）
  assert.equal(renderMarkdownAnsi('普通裸文'), '普通裸文', '裸文直通');
  assert.ok(!renderMarkdownAnsi('纯正文一段').includes('●'), '正文段零符号（0.9.37 语义回修·全撤照守）');
});

test('TT-M2 dim 层级断言（§1544 件②合成面）：正文正常前景+元信息 C_DIM 集+系统行纯文本照守', () => {
  const rows = [
    { id: 'd1', state: 'pending', kind: 'chat', from_seat: 'ceo', to_seat: 'room', subject: '正文发言', body: '**加粗体**', created_at: new Date().toISOString() },
  ];
  const all = renderMessages(rows);
  assert.ok(all.includes('正文发言'), '正文正常前景（零色包裹·人的话在前在亮·正文词判——seatColor 染夹层零字面）');
  assert.ok(!all.includes('\x1b[37m'), '零 white 包裹（§1544 件②翻转——正文=正常前景色）');
  assert.ok(all.includes('\x1b[2m#d1·pending·'), '元信息 C_DIM 集（#id·pending·时间戳机器账暗）');
  assert.ok(all.includes('\x1b[1m加粗体\x1b[22m'), 'body markdown 渲染面在（bold 语义色=渲染器语义非正文包裹）');
  // @语义零稀释：渲染面零 @ 加注（@保留点名 §1486——mapNaturalToAction 照守零动）
  assert.ok(!all.includes('@ceo>'), '渲染面零 @ 前缀（身份> 形·@语义零稀释照守）');
});

// ── 0.9.16 三件随铸（§1550 r2 卷照卷·两档亮度封顶）──

test('TT-N1 定向信三视图（§1550 件①）：当事人全卡/无关席一行知悉/已读态+零正文摘录', () => {
  const now = Date.now();
  const rows = [
    { msg_id: 't1', from_seat: 'ceo', to_seat: 'c-duty-coo', kind: 'chat', subject: '定向给 coo 的信', body: '正文细节', created_at: new Date().toISOString() },
    { msg_id: 't2', from_seat: 'm-cos', to_seat: 'room', kind: 'chat', subject: 'room 广播照守', created_at: now && new Date().toISOString() },
  ];
  // 无关席视角（caller=m-cos——t1 双非当事人→暗一行·零正文摘录）
  const vCos = renderMessages(rows, undefined, now, { caller: 'm-cos', readCursors: new Map() });
  assert.match(vCos, /\x1b\[2m· ceo→c-duty-coo 已发送\x1b\[0m/, '无关席=暗一行知悉态（零正文摘录）');
  assert.ok(!vCos.includes('正文细节'), '无关席零正文（最小知情照守）');
  assert.match(vCos, /room 广播照守/, 'room 信全卡照守（广播模型零收敛·正文词判——seatColor 染夹层）');
  // 当事人视角（caller=c-duty-coo=t1 的 to→全卡照旧）
  const vCoo = renderMessages(rows, undefined, now, { caller: 'c-duty-coo', readCursors: new Map() });
  assert.match(vCoo, /正文细节/, '当事人全卡（正文细节在·to 席视角照守）');
  assert.ok(!vCoo.includes('· ceo→c-duty-coo'), '当事人零暗行收敛（全卡照守）');
  // 已读态（to 席游标≥t1→行显已读）
  const vRead = renderMessages(rows, undefined, now, { caller: 'm-cos', readCursors: new Map([['c-duty-coo', 't1']]) });
  assert.match(vRead, /· ceo→c-duty-coo 已读\x1b\[0m/, '已读态行显（§1537 同族暗色·零逐信）');
});

test('TT-N2 引用行换行+暗色序列（§1550 件③）：re: 行暗→换行→席> 正文正常色', () => {
  const rows = [
    { msg_id: 'r1', from_seat: 'c-duty-cos', to_seat: 'room', kind: 'chat', subject: 're: @m-cos #CV-405', body: '应答正文', created_at: new Date().toISOString() },
  ];
  const all = renderMessages(rows);
  const lines = all.split('\n');
  assert.match(lines[0]!, /\x1b\[2mre: @m-cos #CV-405\x1b\[0m/, '引用行首=暗色（re: 前缀记号自标识照守）');
  assert.match(lines[1]!, /\x1b\[\d\dm?c-duty-cos\x1b\[0m>/, '换行后席> 头行（正常色·与引用行分层）');
  assert.match(lines[2]!, /^  应答正文/, '正文块全缩进（0.9.36 分行形）');
});

test('TT-N3 两档亮度审计（§1550 总纲）：全件亮度清单零三档——内容亮/非内容暗（GRAY+DIM=暗档）', () => {
  const now = Date.now();
  const rows = [
    { msg_id: 'a1', from_seat: 'ceo', to_seat: 'room', kind: 'chat', subject: '**亮正文**', created_at: new Date().toISOString() },
    { msg_id: 'a2', from_seat: 'm-cos', to_seat: 'c-duty-coo', kind: 'chat', subject: '定向', created_at: new Date().toISOString() },
  ];
  const all = renderMessages(rows, undefined, now, { caller: 'm-cos', readCursors: new Map() });
  // 暗档=C_GRAY(\x1b[90m)+C_DIM(\x1b[2m)+C_RESET 复位——亮档=正常/seatColor/黄绿状态色/bold
  // 零三档=零中间亮度码（90~97 系外零新增暗色·零 \x1b[2;3 复合形）
  const codes = [...new Set((all.match(/\x1b\[[0-9;]*m/g) ?? []))];
  const allowed = new Set(['\x1b[33m', '\x1b[32m', '\x1b[2m', '\x1b[90m', '\x1b[1m', '\x1b[22m', '\x1b[0m', '\x1b[36m', '\x1b[35m', '\x1b[34m', '\x1b[31m', '\x1b[37m']);
  for (const c of codes) assert.ok(allowed.has(c), `色码白名单内（两档封顶·零三档——零外码 ${JSON.stringify(c)}）`);
  assert.ok(codes.includes('\x1b[90m') || codes.includes('\x1b[2m'), '暗档在（非内容归暗）');
});

// ── §1558 拍③随铸（TUI ws 订阅+流式 chunk 渲染器形）──

test('TT-W1 TUI ws 订阅通道判据（§1606 件②随翻：零配=缺省 ws 主链·resolveTuiWsUrl 正形·显式空串=poll 照守）', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(src.includes('resolveTuiWsUrl(process.env.THC_TUI_COUNCIL_WS_URL)'), 'ws 通道 env 判据在（翻转正形·零硬编码同族）');
  assert.ok(!src.includes("THC_TUI_COUNCIL_WS_URL ?? ''"), '旧零配回退词面全摘（翻转后判据=resolveTuiWsUrl 纯函数·TT-Xa 四断言承）');
  assert.ok(src.includes('renderNewRows(partitionFinalRows([ev.message], seen, finalByRef, seenFinalByRef), seen, undefined, selfViewOpts())'), 'ws 推→定稿对滤→增量管道直喂（0.9.31+0.9.40：partitionFinalRows+selfViewOpts 透传 caller·自消息单行回执同构）');
  assert.ok(src.includes('〔连接〕ws 已恢复'), '通道开系统行在（§1617 件一恢复词面族·暗色系统行照守）');
});

test('TT-W2 chunk 逐显渲染器形（§1558 拍③·行内增长+append-only 语义保持）', async () => {
  const { chunkStreamAppend, renderChunkLive, renderChunkFinal } = await import('../src/cli/thc-meeting.js');
  // chunk 追加=缓冲拼接（同 msg_id 行内增长基元·零重绘旧行）
  let st = { msgId: 'CV-1', from: 'c-duty-cos', buffer: '' };
  st = chunkStreamAppend(st, '收到');
  st = chunkStreamAppend(st, '·这就');
  st = chunkStreamAppend(st, '办');
  assert.equal(st.buffer, '收到·这就办', 'chunk 缓冲拼接（行内增长）');
  // 活行指示形（dim·零入史零落 seen——流式活动指示照守）·0.9.37：·回形（chunk 流非工具动作·● 语义不适用）
  const live = renderChunkLive(st);
  assert.match(live, /\x1b\[2m· daemon> 收到·这就办/, '活行指示形 dim（0.9.37 · 形·零 ●）');
  // 定稿=身份> 头行 append-only 落史（活行零污染照守）·0.9.37：● 前缀撤（语义回修·分行形照守）
  const final = renderChunkFinal(st);
  assert.match(final, /\x1b\[\d\dm?c-duty-cos\x1b\[0m>\n  收到·这就办/, '定稿=身份> 头行+正文缩进（append-only 落史·活行零污染·0.9.37 ● 撤分行形照守）');
  assert.ok(!final.includes('●'), '定稿零 ●（0.9.37 语义回修）');
  // append-only 语义保持断言：定稿后 buffer 面不重排（chunk 序=拼接序零重绘旧行）
  assert.equal(final.includes('收到·这就办'), true, 'chunk 序保持（拼接序零重排）');
});

// ── TT-W2 §1597 断网恢复 UX 族（①转换提示态机+②连败节流+③文案更新）──

test('TT-W2a pollFlowState 四态转换：ok→ok 零提示/ok→fail 首拍/fail→fail 节流计/fail→ok 恢复+清零', () => {
  // ok→ok：零提示零噪声
  assert.deepEqual(pollFlowState(true, 0, true), { announce: 'none', lastPollOk: true, failCount: 0 }, 'ok→ok 零提示');
  // ok→fail：首拍打印一次
  const f1 = pollFlowState(true, 0, false);
  assert.equal(f1.announce, 'first-fail', '首败=first-fail');
  assert.equal(f1.failCount, 1, '计数起 1');
  // fail→fail 连败：静默拍+每 POLL_FAIL_REPORT_EVERY 拍一报
  const f2 = pollFlowState(false, 1, false);
  assert.equal(f2.announce, 'none', '连败第 2 拍静默');
  assert.equal(f2.failCount, 2, '计数累 2');
  const f12 = pollFlowState(false, 11, false);
  assert.equal(f12.announce, 'throttled', '第 12 拍=throttled 轻量计数一报');
  assert.equal(f12.failCount, 12, '节流步长=POLL_FAIL_REPORT_EVERY');
  const f24 = pollFlowState(false, 23, false);
  assert.equal(f24.announce, 'throttled', '第 24 拍再报（步长周期）');
  // fail→ok：恢复转换+计数清零
  const rec = pollFlowState(false, 25, true);
  assert.equal(rec.announce, 'recovered', '恢复=recovered 转换提示');
  assert.equal(rec.failCount, 0, '计数清零');
  assert.equal(rec.lastPollOk, true, '态复位 ok');
});

test('TT-W2b 文案在役形（§1606 件②随翻）：unreachable 降级态=缺省 ws 主链词面（旧「ws 二期候窗」摘守·「零配=poll」旧断言随翻转退役）', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url), 'utf8');
  assert.ok(!src.includes('ws 二期候窗'), '旧文案词面全摘（§1597 ③照守）');
  assert.ok(!src.includes('THC_TUI_COUNCIL_WS_URL ?? '), '旧零配回退词面全摘（§1606 件②翻转·resolveTuiWsUrl 正形替）');
  assert.ok(src.includes('resolveTuiWsUrl(process.env.THC_TUI_COUNCIL_WS_URL)'), '翻转消费面在（缺省/空串/恒覆盖三断形基座）');
  // 活值断言：fetchFn throw→pollMessages unreachable 输出面（新语义词面）
  const dead = (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch;
  const r = await pollMessages({ fetchFn: dead, token: 't' });
  assert.equal(r.exitCode, 3, '降级态 exit 3 照守');
  assert.ok(r.output.includes('缺省开 ws://127.0.0.1:8708 主链'), '降级文案=翻转后缺省主链指引');
  assert.ok(r.output.includes('自动续'), '自动续词面（poll 循环已在零改如实注）');
});

// ── TT-X §1606 两件族（①状态行三态+②缺省语义翻转四断言）──

test('TT-Xa ②缺省语义翻转四断言：零配→ws 缺省主链/显式空串=强制 poll/显式 URL 恒覆盖/undefined 判据单调', () => {
  // 零配（undefined）→缺省 ws://127.0.0.1:8708 主链
  assert.equal(resolveTuiWsUrl(undefined), 'ws://127.0.0.1:8708/v1/council/ws?caller=tui', '零配=缺省 ws 主链（§1650 线①路径+caller 双面补·server upgrade 判面达）');
  // 显式空串=强制 poll（关 ws 面·单调——空串=if(tuiWsUrl) 零入=ws 通道零开）
  assert.equal(resolveTuiWsUrl(''), '', '显式空串=强制 poll（关 ws 面单调）');
  // 显式 URL=恒覆盖（三律·显式恒覆盖）
  assert.equal(resolveTuiWsUrl('ws://10.0.0.5:8708'), 'ws://10.0.0.5:8708', '显式 URL 恒覆盖');
  assert.equal(resolveTuiWsUrl('ws://tcos.example:8708/v1/council/ws'), 'ws://tcos.example:8708/v1/council/ws', '显式带路径 URL 恒覆盖照守');
});

test('TT-Xb ①状态行三态断言：ws 在役〔ws〕/断线重试〔ws 断线重试 N·poll 兜底〕/poll〔poll Ns〕', () => {
  assert.equal(connectionLabel('connected', 5000), '〔ws〕', 'ws 在役态');
  assert.equal(connectionLabel('reconnecting', 5000, 3), '〔ws 断线重试 3·poll 兜底〕', '断线重试态（计数+兜底并行标注）');
  assert.equal(connectionLabel('off', 5000), '〔poll 5s〕', 'poll 兜底态（间隔值可视·CEO 自判态直解）');
  assert.equal(connectionLabel('off', 2000), '〔poll 2s〕', '间隔值随 pollMs 实值（零硬编码）');
  // 三态互斥全覆盖（零第四态漏面）
  const states: Array<Parameters<typeof connectionLabel>[0]> = ['off', 'connected', 'reconnecting'];
  assert.ok(states.every((s) => connectionLabel(s, 5000).length > 0), '三态渲染全非空');
});

// ── TT-Y §1617 三件族（件一文案统一+件二腿态分报+件三 activity label）──

test('TT-Ya 件二腿态分报四态断言：error code→报文映射全谱（wsLegStateLine 纯函数·CPO 四文案照录）', () => {
  // down 面：ECONNREFUSED=本地隧道断开·其余=ws 会话断开
  assert.equal(wsLegStateLine('ECONNREFUSED', 'down'), '〔连接〕本地隧道断开（重试中·poll 兜底）', '隧道断行（ECONNREFUSED）');
  assert.equal(wsLegStateLine('ECONNRESET', 'down'), '〔连接〕ws 会话断开（重试中·poll 兜底）', '会话断行（ECONNRESET）');
  assert.equal(wsLegStateLine('', 'down'), '〔连接〕ws 会话断开（重试中·poll 兜底）', '会话断行（零 code=close 统一面·握手失败/心跳超时归此族如实注）');
  // up 面：恢复对称形（「恢复」词面族统一·重试次数可视）
  assert.equal(wsLegStateLine('ECONNREFUSED', 'up', 3), '〔连接〕本地隧道恢复（重试 3 次后·poll 兜底并存）', '隧道恢复行');
  assert.equal(wsLegStateLine('', 'up', 2), '〔连接〕ws 已恢复（重试 2 次后·poll 兜底并存）', '会话恢复行（件一词面）');
});

test('TT-Yb 件三 activityLabel+件一文案统一源级断言（poll 面恢复行照役不动·「恢复」词面族统一）', async () => {
  assert.equal(activityLabel('c-duty-cos', 'thinking', '思考中'), 'c-duty-cos 思考中…', 'thinking 旧占位词不重复拼（activity 跨仓裁③）');
  assert.equal(activityLabel('c-duty-cos', 'thinking', '先查值守状态。'), 'c-duty-cos 思考中… 先查值守状态。', 'thinking 真实思考摘要展开');
  assert.equal(activityLabel('c-duty-cos', 'tool_use', 'Bash(ls -la /srv/fleet)'), 'c-duty-cos Bash(ls -la /srv/fleet)', 'tool_use CC Bash(cmd) 形直显');
  assert.equal(activityLabel('c-duty-coo', 'tool_use', '读文件'), 'c-duty-coo 读文件', 'tool_use 摘要形');
  assert.equal(activityLabel('c-duty-coo', 'tool_use', ''), 'c-duty-coo 工具调用', '零摘要兜底形');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(src.includes('wsLegStateLine(lastErrCode'), 'close 分报=纯函数消费（件二正形）');
  assert.ok(!src.includes('ws 在役（直连级即时感'), '件一旧「ws 在役」恢复词面全摘（「恢复」族统一）');
  assert.ok(src.includes("pollFlowState(lastPollOk, pollFailCount, true)"), 'L228 poll 面恢复行照役不动（pollFlowState 消费面在）');
  assert.ok(src.includes('council_activity'), '件三 activity 事件消费在（三面桥 TUI 侧）');
  assert.ok(src.includes('activityLive'), '活动简述态 Map 在（即焚零落史照守）');
  assert.ok(src.includes("String(ev.summary ?? '').slice(0, 180)"), 'CTO 裁③：TUI activity summary 截断放宽至 180 与 server 对齐');
});

// ── TT-Z §1639 ws 客户端心跳协议面（pong/close 编码+分派面）──

test('TT-Zb 原生 WebSocket 消息分派面（0.9.28 终局形）：onmessage 三型桥接+腿态照守+帧层退役净删（源级）', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  assert.ok(src.includes('createMeetingWebSocket(tuiWsUrl'), '建连经工厂（0.9.33 工④：ws:// 内建照役零动·wss+THC_TUI_WSS_CA=undici 显式 dispatcher 校验照开——§1645 换腿语义照守非回退自研）');
  assert.ok(src.includes('ws.onmessage = (msgEvent: MessageEvent)'), 'onmessage 分派面在（MessageEvent.data 桥接）');
  assert.ok(src.includes('JSON.parse(String(msgEvent.data))'), 'JSON.parse 桥接面（三型事件源）');
  assert.ok(src.includes("ev.type === 'council_chunk'") && src.includes("ev.type === 'council_activity'") && src.includes("ev.type === 'council_message'"), '三型分派面照守');
  assert.ok(src.includes('ws.onopen') && src.includes('ws.onclose') && src.includes('ws.onerror'), '腿态三事件面在（腿态分报映射照役）');
  assert.ok(src.includes('wsLegStateLine(lastErrCode'), '腿态四态分报照守（onclose 消费）');
  assert.ok(!src.includes('export function encodePongFrame'), '帧层净删照守（编码器函数面零在·自动 pong 交 node 内置）');
  assert.ok(!src.includes('export function parseWsFrames'), 'parseWsFrames 净删照守（解析函数面零在·缓冲/协议面全交内置）');
  assert.ok(!src.includes('net.connect(Number(u.port'), '裸 socket 建连退役照守');
  assert.ok(src.includes('Math.min(2000 * 2 ** wsRetry, 60_000)'), '重连退避照役');
});

// ── §1771 件① 急修案族（自回显同文暗色双行 bug：跨入口 ws/poll vs HTTP POST .then() 原子认领去重）──

test('SE-1 claimSendReceipt 五路径跨入口竞态防双行（正常序 / wss 先到竞态 / poll 先到竞态 / 无 mid 动作 / 连发同文不同 id）', () => {
  // 路径① 正常序：POST .then() 先认领→渲染 1 次；随后 ws 到达 seen.has(id)=true 跳过
  const seen1 = new Set<string>();
  assert.equal(claimSendReceipt(seen1, 'CV-20270102-29cb'), true, '首次认领放行渲染');
  assert.equal(seen1.has('CV-20270102-29cb'), true);
  assert.equal(seen1.has('CV-20270102-29cb'), true, '随后 ws 到达见 seen 已有→跳过');

  // 路径② CEO 19:46 实窗 wss 先到竞态复现：ws 先渲染并 seen.add(id)→随后 .then() 认领返回 false 跳过防同文暗色双行
  const seen2 = new Set<string>();
  seen2.add('CV-20270102-29cb');   // 模拟 server.ts:811 broadcastCouncil 经低延迟 wss 先到并落 seen
  assert.equal(claimSendReceipt(seen2, 'CV-20270102-29cb'), false, 'wss 先到后 .then() 必须跳过（严格单行零双行）');

  // 路径③ poll 先到竞态复现：draw() 先拉到自消息并落 seen→.then() 认领返回 false 跳过
  const seen3 = new Set<string>(['CV-poll-first']);
  assert.equal(claimSendReceipt(seen3, 'CV-poll-first'), false, 'poll 先到后 .then() 同样跳过防双行');

  // 路径④ 失败回执 / 非 send 动作（mid 为 undefined/空串）→恒放行不误吞
  assert.equal(claimSendReceipt(seen2, undefined), true);
  assert.equal(claimSendReceipt(seen2, ''), true);
  assert.equal(claimSendReceipt(seen2, null), true);

  // 路径⑤ 用户连发同文两条消息（服务端分配不同 msg_id）→两条均放行零误吞
  const seen5 = new Set<string>();
  assert.equal(claimSendReceipt(seen5, 'CV-dup-1'), true);
  assert.equal(claimSendReceipt(seen5, 'CV-dup-2'), true, '不同 msg_id 同文连发零误吞');
});

test('SE-2 源级守卫：rl.on("line") 异步回执经 claimSendReceipt(seen, mid) 守卫后才 emitLine（防遗漏竞态）', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/cli/thc-meeting-tui.ts', import.meta.url)), 'utf8');
  const lineSeg = src.slice(src.indexOf("rl.on('line'"), src.indexOf("rl.on('close'"));
  assert.ok(lineSeg.includes('if (claimSendReceipt(seen, mid))'), '异步回执出口必先经 claimSendReceipt 认领');
  const claimIdx = lineSeg.indexOf('claimSendReceipt(seen, mid)');
  const emitIdx = lineSeg.indexOf('emitLine(', claimIdx);
  assert.ok(claimIdx > 0 && emitIdx > claimIdx, 'claimSendReceipt 必须先于 emitLine 执行（原子防竞态）');
});
