// spec.js の結果を、Python版の結果（expected）と完全一致で比べる　使い方：node check.cjs [data.json]
const S=require('../src/spec.js'),D=JSON.parse(require('fs').readFileSync(process.argv[2]||__dirname+'/data.json')),assert=require('node:assert/strict');let ok=0,shown=0;
const plain=x=>JSON.parse(JSON.stringify(x));
for(const d of D){try{assert.deepEqual(plain(S.readMachine(d.spec,d.detail)),d.expected);ok++}catch(e){if(shown++<5)console.log(d.expected.id,d.expected.title.slice(0,30),String(e.message).split('\n').slice(0,14).join('\n'))}}
console.log(`一致 ${ok}/${D.length}`);process.exit(ok===D.length?0:1);
