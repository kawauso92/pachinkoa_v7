// 機種選択の「試し打ち」「試しうち」共通化・復元・試し打ち判定の回帰テスト
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');

// --- 純関数（候補生成・表記ゆれ解決） ---
const start = '// ==== 機種候補の純関数（ここから） ====';
const end = '// ==== 機種候補の純関数（ここまで） ====';
assert.ok(html.includes(start) && html.includes(end), '機種候補の純関数マーカーが見つかる');
const pureCode = html.slice(html.indexOf(start), html.indexOf(end));
const pure = new Function(`${pureCode}\nreturn {
  TRIAL_KISHU_LABEL, TRIAL_KISHU_NAMES, isTrialKishuName, isTrialKishu, kishuDisplayName,
  findTrialKishu, findKishuByName, buildKishuOptions, resolveKishuOptionValue
};`)();

assert.equal(pure.TRIAL_KISHU_LABEL, '試し打ち');
assert.deepEqual(pure.TRIAL_KISHU_NAMES, ['試し打ち', '試しうち']);
assert.equal(pure.isTrialKishuName('試し打ち'), true);
assert.equal(pure.isTrialKishuName('試しうち'), true);
assert.equal(pure.isTrialKishuName('通常機種'), false);
assert.equal(pure.isTrialKishuName(''), false);
assert.equal(pure.isTrialKishu(null), false);
assert.equal(pure.isTrialKishu({ name: '試し打ち' }), true);
assert.equal(pure.isTrialKishu({ name: '試しうち' }), true);
assert.equal(pure.kishuDisplayName({ name: '試し打ち' }), '試し打ち');
assert.equal(pure.kishuDisplayName({ name: '試しうち' }), '試し打ち');
assert.equal(pure.kishuDisplayName('試しうち'), '試し打ち');
assert.equal(pure.kishuDisplayName({ name: 'A1' }), 'A1');

const normal = [
  { name: 'A1', maker: 'A' },
  { name: 'B1', maker: 'B' },
  { name: 'A2', maker: 'A' },
];
const withBoth = [normal[0], normal[1], { name: '試し打ち', maker: 'Z' }, { name: '試しうち', maker: 'Z' }, normal[2]];
const withUchi = [normal[0], { name: '試しうち', maker: 'Z' }, normal[1], normal[2]];
const withUchidashi = [normal[0], { name: '試し打ち', maker: 'Z' }, normal[1], normal[2]];

// 両表記がマスタにあっても候補は1件。表示は「試し打ち」、先頭に出す。
const bothAll = pure.buildKishuOptions(withBoth, '');
assert.deepEqual(bothAll.map(o => o.label), ['試し打ち', 'A1', 'B1', 'A2']);
assert.deepEqual(bothAll.map(o => o.value), ['試し打ち', 'A1', 'B1', 'A2']);
assert.equal(bothAll.filter(o => o.trial).length, 1);
// マスタ自体は改名しない
assert.deepEqual(withBoth.map(k => k.name), ['A1', 'B1', '試し打ち', '試しうち', 'A2']);

// 各メーカーでも試し打ちは先頭に1件。通常機種の順序と絞り込みは維持。
const bothA = pure.buildKishuOptions(withBoth, 'A');
assert.deepEqual(bothA.map(o => o.label), ['試し打ち', 'A1', 'A2']);
const bothB = pure.buildKishuOptions(withBoth, 'B');
assert.deepEqual(bothB.map(o => o.label), ['試し打ち', 'B1']);
const bothZ = pure.buildKishuOptions(withBoth, 'Z');
assert.deepEqual(bothZ.map(o => o.label), ['試し打ち'], '通常機種が無いメーカーでも試し打ちは選べる');

// 「試しうち」だけのマスタは1件にまとめ、表示だけ「試し打ち」。値は実在のマスタ名を保つ。
const uchiAll = pure.buildKishuOptions(withUchi, '');
assert.deepEqual(uchiAll.map(o => o.label), ['試し打ち', 'A1', 'B1', 'A2']);
assert.deepEqual(uchiAll.map(o => o.value), ['試しうち', 'A1', 'B1', 'A2']);
const uchiA = pure.buildKishuOptions(withUchi, 'A');
assert.deepEqual(uchiA.map(o => o.value), ['試しうち', 'A1', 'A2']);

