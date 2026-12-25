// 当たり・機種・表示設定の配置（見本合わせ）の回帰テスト
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const v8js = fs.readFileSync(path.join(__dirname, '../v8.js'), 'utf8');
const v8css = fs.readFileSync(path.join(__dirname, '../v8.css'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// --- 表示用の純関数（差の言葉・平均出玉の差・メーカー・一覧の絞り込み） ---
const pureStart = '// ==== 表示用の純関数（ここから）';
const pureEnd = '// ==== 表示用の純関数（ここまで）';
assert.ok(html.includes(pureStart) && html.includes(pureEnd));
const pureCode = html.slice(html.indexOf(pureStart), html.indexOf(pureEnd));
const pure = new Function(`${pureCode}\nreturn {
  expectedDiffWords, ballsDiffInfo, machineMakerLabel, machineBorder, filterMachineList, machineTraits
};`)();

// 期待との差は言葉で出す。0.05回未満はちょうど。
assert.deepEqual(pure.expectedDiffWords(null), { has: false, text: '—', cls: '' });
assert.deepEqual(pure.expectedDiffWords(undefined), { has: false, text: '—', cls: '' });
assert.deepEqual(pure.expectedDiffWords(-0.04), { has: true, text: 'ちょうど期待どおり', cls: '' });
assert.deepEqual(pure.expectedDiffWords(0.04), { has: true, text: 'ちょうど期待どおり', cls: '' });
assert.deepEqual(pure.expectedDiffWords(0), { has: true, text: 'ちょうど期待どおり', cls: '' });
assert.deepEqual(pure.expectedDiffWords(-1.24), { has: true, text: '1.2回足りない', cls: 'minus' });
assert.deepEqual(pure.expectedDiffWords(0.84), { has: true, text: '0.8回多い', cls: 'plus' });
assert.deepEqual(pure.expectedDiffWords(-0.06), { has: true, text: '0.1回足りない', cls: 'minus' });

// 平均出玉のスペック差は玉数。記録なしは「—」。
assert.deepEqual(pure.ballsDiffInfo(null), { has: false, text: '—', cls: '' });
assert.deepEqual(pure.ballsDiffInfo(0), { has: true, text: '±0玉', cls: '' });
assert.deepEqual(pure.ballsDiffInfo(300), { has: true, text: '+300玉', cls: 'plus' });
assert.deepEqual(pure.ballsDiffInfo(-60), { has: true, text: '-60玉', cls: 'minus' });

// メーカーが空の台は「その他」。
assert.equal(pure.machineMakerLabel({ maker: 'SANKYO' }), 'SANKYO');
assert.equal(pure.machineMakerLabel({ maker: '' }), 'その他');
assert.equal(pure.machineMakerLabel({ maker: '   ' }), 'その他');
assert.equal(pure.machineMakerLabel({}), 'その他');
assert.equal(pure.machineMakerLabel(null), 'その他');

// 一覧のボーダーは持ち玉の理論値。
assert.equal(pure.machineBorder({ hatsua: 319.7, heikin: 1200, heiren: 3.5 }).toFixed(1), '19.0');
assert.equal(pure.machineBorder({ hatsua: 0, heikin: 1200, heiren: 3.5 }), null);
assert.equal(pure.machineBorder({ hatsua: 319.7, heikin: 0, heiren: 3.5 }), null);
assert.equal(pure.machineBorder(null), null);

// 似た名前の台を見分ける印。デカヘソは当てはまる台だけ。
assert.deepEqual(pure.machineTraits({ hatsua: 319.6, heikin: 1370, heiren: 3.42, rounds: [{ balls: 1370 }] }), ['1/319.6', 'ミドル']);
assert.deepEqual(pure.machineTraits({ hatsua: 303.32, heikin: 1370, heiren: 3.08, rounds: [{ balls: 1370 }] }), ['1/303.3', 'ミドル']);
assert.deepEqual(pure.machineTraits({ hatsua: 349.9, heikin: 2131, heiren: 1.35, rounds: [{ balls: 280 }, { balls: 7000 }] }), ['1/349.9', 'ハイミドル', 'デカヘソ']);
assert.deepEqual([99.9, 129.7, 199.8, 239.1].map(hatsua => pure.machineTraits({ hatsua })[1]), ['甘デジ', 'ライトミドル', 'ライトミドル', 'ミドル']);
assert.deepEqual(pure.machineTraits({ hatsua: 34.3 }), ['1/34.3']);
assert.deepEqual([pure.machineTraits({ name: '試し打ち' }), pure.machineTraits(null)], [[], []]);

// メーカー複数＋名前検索の絞り込み。
const list = [
  { name: 'アルファ', maker: 'A' },
  { name: 'ベータ', maker: 'B' },
  { name: 'ガンマ', maker: '' },
  { name: 'アルファ2', maker: 'A' },
];
const names = xs => xs.map(x => x.name);
assert.deepEqual(names(pure.filterMachineList(list, '', [])), ['アルファ', 'ベータ', 'ガンマ', 'アルファ2']);
assert.deepEqual(names(pure.filterMachineList(list, '', ['A', 'B'])), ['アルファ', 'ベータ', 'アルファ2']);
assert.deepEqual(names(pure.filterMachineList(list, 'アルファ', ['A', 'B'])), ['アルファ', 'アルファ2']);
assert.deepEqual(names(pure.filterMachineList(list, 'ベ', [])), ['ベータ']);
assert.deepEqual(names(pure.filterMachineList(list, '', ['その他'])), ['ガンマ']);
assert.deepEqual(names(pure.filterMachineList(list, '', ['A', 'その他'])), ['アルファ', 'ガンマ', 'アルファ2']);
assert.deepEqual(names(pure.filterMachineList(list, '存在しない', [])), []);
assert.deepEqual(names(pure.filterMachineList([{ name: 'A1', maker: 'A' }], 'Ａ', [])), ['A1'], '全角もNFKCでそろえる');

// --- 画面の作り（当たりタブの順番・スペック行なし・detailsは閉じたまま） ---
const hitStart = html.indexOf('id="tab-hit"');
const hitEnd = html.indexOf('id="tab-border"');
const hitHtml = html.slice(hitStart, hitEnd);
const order = ['class="hit-hero"', '平均出玉（実測）', '確率・運・増減', 'id="sum-hit-total"', '当たりの記録', 'id="add-hit-btn"'];
const positions = order.map(x => hitHtml.indexOf(x));
assert.ok(positions.every(p => p >= 0), '当たりタブの項目がそろう');
assert.deepEqual([...positions].sort((a, b) => a - b), positions, '当たりタブの順番');
assert.ok(!html.includes('hit-hatsua-spec'), 'スペック 1/— の行と処理を消す');
assert.ok(!/<details[^>]*\bopen\b/.test(hitHtml.slice(hitHtml.indexOf('確率・運・増減') - 300)), 'detailsは最初は閉じる');
assert.ok(hitHtml.indexOf('id="add-hit-btn"') > hitHtml.indexOf('当たりの記録'));
assert.ok(hitHtml.indexOf('id="add-hit-btn"') < hitHtml.indexOf('id="hit-list"'), '追加ボタンは記録の見出しの横');
assert.ok(v8css.includes('#v-opacity-reset') && v8css.includes('min-height:44px'));
assert.ok(html.includes('id="v-opacity-reset"') && html.includes('初期値（55%）に戻す'));

// --- DOMの簡易モックで画面の関数を確かめる ---
function makeNode(tag) {
  const classes = new Set();
  const node = {
    tagName: String(tag).toUpperCase(), id: '', className: '', textContent: '', value: '',
    type: '', hidden: false, disabled: false, parentNode: null, onclick: null,
    style: { setProperty() {}, cssText: '' }, dataset: {}, attributes: {}, children: [], _html: '',
  };
  node.classList = {
    add(...cs) { cs.forEach(c => classes.add(c)); },
    remove(...cs) { cs.forEach(c => classes.delete(c)); },
    contains(c) { return classes.has(c); },
    toggle(c, force) {
      const on = force === undefined ? !classes.has(c) : !!force;
      if (on) classes.add(c); else classes.delete(c);
      return on;
    },
  };
  Object.defineProperty(node, 'innerHTML', {
    get() { return node._html; },
    set(v) { node._html = String(v); node.children = []; },
  });
  node.setAttribute = (name, value) => {
    node.attributes[name] = String(value);
    if (name === 'id') node.id = String(value);
    if (name === 'class') node.className = String(value);
  };
  node.getAttribute = name => (name in node.attributes ? node.attributes[name] : null);
  node.append = (...kids) => {
    for (const k of kids) {
      if (k && typeof k === 'object') { k.parentNode = node; node.children.push(k); }
      else if (k !== null && k !== undefined) node.textContent += String(k);
    }
  };
  node.appendChild = k => { node.append(k); return k; };
  node.replaceChildren = (...kids) => {
    node.children.forEach(c => { if (c && typeof c === 'object') c.parentNode = null; });
    node.children = [];
    node.textContent = '';
    node.append(...kids);
  };
  node.prepend = (...kids) => { node.children = [...kids, ...node.children]; };
  node.addEventListener = () => {};
  node.removeEventListener = () => {};
  node.querySelector = () => null;
  node.querySelectorAll = () => [];
  node.closest = () => null;
  node.focus = () => {};
  node.blur = () => {};
  return node;
}

function createApp() {
  const nodes = new Map();
  const storage = new Map();
  const get = id => {
    if (!nodes.has(id)) { const n = makeNode('div'); n.id = id; nodes.set(id, n); }
    return nodes.get(id);
  };
  const document = {
    getElementById: get,
    createElement: tag => makeNode(tag),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    body: makeNode('body'),
    documentElement: makeNode('html'),
  };
  const context = vm.createContext({
    window: { addEventListener() {}, scrollTo() {} },
    document,
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: k => storage.delete(k),
    },
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    location: { reload() {} },
  });
  vm.runInContext(script, context);
  return {
    context, storage, get,
    run: code => vm.runInContext(code, context),
    json: code => JSON.parse(JSON.stringify(vm.runInContext(code, context))),
  };
}

// --- 1. 当たり記録：新しい順の表示、編集・削除・元に戻すが正しい記録に効く ---
{
  const app = createApp();
  app.run(`
    S.hits = [
      { balls: 1000, rounds: [{ name: '10R', count: 1, balls: 1000 }] },
      { balls: 5000, rounds: [{ name: '10R', count: 5, balls: 1000 }] },
      { balls: 2000, rounds: [{ name: '10R', count: 2, balls: 1000 }] }
    ];
    var opened = [];
    openEditModal = function(idx) { opened.push(idx); };
    renderHitList();
  `);
  const listEl = app.get('hit-list');
  const texts = listEl.children.map(row => row.children[0].textContent);
  assert.deepEqual(texts, ['3', '2', '1'], '新しい順に並ぶ（番号は入力順のまま）');
  assert.deepEqual(listEl.children.map(row => row.children[2].textContent), ['2,000玉', '5,000玉', '1,000玉']);
  assert.equal(app.json('S.hits').map(h => h.balls).join(','), '1000,5000,2000', 'S.hits の並びは変えない');

  // 各行の編集ボタンは元の添字を指す。
  listEl.children.forEach(row => row.children[4].children[0].onclick());
  assert.deepEqual(app.json('opened'), [2, 1, 0]);

  // 保存と削除・元に戻す（saveは下書き保存の代わりに記録だけ保存）
  app.run(`
    save = function() { localStorage.setItem('pachinkoLog_v8', JSON.stringify({ hits: S.hits })); };
    recalc = function() {};
    showConfirm = function(msg, fn) { fn(); };
    clearSeisan = function() {};
    loadSeisan = function() {};
    calcSeisan = function() {};
    saveSeisan = function() {};
    renderRotSegments = function() {};
    updateHeader = function() {};
    updateNoriuchiMode = function() {};
    updateGuard = function() {};
    renderSpecRounds = function() {};
    autoGrowMemo = function() {};
    updateInvestBallBadge = function() {};
    updateStockClampNote = function() {};
    setDefaultStockCard = function() {};
    renderMachinePicker = function() {};
    updateRotationModeUI = function() {};
    save();
    renderHitList();
  `);
  // 表示2番目（番号2＝元の添字1の5000玉）を削除。
  listEl.children[1].children[4].children[1].onclick();
  assert.deepEqual(app.json('S.hits').map(h => h.balls), [1000, 2000], '表示2番目の削除は元の2件目に効く');
  assert.deepEqual(listEl.children.map(row => row.children[0].textContent), ['2', '1']);
  assert.deepEqual(listEl.children.map(row => row.children[2].textContent), ['2,000玉', '1,000玉']);

  // 元に戻すと削除前の3件に戻り、表示も新しい順になる。
  app.run('undoOnce()');
  assert.deepEqual(app.json('S.hits').map(h => h.balls), [1000, 5000, 2000], '元に戻すと削除前の記録に戻る');
  assert.deepEqual(listEl.children.map(row => row.children[0].textContent), ['3', '2', '1']);
}

// --- 2. 機種タブ：メーカー複数＋検索、一覧から選ぶと設定タブと一致 ---
{
  const app = createApp();
  app.run(`
    KISHU = [
      { name: 'アルファ', maker: 'A', hatsua: 300, heikin: 1500, heiren: 3, total: 100, total1R: 10, jikan: 200, rounds: [] },
      { name: 'ベータ', maker: 'B', hatsua: 319.7, heikin: 1200, heiren: 3.5, total: 100, total1R: 10, jikan: 200, rounds: [] },
      { name: 'ガンマ', maker: '', hatsua: 200, heikin: 1000, heiren: 2, total: 100, total1R: 10, jikan: 200, rounds: [] },
      { name: 'アルファ2', maker: 'A', hatsua: 250, heikin: 1300, heiren: 2.5, total: 100, total1R: 10, jikan: 200, rounds: [] }
    ];
    S.shop = null;
    S.kishu = null;
    var undoLog = [];
    beginUndo = function() { undoLog.push('begin'); };
    commitUndo = function() { undoLog.push('commit'); };
    recalc = function() {};
    save = function() {};
    renderMachinePicker();
  `);
  const makersEl = app.get('machine-makers');
  const listEl = app.get('machine-list');
  const rowNames = () => app.get('machine-list').children.map(row => row.children[0].children[0].textContent);
  const clickMaker = label => {
    const btn = app.get('machine-makers').children.find(b => b.textContent === label);
    assert.ok(btn, 'メーカーボタン ' + label);
    btn.onclick();
  };
  const clickRow = name => {
    const row = app.get('machine-list').children.find(r => r.children[0].children[0].textContent === name);
    assert.ok(row, '機種の行 ' + name);
    row.onclick();
  };

  // メーカーは空を「その他」にまとめ、複数選べる（どれも選ばない＝全部）。
  const makerLabels = makersEl.children.map(b => b.textContent);
  assert.deepEqual([...makerLabels].sort(), ['A', 'B', 'その他'].sort());
  assert.deepEqual(rowNames(), ['アルファ', 'ベータ', 'ガンマ', 'アルファ2']);

  // 一覧の行に名前・初当たり確率・メーカー・ボーダー・選択中の印がある。
  const betaRow = listEl.children.find(r => r.children[0].children[0].textContent === 'ベータ');
  const allText = el => typeof el === 'string' ? el : (el.children && el.children.length ? el.children.map(allText).join(' ') : String(el.textContent ?? ''));
  assert.match(allText(betaRow.children[0].children[1]), /1\/319\.7 ミドル B/);
  assert.match(allText(betaRow.children[0].children[1]), /B/);
  assert.equal(betaRow.children[1].children[0].textContent, '19.0');
  assert.equal(betaRow.children[1].children[1].textContent, 'ボーダー');

  clickMaker('A');
  clickMaker('B');
  assert.deepEqual(rowNames(), ['アルファ', 'ベータ', 'アルファ2'], 'AとBの両方を選べる');
  app.run("onMachineFindInput('アルファ')");
  assert.deepEqual(rowNames(), ['アルファ', 'アルファ2'], 'メーカーと名前検索を両方効かせる');
  app.run("onMachineFindInput('')");
  clickMaker('A');
  clickMaker('B');
  assert.deepEqual(rowNames(), ['アルファ', 'ベータ', 'ガンマ', 'アルファ2']);
  clickMaker('その他');
  assert.deepEqual(rowNames(), ['ガンマ'], '空のメーカーは「その他」で絞れる');
  assert.match(allText(listEl.children[0].children[0].children[1]), /その他/);
  clickMaker('その他');

  // 試し打ちは、検索・メーカー・1年使っていない台の扱いに関係なく、いつも一番上に1件だけ出る。
  for (const trialName of ['試し打ち', '試しうち']) {
    app.run(`KISHU.push({ name: '${trialName}', maker: 'その他', hatsua: 0, heikin: 0, heiren: 0, total: 0, total1R: 0, jikan: 0, rounds: [] }); renderMachinePicker();`);
    assert.deepEqual(rowNames(), ['試し打ち', 'アルファ', 'ベータ', 'ガンマ', 'アルファ2'], trialName + 'が先頭');
    clickMaker('A');
    app.run("onMachineFindInput('アルファ2')");
    assert.deepEqual(rowNames(), ['試し打ち', 'アルファ2'], '絞り込み中も先頭');
    app.run("onMachineFindInput('')");
    clickMaker('A');
    const trialRow = app.get('machine-list').children[0];
    assert.equal(trialRow.children[1].children.length, 0, '試し打ちにボーダーは出さない');
    trialRow.onclick();
    assert.equal(app.run('S.kishu.name'), trialName, '押すと試し打ちが選ばれる');
    app.run("KISHU.pop(); S.kishu = null; document.getElementById('in-kishu').value = ''; renderMachinePicker();");
  }

  // 店が未選択でも一覧は見え、一覧から選ぶと設定タブのセレクトと一致する。
  app.run('undoLog = []');
  clickRow('ベータ');
  assert.equal(app.run('S.shop'), null, '店は未選択のまま');
  assert.equal(app.run('S.kishu.name'), 'ベータ');
  assert.equal(app.get('in-kishu').value, 'ベータ', '設定タブの機種セレクトも一致');
  assert.equal(app.get('guard-border').classList.contains('show'), true);
  assert.equal(app.get('border-body').style.display, 'none');
  assert.ok(app.get('machine-list').children.length >= 1, 'ガードは一覧を隠さない');
  const selectedRow = () => app.get('machine-list').children.find(r => r.children[0].children[0].textContent === 'ベータ');
  assert.ok(selectedRow().className.includes('selected'));
  assert.equal(selectedRow().children[1].children[1].textContent, '選択中');
  assert.deepEqual(app.json('undoLog'), ['begin', 'commit'], '選択は設定タブと同じ元に戻す区切りを通る');

  // 足りないほうへ案内する。台が未選択のときは、下の一覧で選べるので機種タブの案内は出さない
  assert.deepEqual(app.json("[[false,false],[true,false],[false,true]].map(([a, b]) => guardText(a, b)[1])"), ['店を選ぶ', '台を選ぶ', '店を選ぶ']);
  assert.equal(app.get('guard-border-action').textContent, '店を選ぶ');
  assert.equal(app.get('pick-kishu').textContent, 'ベータ', '設定の機種欄に選んだ台が出る');
  app.run('S.kishu = null; updateGuard();');
  assert.equal(app.get('guard-border').classList.contains('show'), false);
  assert.equal(app.get('guard-main').classList.contains('show'), true);
  assert.equal(app.get('pick-kishu').textContent, '機種タブで選ぶ');

  // 設定タブから選んだときと同じ結果（同じ関数を通る）。
  app.run("S.kishu = null; document.getElementById('in-kishu').value = ''; renderMachinePicker();");
  assert.equal(app.get('in-kishu').value, '');
  assert.ok(!selectedRow().className.includes('selected'));
  app.get('in-kishu').value = 'ベータ';
  app.run('undoLog = []; onKishuChange();');
  assert.equal(app.run('S.kishu.name'), 'ベータ');
  assert.equal(app.get('in-kishu').value, 'ベータ');
  assert.ok(selectedRow().className.includes('selected'));
  assert.equal(selectedRow().children[1].children[1].textContent, '選択中');
  assert.deepEqual(app.json('undoLog'), ['begin', 'commit']);

  // 設定タブのメーカー絞り込みで候補に無い台も、一覧から選べば絞り込みを外して一致する。
  app.get('in-maker-filter').value = 'A';
  app.run('onMakerFilterChange()');
  assert.equal(app.run('S.kishu'), null);
  clickRow('ベータ');
  assert.equal(app.run('S.kishu.name'), 'ベータ');
  assert.equal(app.get('in-maker-filter').value, '');
  assert.equal(app.get('in-kishu').value, 'ベータ');
}

// --- 3. 表示設定：初期値（55%）に戻す。55%のときは押せない。同じ処理で保存 ---
{
  const startV8 = savedInit => {
    const key = 'appa-v8-display';
    let saved = savedInit;
    const els = {};
    const props = {};
    const querySelector = s => {
      if (!els[s]) els[s] = { textContent: '', value: '', disabled: false, setAttribute() {} };
      return els[s];
    };
    const document = {
      body: { dataset: {}, style: { setProperty(k, v) { props[k] = v; } } },
      querySelector,
      querySelectorAll(s) {
        const id = s.split(' ')[0].slice(1);
        const line = html.split('\n').find(l => l.includes('id="' + id + '"'));
        return els[s] = Array.from(line.matchAll(/<button\b/g), () => ({ setAttribute(k, v) { this[k] = v; } }));
      },
    };
    const window = { selectMeter() {} };
    const localStorage = {
      getItem(k) { assert.equal(k, key); return saved; },
      setItem(k, v) { assert.equal(k, key); saved = v; },
    };
    vm.runInNewContext(v8js.split(' const showSettings=')[0] + '})()', { document, window, localStorage });
    return {
      range: querySelector('#v-opacity input'),
      output: querySelector('#v-opacity output'),
      reset: querySelector('#v-opacity button'),
      props,
      saved: () => saved,
    };
  };

  // 初期値のときは押せない。
  const initial = startV8(null);
  assert.equal(Number(initial.range.value), 55);
  assert.equal(initial.output.textContent, '55%');
  assert.equal(initial.reset.disabled, true);

  // 65%で開いたら押せる。押すと55%に戻り、押せなくなり、保存される。
  const app = startV8(JSON.stringify({ density: '65' }));
  assert.equal(app.range.value, '65');
  assert.equal(app.output.textContent, '65%');
  assert.equal(app.reset.disabled, false);
  app.reset.onclick();
  assert.equal(app.range.value, '55');
  assert.equal(app.output.textContent, '55%');
  assert.equal(app.reset.disabled, true);
  assert.equal(app.props['--density'], 0.55);
  assert.equal(JSON.parse(app.saved()).density, '55');

  // スライダーと同じく、動かすと押せるようになり、changeで保存する。
  app.range.value = '70';
  app.range.oninput();
  assert.equal(app.output.textContent, '70%');
  assert.equal(app.reset.disabled, false);
  app.range.onchange();
  assert.equal(JSON.parse(app.saved()).density, '70');
  app.reset.onclick();
  assert.equal(JSON.parse(app.saved()).density, '55');
  assert.equal(app.reset.disabled, true);
}

console.log('PASS: 当たり・機種・表示設定の配置（新しい順の編集削除・差の言葉・メーカーと検索・選択一致・初期値に戻す）');
