// 換金の連打と拒否後の金額保持を仮の台帳で確認する。
const assert = require('node:assert/strict');
const vm = require('node:vm');
const elements = {};
const el = key => elements[key] ??= {
  children:[{},{},{}].map(()=>({setAttribute(){}})),value:'',querySelector:el,
  setAttribute(){},replaceChildren(){},append(){},focus(){}
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const writes=[];
let offline=false;
const ctx = {
  document:{createElement:()=>el('root'),body:el('body'),getElementById:el},window:{},
  selectedUchiName:()=> 'テスト',S:{shop:{name:'店',kokan:28,feePct:2}},
  localStorage:{getItem:()=>null,setItem(){},removeItem(){}},crypto:{randomUUID:()=> 'id'},
  fillDateIfEmpty(){},stockBalancePromise:null,loadStockBalances(){},GAS_URL:'mock',showAlert(){},
  gasFetch:async(_,options)=>{
    if(options.method==='POST')return new Promise(resolve=>writes.push(success=>resolve({ok:true,json:()=>({success,id:'id'})})));
    if(offline)throw Error();
    return {ok:true,json:()=>({success:true,cashVersion:1,rows:[{status:'有効',shop:'店',card:'テスト',balls:20000}]})};
  }
};
vm.runInNewContext(require('node:fs').readFileSync(require.resolve('../cash.js'),'utf8'),ctx);
(async()=>{
  el('in-date').value='2026-12-01';
  el('in-stock-card').value='テスト';
  el('v-cash-open').onclick();
  await tick();
  el('#cash-base').children[2].onclick();
  el('#cash-custom').value='7000';
  const button=el('#cash-save');
  button.onclick();button.onclick();
  assert.equal(writes.length,1);
  assert.equal(button.textContent,'記録中…');
  writes[0](false);
  await tick();
  assert.equal(el('#cash-custom').value,'7000');
  assert.equal(button.disabled,false);
  button.onclick();
  offline=true;
  writes[1](true);
  await tick();
  assert.match(el('[role=status]').textContent,/記録済み/);
  assert.equal(el('#cash-form').hidden,true);
  assert.equal(el('section').inert,false);
})().catch(e=>{console.error(e);process.exitCode=1});