// 「試し打ち」だけのマスタ。
const dashiAll = pure.buildKishuOptions(withUchidashi, '');
assert.deepEqual(dashiAll.map(o => o.value), ['試し打ち', 'A1', 'B1', 'A2']);

// どちらも無いマスタでは架空の候補を作らない。
const noneOptions = pure.buildKishuOptions(normal, '');
assert.deepEqual(noneOptions.map(o => o.label), ['A1', 'B1', 'A2']);
assert.equal(noneOptions.some(o => o.trial), false);
assert.equal(pure.findTrialKishu(normal), null);
assert.deepEqual(pure.buildKishuOptions(normal, 'B').map(o => o.label), ['B1']);

// 復元・選択値の表記ゆれ解決
assert.equal(pure.findKishuByName('試しうち', withBoth).name, '試し打ち');
assert.equal(pure.findKishuByName('試し打ち', withUchi).name, '試しうち');
assert.equal(pure.findKishuByName('試しうち', withUchidashi).name, '試し打ち');
assert.equal(pure.findKishuByName('A2', withBoth).name, 'A2');
assert.equal(pure.findKishuByName('試しうち', normal), null);
assert.equal(pure.resolveKishuOptionValue('試しうち', bothAll), '試し打ち');
assert.equal(pure.resolveKishuOptionValue('試し打ち', uchiAll), '試しうち');
assert.equal(pure.resolveKishuOptionValue('A1', bothA), 'A1');
assert.equal(pure.resolveKishuOptionValue('B1', bothA), '', '絞り込み外は未選択');
assert.equal(pure.resolveKishuOptionValue('', bothA), '');
assert.equal(pure.resolveKishuOptionValue('試しうち', noneOptions), '');

// --- 画面の関数を実際のスクリプトから動かす ---
const elements = new Map();
function makeClassList() {
  const set = new Set();
  return {
    toggle(c, force) {
      if (force === undefined) { if (set.has(c)) set.delete(c); else set.add(c); }
      else if (force) set.add(c); else set.delete(c);
    },
    add(c) { set.add(c); }, remove(c) { set.delete(c); }, contains(c) { return set.has(c); },
  };
}
function makeSelect() {
  const el = {
    children: [], _html: '', value: '', style: {}, className: '', textContent: '',
    classList: makeClassList(), attributes: {}, dataset: {},
    setAttribute(n, v) { this.attributes[n] = v; },
    replaceChildren() { this.children = []; },
    appendChild(c) { this.children.push(c); },
    addEventListener() {},
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return this._html; },
    set(v) {
      this._html = v;
      this.children = [];
      const re = /<option value="([^"]*)"([^>]*)>([\s\S]*?)<\/option>/g;
      let m;
      while ((m = re.exec(v))) {
        this.children.push({
          value: m[1], textContent: m[3].replace(/<[^>]+>/g, ''),
          selected: /selected/.test(m[2]),
        });
      }
      const picked = this.children.find(o => o.selected) || this.children[0];
      this.value = picked ? picked.value : '';
    },
  });
  return el;
}
function element(id) {
  if (!elements.has(id)) {
    if (id === 'in-kishu' || id === 'in-maker-filter') { elements.set(id, makeSelect()); }
    else {
      elements.set(id, {
        value: '', textContent: '', className: '', hidden: false, style: {},
        attributes: {}, dataset: {}, children: [],
        classList: makeClassList(),
        setAttribute(n, v) { this.attributes[n] = v; },
        replaceChildren() { this.children = []; },
        appendChild() {}, append() {}, addEventListener() {},
        querySelector() { return null; }, closest() { return null; }, offsetWidth: 0,
      });
    }
  }
  return elements.get(id);
}
const storage = new Map();
const context = vm.createContext({
  window: { addEventListener() {} },
  document: {
    createElement(tag) { return tag === 'option' ? { value: '', textContent: '' } : element('created-' + tag); },
    getElementById: element,
    querySelector: () => ({ textContent: '自分' }),
    querySelectorAll: () => [],
    documentElement: { classList: makeClassList(), style: { setProperty() {} } },
  },
  localStorage: {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
  },
  console, setTimeout() { return 0; }, clearTimeout() {}, location: { reload() {} },
});
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
vm.runInContext(`
  undoLog = [];
  beginUndo = () => { undoLog.push('begin'); };
  commitUndo = () => { undoLog.push('commit'); };
  recalc = () => {};
  updateGuard = () => {};
  renderSpecRounds = () => {};
  updateRotationModeUI = () => {};
  renderRotSegments = () => {};
  updateInvestBallBadge = () => {};
  updateStockClampNote = () => {};
  setDefaultStockCard = () => {};
  renderHitList = () => {};
  updateNoriuchiMode = () => {};
  autoGrowMemo = () => {};
  triggerRuikeiSync = () => {};
`, context);

