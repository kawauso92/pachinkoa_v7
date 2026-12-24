// 持ち玉比率は「使った玉数」の割合で、店の交換率や手数料では変わらないことのテスト
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const start = '// ==== 期待時給の純関数（ここから）';
const end = '// ==== 期待時給の純関数（ここまで）';
const code = html.slice(html.indexOf(start), html.indexOf(end));
const {cashToBalls} = new Function(`${code}\nreturn {cashToBalls};`)();

// 現金1万円＝貸玉2,500玉
assert.equal(cashToBalls(10000), 2500);
assert.equal(cashToBalls(0), 0);

// 画面・累計・送信・送信後の保存のすべてが同じ換算を使う（定義1＋使用5）
assert.equal((html.match(/cashToBalls\(/g) || []).length, 6);
assert.ok(!/invest \/ \(100 ?\/ ?kokan\)/.test(html), '現金を換金額で玉に直す式が残っていない');

// 報酬は比率ではなく現金投資額（円）で決まる
const rs = html.indexOf('function getKoujoRate(');
const re = html.indexOf('function calcHoshuLocal(');
const {calcFinalReward} = new Function(`${html.slice(rs, re)}\nreturn {calcFinalReward};`)();
assert.deepEqual(calcFinalReward(12600, 1500, 10000, '代1'), {base:12500, koujo:3740, final:8760, rate:0.374});
assert.ok(!/ochi|cashToBalls/.test(html.slice(rs, re)), '報酬の計算に持ち玉比率を使わない');
console.log('PASS: 持ち玉比率は玉数の割合、報酬は現金投資額で計算');
