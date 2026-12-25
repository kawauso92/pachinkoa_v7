// 台を追加：機種候補（大リスト）から機種一覧へ1件だけ足す
const assert = require('node:assert/strict');
const vm = require('node:vm');
const html = require('node:fs').readFileSync(require.resolve('../index.html'), 'utf8');
// --- 機種候補（大リスト）：表の1行の読み取り、新台の判定、登録する形 ---
const candStart = '// ==== 機種候補（大リスト）の純関数（ここから）', candEnd = '// ==== 機種候補（大リスト）の純関数（ここまで）';
const cand = new Function(html.slice(html.indexOf(candStart), html.indexOf(candEnd)) + `
  return { parseCandidate, parseCandidates, candidateStage, sortCandidates, candidateToKishu, kishuDoubt, kishuCheckCode, CHECKED_KISHU, UNSURE_KISHU };`)();
const sheetRow = (over = {}) => ({ '機種ID': 1, '正式名': 'テスト機', 'メーカー': '京楽', '導入日': '2026-12-01', '初当たり': 319.7, '平均連': 4,
  '1Rトータル': 9.5, '総出玉(初当たり1回)': 4800, 'ラウンド内訳(JSON)': [[420, 3], [1400, 10]], '時間効率(仮)': 220, '判定': '一致', ...over });
const one = cand.parseCandidate(sheetRow());
assert.deepEqual(cand.candidateToKishu(one), { name: 'テスト機', maker: '京楽', heikin: 1200, total: 79.925, total1R: 9.5, jikan: 220,
  hatsua: 319.7, heiren: 4, rounds: [{ balls: 420, name: '3R' }, { balls: 1400, name: '10R' }] });
assert.equal(one.border.toFixed(2), (250 * 319.7 / 4800).toFixed(2));
assert.equal(cand.parseCandidates([sheetRow(), sheetRow({ '平均連': '' }), sheetRow({ '正式名': '' }), null]).length, 1, '計算に使えない行は出さない');
const stage = intro => cand.candidateStage({ intro }, '2026-12-25');
assert.deepEqual(['2026-12-26', '2026-12-25', '2026-11-25', '2026-11-24', ''].map(stage), ['soon', 'new', 'new', '', '']);
const doubtful = cand.parseCandidate(sheetRow({ '判定': '要確認' }));
const doubtKishu = cand.candidateToKishu(doubtful), sameKishu = cand.candidateToKishu(one);
assert.match(cand.kishuDoubt(doubtKishu, [doubtful]), /仮の値/);
assert.equal(cand.kishuDoubt(sameKishu, [one]), '');
assert.match(cand.kishuDoubt({ ...sameKishu, heikin: sameKishu.heikin * 0.97, total1R: sameKishu.total1R * 1.03 }, [one]), /ボーダーが\d+\.\d%ちがう/);
assert.equal(cand.kishuDoubt({ ...sameKishu, heikin: sameKishu.heikin * 0.97 }, [one]), '', '出玉の見積もりだけの差には付けない');
assert.equal(cand.kishuDoubt({ name: '候補に無い', total1R: 9 }, [one]), '');
cand.UNSURE_KISHU.add(cand.kishuCheckCode(sameKishu));
assert.match(cand.kishuDoubt(sameKishu, [one]), /公表されていない/, '差が無くても印を残す');
cand.UNSURE_KISHU.delete(cand.kishuCheckCode(sameKishu));
cand.CHECKED_KISHU.add(cand.kishuCheckCode(doubtKishu));
assert.equal(cand.kishuDoubt(doubtKishu, [doubtful]), '', '裏どり済みなら付けない');
assert.notEqual(cand.kishuDoubt({ ...doubtKishu, total1R: doubtKishu.total1R + 0.01 }, [doubtful]), '', '値を変えたらまた付く');

