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
 function open(el){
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
     if(k==='0')b.style.gridColumn=decimal(el)?'span 2':'span 3'
     grid.append(b)
   }
   display()
   panel.showModal()
 }
 function display(){
   output.textContent=value||'—'
   output.classList.toggle('initial',replace)
 }
 function press(k){
   if(k==='cancel'){panel.close();return}
   if(k==='確定'){
     const n=value===''?'':String(Number(value))
     const el=field
     panel.close()
     if(el.isConnected&&el.value!==n){
       el.value=n
       el.dispatchEvent(new Event('input',{bubbles:true}))
       el.dispatchEvent(new Event('change',{bubbles:true}))
     }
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
 document.addEventListener('click',e=>{
   if(box.checked||!supported(e.target)||panel.open)return
   e.preventDefault()
   e.target.blur()
   open(e.target)
 },true)
})()
