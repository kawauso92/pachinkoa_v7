// 通常の入力イベントに確定時だけ値を渡す。途中の数字は下書きやUndoに混ぜない。
(()=>{
 const panel=document.createElement('dialog')
 panel.id='v-keypad'
 panel.setAttribute('aria-label','数字入力')
 panel.innerHTML='<header><button value="cancel">取消</button><span></span><button value="clear">クリア</button></header><output></output><div></div>'
 document.body.append(panel)
 const grid=panel.querySelector('div'),output=panel.querySelector('output')
 let field=null,value='',replace=true
 const decimal=el=>el.inputMode==='decimal'||el.id==='seisan-slot-rate'||el.id==='seisan-kokan'
 const supported=el=>el instanceof HTMLInputElement&&!el.disabled&&!el.readOnly&&el.type==='number'
 // 当たり追加・編集の出玉は最後の入力なので、ラウンドを選んであればテンキーの1回で登録まで済ませる
 const registersHit=el=>el?.id==='modal-balls'&&[...document.querySelectorAll('#round-input-grid .counter-val')].some(v=>parseInt(v.textContent)>0)
 // 下端の入力欄にもスクロールする余地を作り、確定・取消後は元の位置に戻す。
 let scroller,originalTop,originalPadding
 // ほかの場所を押して閉じたときは、余白を一度に消すと画面が下へずれる。
 // 今の位置を保つのに要る分だけ余白を残し、上へスクロールされた分から減らす。
 let held=null
 function holdPosition(el,top,padding){
   const base=parseFloat(getComputedStyle(el).paddingBottom)||0
   const extra=Math.ceil(top-(el.scrollHeight-el.clientHeight))
   if(extra<=0)return
   el.style.paddingBottom=base+extra+'px'
   el.scrollTop=top
   held={el,padding,base,extra}
 }
 function releaseHeld(all){
   if(!held)return
   const {el,padding,base,extra}=held
   const below=el.scrollHeight-el.clientHeight-el.scrollTop
   const rest=all?0:Math.min(extra,Math.ceil(extra-below))
   if(rest>0){
     if(rest<extra){el.style.paddingBottom=base+rest+'px';held.extra=rest}
     return
   }
   el.style.paddingBottom=padding
   held=null
 }
 window.addEventListener('scroll',()=>releaseHeld(false),{capture:true,passive:true})
 function revealField(){
   if(!panel.open||!field?.isConnected)return
   const top=panel.getBoundingClientRect().top
   scroller.style.paddingBottom=(innerHeight-top+70)+'px'
   const rect=field.getBoundingClientRect()
   const offset=rect.bottom-(top-40)
   if(offset>0)scroller.scrollTop+=offset
 }
 function restorePosition(restoreScroll=true){
   if(!scroller)return
   const top=scroller.scrollTop
   scroller.style.paddingBottom=originalPadding
   if(restoreScroll)scroller.scrollTop=originalTop
   else holdPosition(scroller,top,originalPadding)
   field.classList.remove('keypad-active')
   scroller=null
 }
 panel.addEventListener('close',()=>{if(!panel.open)restorePosition()})
 window.addEventListener('resize',revealField)
 function open(el){
   const next=el.closest('.modal,.v-cash')||document.scrollingElement
   if(scroller!==next){
     restorePosition()
     scroller=next
     originalTop=scroller.scrollTop
     originalPadding=held?.el===scroller?held.padding:scroller.style.paddingBottom
     if(held?.el===scroller)held=null
     else releaseHeld(true)
   }else field.classList.remove('keypad-active')
   el.classList.add('keypad-active')
   field=el
   value=field.value
   replace=true
   panel.querySelector('span').textContent=field.labels?.[0]?.textContent.trim()||field.closest('.field,.row')?.querySelector('label,.row-label')?.textContent||field.getAttribute('aria-label')||'数値入力'
   grid.replaceChildren()
   const keys=['7','8','9','⌫','4','5','6','戻す','1','2','3','確定','0']
   if(decimal(el))keys.push('.')
   for(const k of keys){
     const b=document.createElement('button')
     b.value=b.textContent=k
     if(k==='確定'&&registersHit(el))b.textContent='登録'
     if(k==='0')b.style.gridColumn=decimal(el)?'span 2':'span 3'
     grid.append(b)
   }
   display()
   // 背面の入力欄にも直接タップできるよう、モーダルにはしない。
   if(!panel.open)panel.show()
   revealField()
 }
 function display(){
   // 入力途中は警告のみ更新し、台帳・計算・下書きには確定時だけ反映する。
   if(field?.id==='in-invest-ball')updateInvestBallWarn(value)
   output.textContent=value||'—'
   output.classList.toggle('initial',replace)
 }
 function commit(){
   const el=field
   if(replace||!el?.isConnected)return
   const n=value===''?'':String(Number(value))
   if(!Number.isFinite(Number(n))||el.value===n)return
   el.value=n
   el.dispatchEvent(new Event('input',{bubbles:true}))
   el.dispatchEvent(new Event('change',{bubbles:true}))
 }
 function finish(save,restore=true){
   panel.close()
   restorePosition(restore)
   if(save)commit()
   if(field?.id==='in-invest-ball')updateInvestBallWarn()
 }
 function press(k){
   if(k==='cancel'){finish(false);return}
   if(k==='確定'){
     const el=field
     finish(true)
     if(registersHit(el)&&parseInt(el.value)>0)confirmHit()
     return
   }
   if(k==='戻す'){value=field.value;replace=true;display();return}
   if(k==='clear')value=''
   else if(k==='⌫')value=value.slice(0,-1)
   else{
     if(replace)value=''
     if(k==='.'&&decimal(field)&&!value.includes('.'))value=(value||'0')+'.'
     if(/^\d$/.test(k)&&value.length<10)value=(value+k).replace(/^0(?=\d)/,'')
   }
   replace=false
   display()
 }
 // 同じ数字キーの中で指が少し動くと、ブラウザがクリックを省くことがある。
 // 指を離した時点で一度だけ入力し、キー外へのスライドは取り消す。
 let start
 grid.addEventListener('touchstart',e=>{
   start=null
   if(!e.cancelable||e.touches.length!==1||!/^\d$/.test(e.target.value))return
   e.preventDefault() // 後続のクリックによる二重入力を防ぐ
   start=e.touches[0]
 },{passive:false})
 grid.addEventListener('touchcancel',()=>{start=null})
 grid.addEventListener('touchend',e=>{
   const t=e.changedTouches[0],b=e.target
   if(!start||start.identifier!==t.identifier)return
   const distance=Math.hypot(t.clientX-start.clientX,t.clientY-start.clientY)
   start=null
   if(distance<=24&&document.elementFromPoint(t.clientX,t.clientY)===b)press(b.value)
 },{passive:false})
 panel.onclick=e=>{if(e.target.tagName==='BUTTON')press(e.target.value)}
 panel.onkeydown=e=>{
   const k=({Backspace:'⌫',Delete:'clear',Enter:'確定'})[e.key]||e.key
   if(/^[0-9.]$/.test(k)||['⌫','clear','確定'].includes(k)){
     e.preventDefault();press(k)
   }
 }
 const toggle=document.createElement('label')
 toggle.className='v-native'
 toggle.innerHTML='<input type="checkbox">端末の数字キーボードを使う'
 document.getElementById('v-display').append(toggle)
 const box=toggle.firstChild
 try{box.checked=localStorage.getItem('v8-native')==='1'}catch{}
 box.onchange=()=>{try{localStorage.setItem('v8-native',box.checked?'1':'0')}catch{}}
 document.addEventListener('pointerdown',e=>{
   if(box.checked||!supported(e.target)||e.button!==0)return
   e.preventDefault()
 },true)
 document.addEventListener('keydown',e=>{
   if(panel.open&&e.key==='Escape'){e.preventDefault();finish(false)}
 },true)
 document.addEventListener('click',e=>{
   if(panel.contains(e.target))return
   const target=e.target.closest('label')?.control||e.target
   if(box.checked||!supported(target)){
     // 既存のクリック処理より先に確定し、次の操作が元の値を参照しないようにする。
     if(panel.open)finish(true,false)
     return
   }
   e.preventDefault()
   target.blur()
   if(panel.open){
     if(field===target)return
     commit()
     if(!target.isConnected){finish(false);return}
   }
   open(target)
 },true)
})()
