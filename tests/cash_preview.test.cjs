const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../cash.js'), 'utf8');
const preview = new Function(source.slice(source.indexOf('function cashPreview('))+'\nreturn cashPreview')();
const shop = {kokan:28,feePct:2};
const own = preview(10000,0,shop,true,20000,5000);
assert.deepEqual([own.valid,own.fee,own.net,own.balls,own.after,own.remaining],[true,200,9800,2800,17200,12200]);
assert.equal(preview(10500,0,shop,true,2940,0).remaining,0);
assert.equal(preview(10500,0,shop,true,2940,1).valid,false);
assert.equal(preview(10500,0,shop,false,20000,0).valid,false);
assert.equal(preview(10000,0,shop,false,20000,0).valid,false);
assert.equal(preview(500,0,{kokan:27.5,feePct:0},true,20000,0).valid,false);
let balance = 20000;
for(let i=1;i<=3;i++){
  const worker = preview(10000,500,shop,false,balance,5000);
  assert.equal(worker.valid,true);
  assert.equal(worker.net,10290);
  assert.equal(worker.after,20000-i*2940);
  assert.equal(worker.remaining,15000-i*2940);
  balance=worker.after;
}
const edit = preview(5000,500,shop,false,balance,5000,{balls:-2940});
assert.equal(edit.after,balance+1400);
assert.equal(edit.remaining,balance+1400-5000);
console.log('本人換金・代打ち3回・不足・訂正後の残高 OK');
