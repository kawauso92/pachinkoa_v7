// 店の実質交換率を使った清算と手入力の復元を確認する。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require.resolve('../index.html'),'utf8');
const elements = new Map(), storage = new Map();
function field(id) {
  if (!elements.has(id)) elements.set(id, {value:'', defaultValue:id==='seisan-kokan'?'28':'', style:{}, setAttribute(){}});
  return elements.get(id);
}
const ctx = vm.createContext({
  setTimeout(){},clearTimeout(){},window:{addEventListener(){}}, document:{getElementById:field, addEventListener(){}},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}
});
const run = code => vm.runInContext(code,ctx);
run(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
run('renderSeisan = result => globalThis.result = result; loadSeisan()');
const rate=field('seisan-kokan'), slot=field('seisan-slot-rate');
field('seisan-jibun-recover').value='2800';
field('seisan-slot-jibun-recover').value='560';
slot.value='5.6';
run('S.shop={kokan:28,feePct:2}; syncSeisanRates(true); saveSeisan()');
assert.equal(rate.value,'28.571');
assert.equal(ctx.result.pachinko.rate,28/.98);
assert.equal(Math.round(ctx.result.pachinko.jKosshi),9800);
assert.equal(slot.value,'5.6');
assert.equal(Math.round(ctx.result.combined.gassan),19600);
assert.match(field('seisan-fee').textContent,/2%/);
assert.match(field('seisan-slot-effective').textContent,/5.714/);
slot.value='5.2';
field('seisan-slot-jibun-recover').value='520';
field('seisan-slot-jibun-recover-cash').value='1000';
run('calcSeisan();saveSeisan();loadSeisan()');
assert.equal(slot.value,'5.2');
assert.equal(ctx.result.slot.rate,5.2/.98);
assert.equal(Math.round(ctx.result.slot.jKosshi),10800);
assert.match(field('seisan-slot-effective').textContent,/5.306/);
rate.value='27.5';
run('saveSeisan(); loadSeisan(); syncSeisanRates()');
assert.equal(rate.value,'27.5');
run('clearSeisan()');
assert.equal(rate.value,'28.571');
assert.equal(storage.has('seisan_v1'),false);
run('S.shop={kokan:30,feePct:0}; syncSeisanRates(true)');
assert.equal(rate.value,'30');
run('S.shop=null; syncSeisanRates(true)');
assert.equal(rate.value,'28');

storage.set('seisan_v1',JSON.stringify({'seisan-slot-rate':'5.306','seisan-slot-jibun-recover':'520'}));
run('S.shop={kokan:28,feePct:2};loadSeisan();saveSeisan();loadSeisan()');
assert.equal(ctx.result.slot.rate,5.306);
assert.equal(field('seisan-slot-convert').hidden,false);
slot.value='5.2';
run('useNominalSlotRate()');
assert.equal(ctx.result.slot.rate,5.2/.98);
run('S.shop={kokan:28,feePct:0};syncSeisanRates(true)');
assert.equal(ctx.result.slot.rate,5.2);
assert.match(field('seisan-fee').textContent,/0%/);
run('S.shop=null;syncSeisanRates(true)');
assert.match(field('seisan-fee').textContent,/未選択/);
// 旧入力の打ち直し時も、手数料は一度だけ。元に戻すと旧入力の扱いに戻る。
storage.set('seisan_v1',JSON.stringify({'seisan-slot-rate':'5.306','seisan-slot-jibun-recover':'520'}));
run('S.shop={name:"美原",kokan:28,feePct:2};loadSeisan()');
const old=run('currentDraftSnapshot()');
slot.value='5.2';
run("onDraftInput({target:{id:'seisan-slot-rate',tagName:'INPUT'}}); calcSeisan(); saveSeisan(); loadSeisan()");
assert.equal(Math.round(ctx.result.slot.jKosshi),9800);
assert.equal(field('seisan-slot-convert').hidden,true);
assert.match(field('seisan-fee').textContent,/美原.*2%/);
storage.set('seisan_v1',JSON.stringify(old.seisan));
run('loadSeisan()');
assert.equal(ctx.result.slot.rate,5.306);
