// 届いた記事の取り込みと、PC側の選び方の試験　使い方：node KishuCandidates.test.cjs 足すファイル.gs 記事データ.json
const fs = require('node:fs'), assert = require('node:assert/strict');
const [pasteFile, dataFile] = process.argv.slice(2); process.argv.splice(2, 2);
const T = require('./KishuRename.test.cjs'), paste = fs.readFileSync(pasteFile, 'utf8'), data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
const TOKEN = 't', items = data.slice(0, 12).map(d => ({ spec: d.spec, detail: d.detail })), copy = x => JSON.parse(JSON.stringify(x));
function setup() {
  const env = T.createEnv([T.CODE_GS, paste]), S = env.sandbox;
  T.setupSheets(env, { map: [{ id: '7', to: '台', from: ['台'] }], records: [], kishus: [T.makeKishuRow('台', 200)], autoStart: '' });
  S.isAuthorizedToken = t => t === TOKEN;
  env.post = (body, token = TOKEN) => JSON.parse(S.doPost({ postData: { contents: JSON.stringify({ action: 'receiveKishu', token, ...body }) } }).text);
  env.get = action => JSON.parse(S.doGet({ parameter: { token: TOKEN, action } }).text);
  return env;
}
const env = setup(), list = env.getSheet('機種一覧'), before = env.snapshot('機種一覧');
// 合言葉なし、形の違うもの、多すぎるものは、シートを作らずに断る
assert.equal(env.post({ items }, 'x').error, 'unauthorized');
for (const bad of [undefined, [], [{}], [{ spec: { id: '=1' } }], [...items, { spec: { id: 1 }, detail: { id: 'a' } }], Array(21).fill(items[0])]) assert.equal(env.post({ items: bad }).success, false);
assert.equal(env.getSheet('機種候補'), null);
assert.deepEqual(env.get('knownKishu').known, []);
// 取り込み、同じものをもう一度送っても増えない
const first = env.post({ items }); assert.deepEqual([first.success, first.processed, first.failed.length], [true, 12, 0], JSON.stringify(first));
const sheet = env.getSheet('機種候補'); assert.equal(sheet.getLastRow(), 13);
for (let c = 0; c < 3; c++) sheet._setVal(1, 22 + c, ['1', '登録名X', '{"a":1}'][c]);
assert.equal(env.post({ items }).success, true); assert.equal(sheet.getLastRow(), 13);
assert.deepEqual([0, 1, 2].map(c => sheet._getVal(1, 22 + c)), ['1', '登録名X', '{"a":1}'], '利用者の列を触らない');
const known = env.get('knownKishu'); assert.equal(known.known.length, 12); assert.deepEqual(known.registered, ['7']);
for (const k of known.known) { const s = items.find(x => String(x.spec.id) === k.id); assert.equal(k.detail, String(s.detail.id)); assert.equal(k.modified, [s.spec.modified_gmt || s.spec.date, s.detail.modified_gmt || s.detail.date].sort().at(-1)); }
// 読み取れない更新が来ても、前の数字を残して理由だけ書く
const broken = copy(items[0]); broken.detail.content.rendered = ''; const was = sheet._getVal(1, 7);
const r = env.post({ items: [broken] }); assert.equal(r.failed.length, 1); assert.equal(sheet._getVal(1, 7), was); assert.ok(sheet._getVal(1, 21));
assert.equal(env.post({ items: [{ spec: copy(data[20].spec), detail: null }] }).failed.length, 1); assert.equal(sheet.getLastRow(), 14);
T.assertSheetEqual(env.snapshot('機種一覧'), before, '機種一覧は変えない');
(async () => {
  const { choose, batches, cutoff } = await import('../collect/collect.mjs');
  const p = (id, date, m) => [id, { id, date, modified_gmt: m }];
  const got = choose({ since: '2024-12-25', registered: ['3'], known: [{ id: '4', detail: '40', modified: 'b' }, { id: '5', detail: '50', modified: 'b' }, { id: '6', detail: '', modified: 'b' }],
    specs: new Map([p('1', '2025-01-01', 'a'), p('2', '2020-01-01', 'a'), p('3', '2020-01-01', 'a'), p('4', '2020', 'b'), p('5', '2020', 'a'), p('6', '2020', 'c')]), details: new Map([p('40', '', 'a'), p('50', '', 'c')]) });
  assert.deepEqual(got, ['1', '3', '5', '6']);
  assert.deepEqual(batches(Array(25).fill({})).map(b => b.length), [10, 10, 5]); assert.equal(batches([{ a: 'x'.repeat(4e6) }, { a: 'x'.repeat(4e6) }]).length, 2);
  assert.equal(cutoff(new Date('2026-12-24T16:00:00Z')), '2024-12-25');
  console.log('PASS: 取り込み12件、断る形6種、送る台の選び方');
})();