function setKishu(list) {
  vm.runInContext(`KISHU = ${JSON.stringify(list)}; S.shop = {name:'店', kokan:28};`, context);
}
function optionPairs() {
  return element('in-kishu').children
    .slice(1)
    .map(o => ({ value: o.value, label: o.textContent }));
}
function selectedLabel() {
  const sel = element('in-kishu');
  const found = sel.children.find(o => o.value === sel.value);
  return found ? found.textContent : '';
}

// buildKishuSelect: 全メーカーで先頭に1件、未選択を維持して自動選択しない。
setKishu(withBoth);
element('in-maker-filter').selection = undefined;
element('in-maker-filter').value = '';
element('in-kishu').value = '';
vm.runInContext('buildKishuSelect()', context);
assert.deepEqual(optionPairs(), [
  { value: '試し打ち', label: '試し打ち' },
  { value: 'A1', label: 'A1' }, { value: 'B1', label: 'B1' }, { value: 'A2', label: 'A2' },
]);
assert.equal(element('in-kishu').value, '', '未選択のまま');
assert.equal(optionPairs().filter(o => o.label === '試し打ち').length, 1);
assert.equal(optionPairs().some(o => o.label === '試しうち'), false);

// 既存の通常機種選択は再構築後も保持。
element('in-kishu').value = 'A2';
vm.runInContext('buildKishuSelect()', context);
assert.equal(element('in-kishu').value, 'A2');

// メーカー切り替え: 候補を共通生成し、選んだ機種はリセット（自動選択しない）。
vm.runInContext('undoLog = []', context);
element('in-maker-filter').value = 'A';
vm.runInContext('onMakerFilterChange()', context);
assert.deepEqual(optionPairs(), [
  { value: '試し打ち', label: '試し打ち' },
  { value: 'A1', label: 'A1' }, { value: 'A2', label: 'A2' },
]);
assert.equal(element('in-kishu').value, '');
assert.equal(vm.runInContext('S.kishu', context), null);
assert.deepEqual(Array.from(vm.runInContext('undoLog', context)), ['begin', 'commit']);

// 通常機種が無いメーカーでも試し打ちは先頭に選べる。
element('in-maker-filter').value = 'Z';
element('in-kishu').value = '試し打ち';
vm.runInContext('onMakerFilterChange()', context);
assert.deepEqual(optionPairs(), [{ value: '試し打ち', label: '試し打ち' }]);
assert.equal(element('in-kishu').value, '');

// どちらも無いマスタでは試し打ち候補を出さない。
setKishu(normal);
element('in-maker-filter').value = '';
element('in-kishu').value = '';
vm.runInContext('buildKishuSelect()', context);
assert.deepEqual(optionPairs().map(o => o.label), ['A1', 'B1', 'A2']);
assert.equal(optionPairs().some(o => o.label === '試し打ち'), false);
assert.equal(element('in-kishu').value, '');

// 「試しうち」だけのマスタ: 表示は試し打ち、内部値・保存は試しうちのまま。
setKishu(withUchi);
element('in-maker-filter').value = '';
element('in-kishu').value = '';
vm.runInContext('buildKishuSelect()', context);
assert.deepEqual(optionPairs()[0], { value: '試しうち', label: '試し打ち' });
element('in-kishu').value = '試しうち';
vm.runInContext('onKishuChange()', context);
assert.equal(vm.runInContext('S.kishu.name', context), '試しうち');
assert.equal(JSON.parse(storage.get('pachinkoLog_v8')).kishu, '試しうち');
assert.equal(element('header-info').textContent.includes('試し打ち'), true);
assert.equal(element('header-info').textContent.includes('試しうち'), false);
assert.equal(element('section-rotation').style.display, 'none');
assert.notEqual(element('time-start-group').style.display, 'none');
assert.notEqual(element('time-end-group').style.display, 'none');

