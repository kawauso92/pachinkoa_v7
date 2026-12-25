// 使い方：TMPDIR=作業場所 node collect.test.mjs gasフォルダの絶対パス 記事データ.json 足すファイル.gs
// 架空のサイトとGASを立て、本物の記事で collect.mjs を最初から最後まで動かす
import http from 'node:http';import fs from 'node:fs';import {spawn} from 'node:child_process';import {createRequire} from 'node:module';import assert from 'node:assert/strict';
const [gas,data,pasteF]=process.argv.slice(2);process.argv.splice(2);const T=createRequire(gas+'/')(gas+'/KishuRename.test.cjs');
const D=JSON.parse(fs.readFileSync(data));D.forEach(d=>{d.spec.modified_gmt=d.spec.date;d.detail.modified_gmt=d.detail.date||d.spec.date});const env=T.createEnv([T.CODE_GS,fs.readFileSync(pasteF,'utf8')]);T.setupSheets(env,{map:[],records:[],kishus:[T.makeKishuRow('台',200)],autoStart:''});env.sandbox.isAuthorizedToken=t=>t==='SECRET9';
const cat={1:D.map(d=>d.spec),205:D.map(d=>d.detail)};let deny=false,sent=0;
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://x');if(u.pathname==='/site'){if(deny){r.statusCode=403;return r.end()}const p=u.searchParams,inc=p.get('include')?.split(',');let l=cat[p.get('categories')];if(inc)l=l.filter(x=>inc.includes(String(x.id)));const n=+p.get('per_page'),g=+(p.get('page')||1);r.setHeader('x-wp-totalpages',Math.ceil(l.length/n));return r.end(JSON.stringify(l.slice((g-1)*n,g*n)))}
 if(u.pathname==='/out')return r.end(srv.last);let b='';q.setEncoding('utf8');q.on('data',c=>b+=c).on('end',()=>{if(q.method==='POST'){sent++;srv.last=env.sandbox.doPost({postData:{contents:b}}).text;r.statusCode=302;r.setHeader('location','/out');return r.end()}r.end(env.sandbox.doGet({parameter:Object.fromEntries(u.searchParams)}).text)})}).listen(0,'127.0.0.1',async()=>{
 const o='http://127.0.0.1:'+srv.address().port,tf=process.env.TMPDIR+'/tok';
 const run=(...a)=>new Promise(ok=>{const c=spawn('node',[gas+'/../collect/collect.mjs',...a],{env:{...process.env,http_proxy:'',HTTP_PROXY:'',NODE_USE_ENV_PROXY:'',KISHU_SITE:o+'/site',KISHU_GAS:o+'/gas',KISHU_TOKEN_FILE:tf,KISHU_PAUSE:0}});let t='';c.stdout.on('data',x=>t+=x);c.stderr.on('data',x=>t+=x);if(a[0]==='--set-token')c.stdin.end('SECRET9\n');c.on('close',code=>ok([code,t]))});
 try{fs.rmSync(tf,{force:true});let x=await run();assert.equal(x[0],1);assert.match(x[1],/--set-token/);
 x=await run('--set-token');assert.equal(x[0],0,x[1]);assert.ok(!x[1].includes('SECRET9'));assert.equal(fs.statSync(tf).mode&0o777,0o600);
 x=await run();assert.equal(x[0],0,x[1]);console.log(x[1].trim().split('\n').filter((_,i,a)=>!i||i>=a.length-2).join('\n'));const n=env.getSheet('機種候補').getLastRow();
 const s0=sent;x=await run();assert.match(x[1],/今回送る 0件/);assert.equal(sent,s0);
 cat[205][cat[1].findIndex(x=>x.date>'2025-06')].modified_gmt='2027-01-01T00:00:00';x=await run();assert.match(x[1],/今回送る 1件/);assert.equal(env.getSheet('機種候補').getLastRow(),n);
 deny=true;x=await run();assert.equal(x[0],1);assert.match(x[1],/403/);deny=false;fs.writeFileSync(tf,'BADTOKEN');x=await run();assert.match(x[1],/合言葉が違います/);assert.ok(!x[1].includes('BADTOKEN'));console.log('PASS: 通し（初回・2回目0件・更新1件・403・合言葉違い）')}catch(e){console.log('FAIL',e.message);process.exitCode=1}finally{srv.close();fs.rmSync(tf,{force:true})}});
