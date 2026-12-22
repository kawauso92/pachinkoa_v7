// 保存場所ごとのエラーと送信済みの受付番号を検証する。
const assert = require('node:assert/strict');
const vm = require('node:vm');
const html = require('node:fs').readFileSync(require.resolve('../index.html'),'utf8');
const indicator = {style:{},classList:{add(){},remove(){}}};
let fail = true, message, removed = [];
const context = vm.createContext({
  window:{addEventListener(){}},document:{getElementById:()=>indicator,addEventListener(){}},
  localStorage:{getItem:()=>null,setItem(){if(fail)throw Error()},removeItem:k=>removed.push(k)},
  setTimeout(){},clearTimeout(){}
});
const run = s=>vm.runInContext(s,context);
run(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
context.showAlert = msg=>message=msg;
context.currentSessionDraft = ()=>({});
run('save()');
assert.match(indicator.textContent,/下書き.*保存できません/);
run('afterSendReload()');
assert.match(message,/送信済み/);
assert.deepEqual(removed,[]);
fail=false;
run("localSaveStatus('清算',false);save()");
assert.match(indicator.textContent,/清算.*保存できません/);
run("localSaveStatus('清算',true);save()");
assert.equal(indicator.textContent,'下書き保存済み');