// 復元: 両方のマスタがある時、既存の「試しうち」下書きも試し打ち候補へ復元。
setKishu(withBoth);
element('in-maker-filter').value = '';
element('in-kishu').value = '';
vm.runInContext('buildKishuSelect()', context);
vm.runInContext("applyDataToScreen({ kishu: '試しうち' })", context);
assert.equal(vm.runInContext('S.kishu.name', context), '試し打ち');
assert.equal(element('in-kishu').value, '試し打ち');
assert.equal(selectedLabel(), '試し打ち');
assert.equal(element('section-rotation').style.display, 'none');
assert.deepEqual(withBoth.map(k => k.name), ['A1', 'B1', '試し打ち', '試しうち', 'A2']);

// 復元: 「試し打ち」だけのマスタに「試しうち」の既存下書きが来ても試し打ちへ寄せる。
setKishu(withUchidashi);
element('in-kishu').value = '';
vm.runInContext('buildKishuSelect()', context);
vm.runInContext("applyDataToScreen({ kishu: '試しうち' })", context);
assert.equal(element('in-kishu').value, '試し打ち');
assert.equal(vm.runInContext('S.kishu.name', context), '試し打ち');
assert.equal(selectedLabel(), '試し打ち');

// 復元: 通常機種では試し打ち用の非表示を解除し、名前をそのまま表示する。
vm.runInContext("applyDataToScreen({ kishu: 'A1' })", context);
assert.equal(element('in-kishu').value, 'A1');
assert.equal(element('header-info').textContent.includes('A1'), true);
assert.equal(element('section-rotation').style.display, '');
assert.notEqual(element('time-start-group').style.display, 'none');

// 送信入口: 両表記とも時間未入力のチェックをスキップし、未選択ガードは維持。
const sendContext = context;
let alertMsg = '';
let confirmMsg = '';
sendContext.showAlert = m => { alertMsg = m; };
sendContext.showConfirm = m => { confirmMsg = m; };
vm.runInContext(`
  getRuikeiData = () => ({ rewardVersion: 1, sagitama: 0, genkinInvest: 0, rewardWeighted: 0, rewardWeight: 0 });
  getSoKaiten = () => 0;
  S.hits = [];
  S.noriuchi = false;
  S.rotationMode = 'simple';
  stockBalancesCache = [];
  S.stockAutoValue = null;
  S.shop = { name: 'A', kokan: 28 };
`, context);
element('in-date').value = '2026-12-16';
element('in-time-start').value = '';
element('in-time-end').value = '';
element('in-stock-start').value = '';
element('in-stock-end').value = '';
element('in-invest-ball').value = '';
element('in-stock-card').value = '';

async function trySend(kishu) {
  alertMsg = '';
  confirmMsg = '';
  vm.runInContext(`S.kishu = ${kishu === null ? 'null' : JSON.stringify(kishu)};`, context);
  await vm.runInContext('doSend()', context);
}

(async () => {
  const trialBase = { heikin: 1500, hatsua: 300, heiren: 1, total1R: 1000, jikan: 1, rounds: [] };
  for (const name of ['試し打ち', '試しうち']) {
    await trySend({ ...trialBase, name });
    assert.equal(alertMsg, '', `${name} は時間未入力を求めない`);
    assert.match(confirmMsg, /送信確認/);
    assert.match(confirmMsg, /（試し打ち）/);
    assert.doesNotMatch(confirmMsg, /終了時間が未入力/);
    element('in-time-start').value = '10:15';
    await trySend({ ...trialBase, name });
    assert.match(alertMsg, /開始時間と終了時間/);
    element('in-time-end').value = '11:45';
    await trySend({ ...trialBase, name });
    assert.match(confirmMsg, /稼働：1:30/);
    element('in-time-start').value = element('in-time-end').value = '';
  }
  await trySend({ ...trialBase, name: 'A1' });
  assert.match(alertMsg, /開始時間と終了時間/);
  assert.equal(confirmMsg, '');

  await trySend(null);
  assert.match(alertMsg, /機種を選択してください/);
  assert.equal(confirmMsg, '');

  console.log('PASS: 機種選択の試し打ち／試しうち共通化・重複排除・該当なし・メーカー切替・復元・送信判定');
})().catch(error => { console.error(error); process.exitCode = 1; });
