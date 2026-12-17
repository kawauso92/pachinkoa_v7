const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const helpers = html.slice(html.indexOf('function hasSessionInput('), html.indexOf('function fillDateIfEmpty('));
const dateFor = new Function('todayStr', helpers + '\nreturn sessionDate;')(() => '2027-01-01');
const idle = {date:'2026-12-31',autoDate:true,hitStart:'0',nodama:'0',stockStartAuto:true,stockStart:'5200'};
assert.equal(dateFor({}), '2027-01-01');
assert.equal(dateFor(idle), '2027-01-01');
assert.equal(dateFor({...idle,rotSegments:[{left:'',right:''}]}), '2027-01-01');
for (const change of [
  {autoDate:false},{autoDate:undefined},{rotStart:'0'},{tStart:'23:30'},{investB:'125'},
  {hitStart:'2'},{memo:'途中'},{hits:[{}]},{rotSegments:[{left:0}]},{stockStartAuto:false}
]) {
  assert.equal(dateFor({...idle,...change}), idle.date,JSON.stringify(change));
}
console.log('日付の自動入力・年越し・入力途中と手動指定の保持 OK');
