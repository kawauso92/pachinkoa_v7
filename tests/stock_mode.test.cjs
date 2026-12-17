const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    value:'', textContent:'', className:'', style:{}, attributes:{},
    classList:{toggle(){},add(){},remove(){}}, setAttribute(name, value){this.attributes[name] = value;},
    replaceChildren(){}, appendChild(){},
  });
  return elements.get(id);
}
let selected = {textContent:'自分'};
const context = vm.createContext({window:{addEventListener(){}},
  document:{createElement:() => ({}), getElementById:element, querySelector:() => selected, querySelectorAll:() => []},
  localStorage:{getItem:() => null}, console, setTimeout(){}, clearTimeout(){}});
vm.runInContext(script, context);
vm.runInContext('recalc = () => {}; save = () => {}; triggerRuikeiSync = () => {}', context);

vm.runInContext('toggleNoriuchi()', context);
assert.equal(vm.runInContext('S.noriuchi', context), true);
// 清算計算機は設定タブで常に表示（ノリうちの切り替えで隠さない）
assert.notEqual(element('section-seisan').style.display, 'none');
assert.equal(element('nori-toggle').attributes['aria-pressed'], 'true');
selected = {textContent:'代1'};
vm.runInContext('setDefaultStockCard(false)', context);
assert.equal(element('in-stock-card').value, '代1');
vm.runInContext('S.stockCardManual = true', context);
element('in-stock-card').value = '友達';
selected = {textContent:'自分'};
vm.runInContext('setDefaultStockCard(false)', context);
assert.equal(element('in-stock-card').value, '友達');
vm.runInContext('toggleNoriuchi()', context);
assert.equal(vm.runInContext('S.noriuchi', context), false);
assert.notEqual(element('section-seisan').style.display, 'none', 'ノリうちを切っても清算計算機は表示したまま');
vm.runInContext("S.shop = {name:'A'}; stockBalancesCache = [{shop:'A', card:'自分', balance:750}]; S.stockStartAuto = false", context);
element('in-stock-card').value = '自分';
element('in-stock-start').value = '';
vm.runInContext('applyStockBalance()', context);
assert.equal(element('in-stock-start').value, '750');
assert.equal(vm.runInContext('S.stockStartAuto', context), true);
element('in-stock-start').value = '700';
vm.runInContext('onStockInput(true)', context);
assert.equal(vm.runInContext('S.stockStartAuto', context), false);
assert.ok(element('stock-balance-note').textContent.includes('異なります'));
element('in-stock-card').value = '未登録';
element('in-stock-start').value = '';
vm.runInContext('applyStockBalance()', context);
assert.equal(element('in-stock-start').value, '');
assert.ok(element('stock-balance-note').textContent.includes('未登録'));
// 未登録では手入力を保持し、別カードの自動入力値は持ち越さない。
element('in-stock-start').value = '7350';
vm.runInContext('applyStockBalance()', context);
assert.equal(element('in-stock-start').value, '7350');
element('in-stock-start').value = '750';
vm.runInContext('S.stockStartAuto = true; S.stockAutoValue = 750; applyStockBalance()', context);
assert.equal(element('in-stock-start').value, '');
assert.equal(vm.runInContext('S.stockAutoValue', context), null);
// 登録済みのゼロ残高は未登録と区別して自動入力する。
element('in-stock-card').value = 'ゼロ';
vm.runInContext("stockBalancesCache = [{shop:'A', card:'ゼロ', balance:0}]; applyStockBalance()", context);
assert.equal(element('in-stock-start').value, '0');
element('in-stock-card').value = '自分';
vm.runInContext("stockBalancesCache = [{shop:'A', card:'自分', balance:-2000}]", context);
vm.runInContext('applyStockBalance()', context);
assert.equal(element('in-stock-start').value, '');
assert.ok(element('stock-balance-note').textContent.includes('棚卸し'));
const chips = ['自分', '代1'].map(name => ({textContent:name, selected:false,
  classList:{toggle(_name, enabled){this.owner.selected = enabled}}}));
chips.forEach(chip => { chip.classList.owner = chip; });
context.document.querySelectorAll = () => chips;
context.document.querySelector = () => chips.find(chip => chip.selected) || null;
context.localStorage.getItem = key => key === 'pachinkoLog_v8' ? JSON.stringify({uchi:'ノリうち'}) : null;
vm.runInContext('updateRotationModeUI=()=>{}; renderRotSegments=()=>{}; updateInvestBallBadge=()=>{}; updateStockClampNote=()=>{}; getRuikeiData=()=>({rewardVersion:1}); updateHeader=()=>{}; updateTrialMode=()=>{}', context);
vm.runInContext('loadData()', context);
assert.equal(vm.runInContext('S.noriuchi', context), true);
assert.equal(chips[0].selected, true);
assert.equal(chips[1].selected, false);
assert.equal(element('in-stock-card').value, '自分');
const chipWrap = element('uchi-chips');
chipWrap.children = [];
chipWrap.appendChild = child => chipWrap.children.push(child);
element('stock-card-options').appendChild = () => {};
context.document.createElement = () => ({});
vm.runInContext("UCHI = [{name:'自分'}, {name:'代1'}]; buildUchiChips()", context);
assert.deepEqual(chipWrap.children.map(chip => chip.textContent), ['自分', '代1']);
console.log('PASS: ノリうち独立切替、打ち手カード既定、手入力保持');

// 履歴がなくても設定の打ち手をカード候補にする。
const cardOptions = element('stock-card-options');
cardOptions.children = [];
cardOptions.replaceChildren = () => { cardOptions.children = []; };
cardOptions.appendChild = option => cardOptions.children.push(option);
vm.runInContext("UCHI = [{name:'自分'}, {name:'代1'}, '友達', {name:'ノリうち'}, {name:'自分'}]; stockBalancesCache = null; updateStockCardOptions()", context);
assert.deepEqual(cardOptions.children.map(option => option.value), ['自分', '代1', '友達']);
vm.runInContext("stockBalancesCache = [{shop:'A',card:'旧カード',balance:50}, {shop:'B',card:'別店',balance:10}]; updateStockCardOptions()", context);
assert.deepEqual(cardOptions.children.map(option => option.value), ['自分', '代1', '友達', '旧カード']);
console.log('PASS: 設定の打ち手から貯玉カード候補を自動読込');

// メインには選択欄を置かず、設定の選択肢を入力済みの文字で絞り込まない。
const mainTab = html.slice(html.indexOf('id="tab-main"'),html.indexOf('id="tab-hit"'));
const settingsTab = html.slice(html.indexOf('id="tab-setting"'));
assert.ok(!mainTab.includes('id="in-stock-card"'));
assert.ok(mainTab.includes('id="stock-other-card"'));
assert.ok(settingsTab.includes('<select id="stock-card-options"'));
assert.ok(!html.includes('list="stock-card-options"'));
assert.equal(cardOptions.value,'自分');
assert.equal(cardOptions.children[0].textContent,'自分（本人）');
assert.equal(element('stock-other-card').hidden,true);
element('in-stock-card').value='予備';
vm.runInContext('updateStockCardOptions()',context);
assert.equal(cardOptions.value,'予備');
assert.equal(element('stock-other-card').hidden,false);
assert.deepEqual(cardOptions.children.map(o=>o.value),['自分','代1','友達','旧カード','予備']);
console.log('PASS: 設定にカード一覧を表示、別カード名をメインで識別');
