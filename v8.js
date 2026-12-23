(()=>{
 const q=s=>document.querySelector(s)
 const all=s=>[...document.querySelectorAll(s)]
 const key='appa-v8-display'
 let prefs={}
 try{prefs=JSON.parse(localStorage.getItem(key))||{}}catch{}
 if(!prefs||typeof prefs!=='object'||Array.isArray(prefs))prefs={}
 document.body.dataset.deck='1'
 function store(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}}
 function choices(id,index,apply){
   const buttons=all('#'+id+' button')
   function select(i){
     buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)))
     apply(i)
   }
   buttons.forEach((b,i)=>b.onclick=()=>{select(i);store()})
   select(Number.isInteger(index)&&buttons[index]?index:0)
   return select
 }
 // 以前のスキン番号とFF7の背景番号をそのまま引き継ぐ。
 choices('v-photos',prefs.photo,i=>{
   prefs.photo=i
   const photo=['church','meadow','stream'][i]
   document.body.dataset.ffWall=photo
   document.body.style.setProperty('--wall','url(assets/'+photo+'.webp)')
 })
 choices('eva-walls',prefs.evaWall,i=>{
   prefs.evaWall=i
   document.body.dataset.evaWall=['city','unit'][i]
 })
 choices('oki-walls',prefs.okiWall,i=>{
   prefs.okiWall=i
   document.body.dataset.wall=['sunset','night','resort'][i]
 })
 choices('oki-glass',prefs.glass??1,i=>{
   prefs.glass=i
   document.body.dataset.glass=i
 })
 choices('v-skins',prefs.skin,i=>{
   prefs.skin=i
   const skin=['mako','rail','eva','oki','yoi','neon'][i]
   document.body.dataset.skin=skin
   q('#v-photos').hidden=skin!=='mako'
   q('#eva-walls').hidden=skin!=='eva'
   q('#oki-walls').hidden=skin!=='oki'
   window.selectMeter(skin)
 })
 const range=q('#v-opacity input')
 range.value=prefs.density??55
 function shade(){
   prefs.density=range.value
   q('#v-opacity output').textContent=range.value+'%'
   document.body.style.setProperty('--density',range.value/100)
 }
 range.oninput=shade
 range.onchange=store
 shade()
 const showSettings=choices('v-setting',0,i=>{
   for(const el of q('#tab-setting').children){
     if(el.id==='v-setting')continue
     const page=el.id==='section-seisan'?1:el.matches('#v-display,#reset-btn,[aria-label="期待時給の段階"]')?2:0
     el.hidden=i!==page
   }
 })
 for(const guard of all('.guard'))guard.addEventListener('click',()=>showSettings(0))
 all('.nav-item').forEach(btn=>{
   const stone=document.createElement('i')
   stone.className='stone'
   stone.setAttribute('aria-hidden','true')
   btn.prepend(stone)
   btn.addEventListener('click',()=>window.scrollTo(0,0))
 })
 q('#v-find').oninput=e=>{
   const sel=q('#in-kishu'),term=e.target.value.trim().normalize('NFKC').toLowerCase()
   renderKishuOptions(sel,getKishuOptions().filter(o=>o.trial||o.value===sel.value||o.label.normalize('NFKC').toLowerCase().includes(term)),sel.value)
 }
 q('#in-maker-filter').addEventListener('change',()=>{q('#v-find').value=''})
 all('[data-inc]').forEach(b=>b.onclick=()=>{
   const input=q('#in-invest-ball')
   beginUndo()
   input.value=Math.max(0,Number(input.value)+Number(b.dataset.inc))
   onInvestBallInput()
   commitUndo()
 })
 const result=document.createElement('div')
 result.id='v-result'
 q('#dialog-msg').before(result)
 window.resultDialog=(msg,alert)=>{
   const active=!alert&&msg.includes('【送信確認】')
   q('#dialogModal').classList.toggle('result',active)
   result.hidden=!active
   if(!active)return
   result.replaceChildren()
   q('#dialog-title').textContent='稼働終了'
   for(const line of msg.split('\n')){
     if(!/^(収支|仕事量|差玉)：/.test(line))continue
     const [name,value]=line.split('：')
     const cell=document.createElement('span'),b=document.createElement('b')
     cell.textContent=name
     b.textContent=value
     b.className=value.startsWith('-')?'neg':'pos'
     cell.append(b)
     result.append(cell)
   }
 }
})()
