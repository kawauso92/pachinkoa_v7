// 依頼時に渡していない機種で、直す前後を比べる
const fs=require('fs'),O=require('./hyou.orig.js'),N=require('./hyou.js'),seen=new Set(['a','b','c'].flatMap(f=>JSON.parse(fs.readFileSync(`data/${f}.json`)).map(m=>m.id)));
const run=(H,m,s)=>{try{return (H.calculate(m.tables).total1R/s-1)*100}catch{return NaN}};let n=0,a=0,b=0;
for(const m of JSON.parse(fs.readFileSync(process.argv[2]))){if(seen.has(m.id))continue;n++;const c=m.sum.conds[0],s=c.ts/c.avgR,x=run(O,m,s),y=run(N,m,s);if(Math.abs(x)<=1)a++;if(Math.abs(y)<=1)b++;if((Math.abs(x)<=1)!==(Math.abs(y)<=1)||Math.abs(x-y)>.1)console.log(m.id,m.sum.name.slice(0,28),x.toFixed(2)+'% → '+y.toFixed(2)+'%')}
console.log(`渡していない${n}機種　前${a}　後${b}`);
