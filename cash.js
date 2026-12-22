// 換金は稼働送信から独立。台移動後も当日の履歴を台帳から読み直す。
(()=>{
 const root=document.createElement('div')
 root.className='v-backdrop'
 root.hidden=true
 root.innerHTML=`<section class="v-cash" role="dialog" aria-label="途中換金" aria-modal="true">
 <div class="v-line"><h3>途中換金</h3><button id="cash-close">閉じる</button></div>
 <small id="cash-shop"></small><div class="v-line" id="cash-summary"></div>
 <div id="cash-balance"></div><div id="cash-form" hidden>
 <div class="v-line"><span id="cash-mode">遊技資金</span><button id="cash-cancel" hidden>編集をやめる</button></div>
 <div class="v-choice" id="cash-base"><button>5,000円</button><button>10,000円</button><button>その他</button></div>
 <input type="number" inputmode="numeric" id="cash-custom" hidden min="1000" max="100000" step="1000" aria-label="遊技資金" placeholder="1,000円単位">
 <small id="cash-extra-label">追加で交換</small>
 <div class="v-choice" id="cash-extra"><button>なし</button><button>＋500円</button><button>＋1,000円</button></div>
 <div id="cash-detail"></div><button class="primary" id="cash-save"></button></div>
 <button id="cash-next" hidden>続けて換金</button><div role="status"></div><button id="cash-retry" hidden>記録結果を照会</button><div id="cash-list"></div></section>`
 document.body.append(root)
 const q=s=>root.querySelector(s),open=document.getElementById('v-cash-open')
 const yen=n=>Number(n).toLocaleString('ja-JP')+'円'
 const settings=document.getElementById('cash-settings')
 const ballsText=n=>n.toLocaleString('ja-JP')+'玉'
 const ownerKey='v8-owner-cash'
 const workerKey='v8-pending-cash'
 let state,items=[],busy=false,edit=null,pick=1,extra=500,balance=0,owner=false
 window.syncCashButton=()=>{
   const self=selectedUchiName()==='自分'
   open.hidden=S.noriuchi||S.shop?.feePct===undefined
   settings.hidden=open.hidden||!self||!!S.kishu
   if(self)open.textContent='自分の換金'
   else if(state?.uchi!==selectedUchiName()||state.date!==document.getElementById('in-date').value)open.textContent='途中換金'
 }
 function message(text){q('[role=status]').textContent=text}
 function preview(){
   const base=[5000,10000,Number(q('#cash-custom').value)][pick]
   return cashPreview(base,extra,state,owner,balance,Number(document.getElementById('in-invest-ball').value),edit)
 }
 function line(label,value){
   const div=document.createElement('div'),b=document.createElement('b')
   div.className='v-line';div.textContent=label;b.textContent=value;div.append(b)
   return div
 }
 function paint(){
   const {base,amount,net,balls,fee,valid,error,after,remaining}=preview()
   q('#cash-custom').hidden=pick!==2
   q('#cash-mode').textContent=owner?'換金する額面':edit?'換金の修正':'今回の遊技資金'
   q('#cash-extra').hidden=q('#cash-extra-label').hidden=owner
   q('#cash-cancel').hidden=!edit
   for(const [sel,k] of [['#cash-base',pick],['#cash-extra',extra/500]]){
     Array.from(q(sel).children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)))
   }
   q('#cash-extra button').hidden=state.feePct!==0
   const detail=q('#cash-detail')
   if(!valid)detail.textContent=error
   else{
     detail.replaceChildren(line('交換額　'+ballsText(balls),yen(amount)),line('手数料 '+state.feePct+'%',yen(fee)),line('手取り',yen(net)))
     if(!owner)detail.append(line('持ち帰り分',yen(net-base)),line('今回の請求額',yen(extra)))
     detail.append(line(edit?'修正後の台帳残高':'換金後の台帳残高',ballsText(after)))
     if(remaining!==after)detail.append(line('未送信の使用玉を引いた残り',ballsText(remaining)))
   }
   q('#cash-save').disabled=busy||!valid
   q('#cash-save').textContent=edit?'修正を保存':valid?yen(amount)+'の換金を記録':'換金を記録'
 }
 function reset(item=null){
   edit=item
   q('#cash-next').hidden=true
   q('#cash-form').hidden=false
   const base=item?.meta.base??10000
   pick=base===5000?0:base===10000?1:2
   extra=owner?0:item?.meta.extra??(state.feePct?500:0)
   q('#cash-custom').value=pick===2?base:''
   paint()
 }
 function history(){
   const sum=items.reduce((n,r)=>n+(owner?r.amount:r.meta.extra),0)
   q('#cash-summary').replaceChildren('当日 '+items.length+'回',line(owner?'換金額面計　':'請求累計　',yen(sum)))
   if(!owner)open.textContent='途中換金'+(items.length?'　'+items.length+'回・'+yen(sum):'')
   const list=q('#cash-list')
   list.replaceChildren()
   for(const item of items){
     const div=document.createElement('div'),span=document.createElement('span'),sub=document.createElement('small')
     div.className='cash-row'
     span.textContent=item.registeredAt.slice(11,16)+'　'+yen(item.amount)
     sub.textContent=item.shop+' / '+item.card+ (owner?'　−'+ballsText(-item.balls):'　請求 '+yen(item.meta.extra)+(item.meta.paid?' 回収済':''))
     span.append(sub);div.append(span)
     if(!owner&&!item.meta.paid&&item.shop===state.shop&&item.card===state.card){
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
 async function refresh(keepInput){
   q('#cash-form').hidden=true
   q('#cash-next').hidden=true
   q('#cash-list').replaceChildren()
   q('#cash-summary').replaceChildren()
   q('#cash-retry').hidden=true
   q('#cash-balance').replaceChildren()
   const ledger=await request()
   if(ledger.cashVersion!==1)throw Error('換金にはサーバー更新が必要です')
   const active=ledger.rows.filter(r=>r.status==='有効')
   const cardRows=active.filter(r=>r.shop===state.shop&&r.card===state.card)
   balance=cardRows.reduce((n,r)=>n+Number(r.balls),0)
   q('#cash-balance').replaceChildren(line('現在の台帳残高',ballsText(balance)))
   items=owner?cardRows.filter(r=>r.date===state.date&&r.type==='換金'&&!r.memo?.startsWith('CASH1:')).reverse()
     :active.filter(r=>r.date===state.date&&r.type==='換金'&&r.memo?.startsWith('CASH1:'))
      .map(r=>({...r,meta:JSON.parse(r.memo.slice(6))})).filter(r=>r.meta.uchi===state.uchi).reverse()
   history()
   if(!resolvePending(ledger.rows))return
   if(!cardRows.length)return message('このカードは台帳未登録です。先に開始残高を登録してください')
   if(!keepInput || (edit && !items.some(r=>r.id===edit.id && r.meta.version===edit.meta.version)))reset()
   q('#cash-form').hidden=false
   message(owner?'貯玉のみ減算します。修正・取消はApp Bの貯玉から。':'現金投資には実際に使った額を入力してください')
 }
 function resolvePending(rows){
   const key=owner?ownerKey:workerKey
   const pending=JSON.parse(localStorage.getItem(key)||'null')
   if(!pending)return true
   if(rows.some(r=>owner?r.memo===pending.memo:r.id===pending.id)){
     localStorage.removeItem(key)
     return true
   }
   message([pending.date,pending.shop,pending.card,yen(owner?pending.amount:pending.base+pending.extra),'の結果が未確認です'].join(' '))
   const retry=q('#cash-retry')
   retry.hidden=false
   retry.textContent=owner?'台帳を再確認':'同じ受付番号で再送'
   retry.onclick=owner?()=>sync():()=>send(pending)
   if(owner){
     const clear=document.createElement('button')
     clear.textContent='未登録を確認した'
     clear.onclick=()=>showConfirm('App Bの台帳で未登録を確認済みですか？ 未確認の状態を解除します。',()=>{
       localStorage.removeItem(ownerKey);sync()
     })
     q('#cash-list').prepend(clear)
   }
   return false
 }
 async function sync(keepInput=false){

   if(busy)return
   busy=true
   message('台帳を確認中…')
   try{await refresh(keepInput===true)}
   catch(e){message(e.message);q('#cash-retry').hidden=false;q('#cash-retry').textContent='再読み込み';q('#cash-retry').onclick=sync}
   finally{busy=false;paint()}
 }
 async function send(data){
   if(busy)return
   busy=true
   root.querySelector('section').inert=true
   q('#cash-save').disabled=true
   q('#cash-save').textContent='記録中…'
   message('記録中…')
   const self=data.action==='addStockEntry'
   const key=self?ownerKey:data.action==='cashAdd'?workerKey:null
   let recorded=false, sent=false, rejected=false
   try{
     if(self)await verifyOwner(data)
     if(key)localStorage.setItem(key,JSON.stringify(data))
     sent=true
     const result=await request(data)
     if(self?!result.ids?.[0]:result.id!==data.id)throw Error('受付番号を確認できません')
     recorded=true
   }catch(e){
     rejected=!!e.rejected
     showAlert(rejected?e.message:sent?'結果を確認できません。再登録する前に履歴を確認してください。':'送信前の確認・端末保存に失敗しました。まだ送信していません。')
   }
   try{
     if(key && sent && (recorded||rejected)){
       try{localStorage.removeItem(key)}
       catch(e){showAlert(recorded?'記録済みです。端末の確認情報を消去できません。再登録しないでください。':'端末の確認情報を消去できません。台帳を確認してください。')}
     }
     if(stockBalancePromise)await stockBalancePromise
     await loadStockBalances(true)
     busy=false;await sync(!sent||rejected)
     if(recorded&&q('#cash-form').hidden){
       message('記録済みです。再登録せず台帳を確認してください。')
     }else if(recorded){
       q('#cash-form').hidden=true
       q('#cash-next').hidden=false
       const used=Number(document.getElementById('in-invest-ball').value)
       message('記録しました。'+(used?'未送信の使用玉を引いた残り '+ballsText(balance-used):''))

       q('.v-cash').scrollTop=0
     }
   }catch(e){
     q('#cash-form').hidden=true
     message(recorded?'記録済みです。残高を再読み込みしてください。':'台帳を再読み込みして結果を確認してください。')
   }finally{
     busy=false
     root.querySelector('section').inert=false
   }
 }
 // 通常換金はApp Bと同じ台帳操作。自動再送せず、通信切断時はメモの識別子で照合する。
 async function verifyOwner(data){
   const res=await gasFetch(GAS_URL+'?action=masters',{redirect:'follow'})
   const master=(await res.json()).shops?.find(r=>r.name===data.shop)
   if(!master||Number(master.kokan)!==state.kokan||Number(master.feePct)!==state.feePct)
     throw Object.assign(Error('交換条件を確認できません。アプリを更新してください'),{rejected:true})
   const ledger=await request()
   const current=ledger.rows.filter(r=>r.status==='有効'&&r.shop===data.shop&&r.card===data.card)
     .reduce((n,r)=>n+Number(r.balls),0)
   if(current!==balance)throw Object.assign(Error('残高が変わりました。確認し直してください'),{rejected:true})
 }
 q('#cash-save').onclick=()=>{
   const {valid,base,amount}=preview()
   if(!valid||busy)return
   if(owner){
     const {date,shop,card}=state
     send({action:'addStockEntry',type:'換金',date,shop,card,amount,memo:'本人換金 '+crypto.randomUUID()})
   }else if(edit)send({action:'cashEdit',id:edit.id,version:edit.meta.version,base,extra})
   else send({...state,action:'cashAdd',id:crypto.randomUUID(),base,extra})
 }
 q('#cash-custom').oninput=paint
 q('#cash-next').onclick=()=>sync()
 q('#cash-cancel').onclick=()=>reset()
 q('#cash-close').onclick=()=>{if(!busy){root.hidden=true;(open.offsetParent?open:settings).focus()}}
 Array.from(q('#cash-base').children).forEach((b,i)=>b.onclick=()=>{pick=i;paint()})
 Array.from(q('#cash-extra').children).forEach((b,i)=>b.onclick=()=>{extra=i*500;paint()})
 settings.onclick=open.onclick=()=>{
   if(busy)return
   fillDateIfEmpty()
   const date=document.getElementById('in-date').value,card=document.getElementById('in-stock-card').value.trim()
   if(!S.shop||!date||!card)return showAlert('店、日付、貯玉カードを確認してください')
   state={date,shop:S.shop.name,card,uchi:selectedUchiName(),kokan:Number(S.shop.kokan),feePct:Number(S.shop.feePct||0)}
   owner=state.uchi==='自分'
   if(S.noriuchi)return
   if(owner&&card!=='自分')return showAlert('自分の換金には「自分」のカードを選んでください')
   if(!(state.kokan>0)||![0,2].includes(state.feePct))return showAlert('店の交換率と手数料を確認してください')
   q('h3').textContent=owner?'自分の換金':'途中換金'
   q('.v-cash').setAttribute('aria-label',q('h3').textContent)
   const custom=q('#cash-custom')
   custom.min=custom.step=owner?'500':'1000'
   custom.max=owner?'999999500':'100000'
   custom.placeholder=owner?'500円単位':'1,000円単位'
   custom.setAttribute('aria-label',owner?'換金する額面':'遊技資金')
   root.hidden=false
   q('#cash-shop').textContent=[date,state.shop,card+'カード',state.kokan+'玉交換'].join(' ／ ')
   q('#cash-close').focus()
   sync()
 }
})()

// 台帳に未反映の遊技分はここで差し引いて見せるだけ。稼働送信時に初めて記帳する。
function cashPreview(base,extra,state,owner,balance,used,edit){
 const amount=base+extra,fee=amount*state.feePct/100
 const net=amount-fee,raw=amount*state.kokan/100,balls=Math.round(raw)
 const after=balance-(edit?.balls??0)-balls
 const remaining=after-used
 let error=''
 if(!Number.isSafeInteger(base)||base<=0||base%(owner?500:1000))error=owner?'500円単位で入力してください':'1,000円単位で入力してください'
 else if(!owner&&base>100000)error='遊技資金は10万円以内で入力してください'
 else if(!Number.isSafeInteger(balls)||balls<=0||Math.abs(raw-balls)>1e-7||!Number.isSafeInteger(fee))error='端玉が発生します。金額を変更してください'
 else if(!owner&&net<base)error='手取りが遊技資金に足りません'
 else if(!Number.isSafeInteger(remaining)||used<0)error='使用玉数を確認してください'
 else if(remaining<0)error='使用玉と換金を合わせると '+(-remaining).toLocaleString('ja-JP')+'玉不足します'
 return {amount,base,net,fee,balls,after,remaining,error,valid:!error}
}
