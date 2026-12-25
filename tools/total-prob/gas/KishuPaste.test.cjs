// 足すファイルを今のGASの下に置いた状態で、アプリからの通信と同じ入口を通して確かめる
// 使い方：node KishuPaste.test.cjs 足すファイル.gs [今のGASの全文.gs]
const fs = require('node:fs'), assert = require('node:assert/strict');
const paste = fs.readFileSync(process.argv[2], 'utf8');
if (process.argv[3]) process.argv[2] = process.argv[3]; else process.argv.splice(2, 1);
const T = require('./KishuRename.test.cjs');
const map = JSON.parse(/var KISHU_RENAME_MAP = (\[[\s\S]*?\n\]);/.exec(paste)[1]);
const names = map.flatMap(m => m.from), two = map.find(m => m.from.length > 1), TOKEN = 'test-token';

function setup(files) {
  const env = T.createEnv(files);
  const day = ['2026-12-20', '2026-12-21'];
  const records = names.flatMap((kishu, i) => [0, 1].map(k => {
    const row = T.makeRecord(env, { date: day[k], uchi: ['田中', '佐藤', '鈴木'][i % 3], kishu, sagitama: 3000 + i * 170 });
    return row;
  }));
  T.setupSheets(env, { map, records, kishus: [...names.map((n, i) => T.makeKishuRow(n, 180 + i)), T.makeKishuRow('試し打ち', 0)], autoStart: '2026-12-17' });
  const S = env.sandbox;
  S.isAuthorizedToken = t => t === TOKEN;
  env.post = body => JSON.parse(S.doPost({ postData: { contents: JSON.stringify({ token: TOKEN, ...body }) } }).text);
  env.get = p => JSON.parse(S.doGet({ parameter: { token: TOKEN, ...p } }).text);
  return env;
}
const sum = (rows, key) => rows.reduce((n, r) => n + (Number(r[key]) || 0), 0);
const NEW = { action: 'submit', date: '2026-12-22', shop: '店A', daiban: '1', uchi: '田中', jikan: '2:00', kitaiJikyu: 1500, shigoto: 3000, soKaiten: 400, sagitama: 1000, genkinInvest: 0, genkinInvestBalls: 0, choTamaInvest: 0 };

// 1. つないだだけでは今までと同じ返事をする
const plain = setup([T.CODE_GS]), env = setup([T.CODE_GS, paste]);
for (const action of ['masters', 'records', 'init', 'hoshuStatus']) assert.deepEqual(env.get({ action }), plain.get({ action }), action + ' の返事が変わった');
assert.equal(env.get({ action: 'masters', token: 'x' }).error, 'unauthorized');
assert.equal(env.get({ action: 'listKishuCandidates', token: 'x' }).error, 'unauthorized', '合言葉なしで候補を返さない');
const cand = env.get({ action: 'listKishuCandidates' }); assert.deepEqual(cand.items, [], JSON.stringify(cand));
const same = [plain, env].map(e => { const r = e.post({ ...NEW, kishu: names[0] }); assert.equal(r.success, true, JSON.stringify(r)); return [r, e.snapshot('稼働記録')]; });
assert.equal(JSON.stringify(same[0]), JSON.stringify(same[1]), '切り替え前の送信結果が変わった');

// 2. 切り替え：金額と確定状態はそのまま、名前だけ変わる
for (const d of ['2026-12-20', '2026-12-21']) assert.equal(env.AutoHoshu.run(d).success, true);
const before = env.get({ action: 'records' }).records, state = T.statusMap(env), pay = T.payTotal(env, '2026-12-20', '田中');
const pre = env.sandbox.previewKishuRename();
assert.deepEqual([...pre.problems], []); assert.equal(pre.recordCount, before.length); assert.equal(pre.mergeRows.length, map.reduce((n, m) => n + m.from.length - 1, 0));
assert.equal(pre.officialInfo.confirmed, Object.values(state).filter(x => x === 'confirmed').length); assert.ok(pre.officialInfo.confirmed > 0); assert.equal(pre.rehashGroupCount, pre.officialInfo.confirmed);
// 本物と数え方がずれたら、予定でも本番でも止まり、何も書かない
const real = env.AutoHoshu.status, sheetBefore = env.snapshot('稼働記録');
env.AutoHoshu.status = () => { const x = real(); x.groups[0].status = 'changed'; return x; };
assert.match(env.sandbox.previewKishuRename().problems[0], /本物と違います/); assert.throws(() => env.sandbox.applyKishuRename(), /本物と違います/);
T.assertSheetEqual(env.snapshot('稼働記録'), sheetBefore, '止まった後の稼働記録'); env.AutoHoshu.status = real;
assert.equal(env.sandbox.applyKishuRename().success, true);
const after = env.get({ action: 'records' }).records, to = new Map(map.flatMap(m => m.from.map(f => [f, m.to])));
assert.equal(after.length, before.length);
before.forEach((r, i) => assert.deepEqual(after[i], { ...r, kishu: to.get(r.kishu) }));
assert.deepEqual(T.statusMap(env), state); assert.equal(T.payTotal(env, '2026-12-20', '田中'), pay);
for (const k of ['hoshu', 'shigoto', 'sagitama']) assert.equal(sum(after, k), sum(before, k));
const masters = env.get({ action: 'masters' }).kishus;
assert.equal(masters.length, map.length + 1); assert.equal(new Set(masters.map(k => k.name)).size, masters.length);

// 3. 古い画面から：記録は正式名で入り、機種一覧の書き戻しは断る
const old = env.post({ ...NEW, kishu: names[1], submitId: '0b6e7c1a-1111-4222-8333-444455556666' });
assert.equal(old.success, true, JSON.stringify(old));
assert.equal(env.get({ action: 'records' }).records.find(r => r.row === old.row).kishu, to.get(names[1])); // 一覧は並べ替えて返るので行番号で探す
const kept = env.snapshot('機種一覧');
const refused = env.post({ action: 'saveMaster', key: 'kishus', data: names.map(name => ({ name })) });
assert.equal(refused.success, false); assert.match(refused.error, /画面を更新/); T.assertSheetEqual(env.snapshot('機種一覧'), kept, '断った後の機種一覧');
assert.equal(env.post({ action: 'saveMaster', key: 'kishus', data: masters }).success, true, '新しい名前なら保存できる');

// 4. 順番を間違えて上に置いても今の動きは止まらず、切り替えだけ断る
const wrong = setup([paste, T.CODE_GS]);
assert.equal(wrong.get({ action: 'masters' }).success, true); assert.equal(wrong.post({ ...NEW, kishu: names[0] }).success, true);
assert.equal(wrong.sandbox.previewKishuRename().problems.length, 1);
assert.throws(() => wrong.sandbox.applyKishuRename(), /一番下/);
const log = env.logs.join('\n');
assert.match(log, /【切り替えの予定】変更予定です/); assert.match(log, /【切り替え】切り替えました/); assert.match(log, new RegExp('名前を変える記録：' + before.length + '件'));
console.log('PASS: 対応表', map.length + '件（登録名' + names.length + '件）', '記録', before.length + '件', 'まとめる組', two ? 1 : 0);
