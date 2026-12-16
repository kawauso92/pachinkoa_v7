// 換金は稼働送信から独立。台移動後も当日の履歴を台帳から読み直す。
(()=>{
 const root=document.createElement('div')
 root.className='v-backdrop'
 root.hidden=true
 root.innerHTML=`<section class="v-cash" role="dialog" aria-label="途中換金" aria-modal="true">
 <div class="v-line"><h3>途中換金</h3><button id="cash-close">閉じる</button></div>
 <small id="cash-shop"></small><div class="v-line" id="cash-summary"></div>
 <div id="cash-form" hidden>
 <div class="v-line"><span id="cash-mode">遊技資金</span><button id="cash-cancel" hidden>編集をやめる</button></div>
 <div class="v-choice" id="cash-base"><button>5,000円</button><button>10,000円</button><button>その他</button></div>
 <input type="number" inputmode="numeric" id="cash-custom" hidden min="1000" max="100000" step="1000" aria-label="遊技資金" placeholder="1,000円単位">
 <small>追加で交換</small>
 <div class="v-choice" id="cash-extra"><button>なし</button><button>＋500円</button><button>＋1,000円</button></div>
 <div id="cash-detail"></div><button class="primary" id="cash-save"></button></div>
 <div role="status"></div><button id="cash-retry" hidden>記録結果を照会</button><div id="cash-list"></div></section>`
 document.body.append(root)
 const q=s=>root.querySelector(s),open=document.getElementById('v-cash-open')
 const yen=n=>Number(n).toLocaleString('ja-JP')+'円'
 window.syncCashButton=(worker,date,uchi)=>{
   open.hidden=!worker
   if(!worker||date!==state?.date||uchi!==state?.uchi)open.textContent='途中換金'
 }
 const pendingKey='v8-pending-cash'
 let state,items=[],busy=false,edit=null,pick=1,extra=500
 function message(text){q('[role=status]').textContent=text}
 function preview(){
   const feePct=state.feePct
   const base=[5000,10000,Number(q('#cash-custom').value)][pick]
   const amount=base+extra,fee=amount*feePct/100
   const net=amount-fee,balls=Math.round(amount*state.kokan/100)
   const valid=Math.abs(amount*state.kokan/100-balls)<1e-7&&base>0&&base<=100000&&base%1000===0&&net>=base&&Number.isSafeInteger(fee)
   return {base,amount,fee,balls,net,valid}
 }
 function line(label,value){
   const div=document.createElement('div'),b=document.createElement('b')
   div.className='v-line';div.textContent=label;b.textContent=value;div.append(b)
   return div
 }
 function paint(){
   const {base,amount,net,balls,fee,valid}=preview()
   q('#cash-custom').hidden=pick!==2
   q('#cash-mode').textContent=edit?'換金の修正':'今回の遊技資金'
   q('#cash-cancel').hidden=!edit
   for(const [sel,k] of [['#cash-base',pick],['#cash-extra',extra/500]]){
     Array.from(q(sel).children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)))
   }
   q('#cash-extra button').hidden=state.feePct!==0
   const detail=q('#cash-detail')
   if(valid)detail.replaceChildren(line('交換額　'+balls.toLocaleString('ja-JP')+'玉',yen(amount)),line('手数料 '+state.feePct+'%',yen(fee)),line('手取り',yen(net)),line('持ち帰り分',yen(net-base)),line('今回の請求額',yen(extra)))
   else detail.textContent=Math.abs(amount*state.kokan/100-balls)>1e-7?'端玉が発生します。追加金額を変更してください':net<base?'手取りが遊技資金に足りません':'1,000円単位で入力してください'
   q('#cash-save').disabled=busy||!valid
   q('#cash-save').textContent=edit?'修正を保存':valid?yen(amount)+'の換金を記録':'換金を記録'
 }
 function reset(item=null){
   edit=item
   const base=item?.meta.base??10000
   pick=base===5000?0:base===10000?1:2
   extra=item?.meta.extra??(state.feePct?500:0)
   q('#cash-custom').value=pick===2?base:''
   paint()
 }
 function history(){
   const sum=items.reduce((n,r)=>n+r.meta.extra,0)
   q('#cash-summary').replaceChildren('当日 '+items.length+'回',line('請求累計　',yen(sum)))
   open.textContent='途中換金'+(items.length?'　'+items.length+'回・'+yen(sum):'')
   const list=q('#cash-list')
   list.replaceChildren()
   for(const item of items){
     const div=document.createElement('div'),span=document.createElement('span'),sub=document.createElement('small')
     div.className='cash-row'
     span.textContent=item.registeredAt.slice(11,16)+'　'+yen(item.amount)
     sub.textContent=item.shop+' / '+item.card+'　請求 '+yen(item.meta.extra)+(item.meta.paid?' 回収済':'')
     span.append(sub);div.append(span)
     if(!item.meta.paid&&item.shop===state.shop&&item.card===state.card){
       const change=document.createElement('button'),del=document.createElement('button')
       change.textContent='修正';del.textContent='取消'
       change.disabled=item.meta.feePct!==state.feePct||item.meta.kokan!==state.kokan
       change.onclick=()=>{reset(item);q('.v-cash').scrollTop=0}
       del.onclick=()=>showConfirm(span.textContent+' の換金を取り消しますか？',()=>send({action:'cashVoid',id:item.id,version:item.meta.version}))
       div.append(change,del)
     }
     list.append(div)
   }
 }
 async function request(data){
   const response=await gasFetch(data?GAS_URL:GAS_URL+'?action=stockLedger',data?{method:'POST',redirect:'follow',headers:{'Content-Type':'text/plain'},body:JSON.stringify(data)}:{redirect:'follow'})
   if(!response.ok)throw Error('通信失敗')
   const result=await response.json()
   if(!result.success)throw Object.assign(Error(result.error||'記録失敗'),{rejected:true})
   return result
 }
 async function refresh(){
   q('#cash-form').hidden=true
   q('#cash-list').replaceChildren()
   q('#cash-summary').replaceChildren()
   q('#cash-retry').hidden=true
   const ledger=await request()
   if(ledger.cashVersion!==1)throw Error('途中換金にはサーバー更新が必要です。従来の換金方法をお使いください。')
   items=ledger.rows.filter(r=>r.date===state.date&&r.status==='有効'&&r.memo?.startsWith('CASH1:'))
    .map(r=>({...r,meta:JSON.parse(r.memo.slice(6))})).filter(r=>r.meta.uchi===state.uchi).reverse()
   history()
   const pending=JSON.parse(localStorage.getItem(pendingKey)||'null')
   if(pending){
     if(!ledger.rows.some(r=>r.id===pending.id)){
       message(pending.date+' '+pending.shop+' '+pending.uchi+' '+yen(pending.base+pending.extra)+' の送信結果が未確認です')
       q('#cash-retry').hidden=false;q('#cash-retry').textContent='同じ受付番号で再送'
       q('#cash-retry').onclick=()=>send(pending)
       return
     }
     localStorage.removeItem(pendingKey)
   }
   reset()
   q('#cash-form').hidden=false
   message('現金投資には実際に使った額を入力してください')
 }
 async function sync(){
   if(busy)return
   busy=true
   message('台帳を確認中…')
   try{await refresh()}
   catch(e){message(e.message);q('#cash-retry').hidden=false;q('#cash-retry').textContent='再読み込み';q('#cash-retry').onclick=sync}
   finally{busy=false;paint()}
 }
 async function send(data){
   if(busy)return
   busy=true
   root.querySelector('section').inert=true
   message('記録中…')
   try{
     if(data.action==='cashAdd')localStorage.setItem(pendingKey,JSON.stringify(data))
     const result=await request(data)
     if(result.id!==data.id)throw Error('受付番号を確認できません')
     if(data.action==='cashAdd')localStorage.removeItem(pendingKey)
     message('記録しました')
   }catch(e){
     if(e.rejected&&data.action==='cashAdd')localStorage.removeItem(pendingKey)
     showAlert(e.rejected?e.message:'結果を確認できません。再登録する前に履歴を確認してください。')
   }finally{
     if(stockBalancePromise)await stockBalancePromise
     await loadStockBalances(true)
     busy=false;await sync()
     root.querySelector('section').inert=false
   }
 }
 q('#cash-save').onclick=()=>{
   const {valid,base}=preview()
   if(!valid||busy)return
   if(edit)send({action:'cashEdit',id:edit.id,version:edit.meta.version,base,extra})
   else{
     const available=stockBalancesCache?.find(r=>r.shop===state.shop&&r.card===state.card)?.balance
     const alreadyUsed=Number(document.getElementById('in-invest-ball').value)
     if(available!=null && available<preview().balls+alreadyUsed)return message('今回の使用玉数と換金額が台帳残高を超えます')
     send({...state,action:'cashAdd',id:crypto.randomUUID(),base,extra})
   }
 }
 q('#cash-custom').oninput=paint
 q('#cash-cancel').onclick=()=>reset()
 q('#cash-close').onclick=()=>{if(!busy){root.hidden=true;open.focus()}}
 Array.from(q('#cash-base').children).forEach((b,i)=>b.onclick=()=>{pick=i;paint()})
 Array.from(q('#cash-extra').children).forEach((b,i)=>b.onclick=()=>{extra=i*500;paint()})
 open.onclick=()=>{
   if(busy)return
   fillDateIfEmpty()
   const date=document.getElementById('in-date').value,card=document.getElementById('in-stock-card').value.trim()
   if(!S.shop||!date||!card)return showAlert('店、日付、貯玉カードを確認してください')
   state={date,shop:S.shop.name,card,uchi:selectedUchiName(),kokan:Number(S.shop.kokan),feePct:Number(S.shop.feePct||0)}
   if(state.uchi==='自分'||S.noriuchi)return showAlert('途中換金は代打ち専用です。自分の換金はApp Bから記録してください。')
   root.hidden=false
   q('#cash-shop').textContent=[date,state.uchi,state.shop,card+'カード',state.kokan+'玉交換'].join(' ／ ')
   q('#cash-close').focus()
   sync()
 }
})()