// --- 1年使っていない台：記録・追加日・導入日のどれも1年より前なら隠す ---
const useStart = '// ==== 1年使っていない台の純関数（ここから）', useEnd = '// ==== 1年使っていない台の純関数（ここまで）';
const use = new Function(html.slice(html.indexOf(useStart), html.indexOf(useEnd)) + 'return { lastUsedDays, firstSeenDays, isUnusedKishu };')();
const used = use.lastUsedDays([{ kishu: 'A', date: '2026-03-01' }, { kishu: 'A', date: '2026-01-05' }, { kishu: 'B', date: '2025-12-24' }, { kishu: 'C', date: '' }, null]);
assert.deepEqual(used, { A: '2026-03-01', B: '2025-12-24' });
assert.deepEqual(use.firstSeenDays(null, [{ name: 'A' }], '2026-12-25'), { A: '' }, '最初の1回は、元からあった台');
assert.deepEqual(use.firstSeenDays({ A: '' }, [{ name: 'A' }, { name: 'N' }], '2026-12-25'), { A: '', N: '2026-12-25' });
const unused = (name, usage = { used, seen: { N: '2026-12-25' } }) => use.isUnusedKishu({ name }, usage, [{ name: 'D', intro: '2026-05-01' }], '2026-12-25');
assert.deepEqual(['A', 'B', 'C', 'N', 'D'].map(x => unused(x)), [false, true, true, false, false]);
assert.deepEqual([unused('C', null), unused('C', { used: {}, seen: {} })], [false, false], '履歴を読めないときは隠さない');

// --- 追加：直前に読み直した一覧へ足し、保存後にも確かめる ---
const source = html.replace(/\r\n/g, '\n');
const from = source.indexOf('async function readGasJson('), to = source.indexOf('async function openAddMachine(');
const from2 = source.indexOf('function adoptMasters('), to2 = source.indexOf('// ===== 機種タブ：台を選ぶ一覧 =====');
async function add(server, { failSave = false, dropOnSave = false } = {}) {
  const posts = [], status = [];
  const context = vm.createContext({ CANDIDATES: [one], candidateToKishu: cand.candidateToKishu, addingMachineId: '', SHOPS: [], KISHU: [], UCHI: [],
    GAS_URL: 'gas', localStorage: { setItem() {} }, renderAddMachine() {}, renderMachinePicker() {}, buildKishuSelect() {},
    setAddMachineStatus: (text, failed) => status.push([text, !!failed]), findKishuByName: (name, list) => list.find(k => k.name === name) || null,
    gasFetch: async (url, opt) => {
      if (opt.method !== 'POST') return { json: async () => ({ success: true, shops: [], uchis: [], kishus: server }) };
      const body = JSON.parse(opt.body);
      posts.push(body);
      if (!failSave) server = dropOnSave ? body.data.slice(0, 1) : body.data;
      return { json: async () => ({ success: !failSave, error: '失敗' }) };
    } });
  vm.runInContext(source.slice(from, to) + source.slice(from2, to2), context);
  await vm.runInContext("addCandidateMachine('1')", context);
  return { posts, status: status.at(-1), names: Array.from(context.KISHU, k => k.name) };
}
(async () => {
  const old = [{ name: '今ある台', heikin: 1000 }, { name: '試し打ち' }];
  const ok = await add(old);
  assert.equal(ok.posts.length, 1);
  assert.deepEqual([ok.posts[0].action, ok.posts[0].key], ['saveMaster', 'kishus']);
  assert.deepEqual(ok.posts[0].data.slice(1), old, '今ある台は1文字も変えない');
  assert.deepEqual([ok.names, ok.status[1]], [['テスト機', '今ある台', '試し打ち'], false]);
  const empty = await add([]);
  assert.deepEqual([empty.posts.length, empty.status[1]], [0, true], '一覧を読めないときは保存しない');
  const again = await add([{ name: 'テスト機' }]);
  assert.deepEqual([again.posts.length, again.status[1]], [0, false], '登録済みなら送らない');
  assert.equal((await add(old, { failSave: true })).status[1], true);
  assert.equal((await add(old, { dropOnSave: true })).status[1], true, '保存後の件数が合わなければ失敗と出す');
  console.log('PASS: 機種候補の読み取りと、台の追加');
})().catch(e => { console.error(e); process.exitCode = 1; });
