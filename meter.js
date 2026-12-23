// 表示中の計器だけを更新する。見た目を切り替えても入力値は再計算しない。
(()=>{
 const q=(s,r=document)=>r.querySelector(s),all=(s,r=document)=>[...r.querySelectorAll(s)]
 const calm=matchMedia('(prefers-reduced-motion:reduce)')
 const meters=new Map()
 let latest=[null,null,null,null]
 window.updateV8Meter=(...values)=>{
  latest=values
  meters.get(document.body.dataset.skin)?.(...values)
 }
 window.selectMeter=skin=>{
  const make={mako:makeFF,rail:makeRail,eva:makeEva,oki:makeOki,yoi:makeYoi,neon:makeNeon}[skin]
  if(!meters.has(skin))meters.set(skin,make())
  meters.get(skin)(...latest)
 }

 function makeOki(){
  const COLORS=['#cbbdc8','#4fb4ff','#45e08a','#ff3d55','#ffc533','#ff9df2']
  const RAINBOW=['#ff5570','#ffb638','#4fe08c','#4fb9ff','#c98bff']
  const times=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')

  // ---- 計器：花びら5枚＝段階、窓＝数字、縦長ランプ＝合格以上。どちらも持ち玉100%の期待時給で判定する
  const PETAL='M0-1C-8-6-25-10-32-25C-36-33-30-37-31-43C-31-51-22-50-19-55C-14-62-8-56-3-59C3-63 8-57 13-57C21-58 21-50 27-47C34-43 31-35 32-29C33-17 14-8 0-1Z'
  const DOTS=[[-47,-52],[-53,-46],[-41,-53],[-52,-39],[-36,-47],[-45,-36],[-46,-45],[-32,-38],[-38,-31]]
  const flower=n=>`<svg class="flower${n?' mirror':''}" viewBox="-68 -66 136 126" aria-hidden="true"><defs>
  <radialGradient id="okiHot${n}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="60"><stop stop-color="#fff"/><stop offset=".26" stop-color="#fff" stop-opacity=".85"/><stop offset=".62" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#30000c" stop-opacity=".3"/></radialGradient>
  <radialGradient id="okiEye${n}"><stop stop-color="#6d0018"/><stop offset=".45" stop-color="#8f0a2a" stop-opacity=".75"/><stop offset="1" stop-color="#8f0a2a" stop-opacity="0"/></radialGradient>
  <radialGradient id="okiHalo${n}"><stop offset=".3" style="stop-color:var(--rank)" stop-opacity=".6"/><stop offset="1" style="stop-color:var(--rank)" stop-opacity="0"/></radialGradient>
  <linearGradient id="okiGlass${n}" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
  <circle class="halo" r="84" fill="url(#okiHalo${n})"/>
  <g class="leaf"><path d="M-22 26C-40 22-56 30-66 46C-50 54-28 52-14 38Z"/><path d="M26 22C42 14 56 18 66 30C56 42 38 46 22 38Z"/><path class="rib" d="M-18 33Q-40 34-62 45M23 30Q44 26 62 30"/></g>
  ${times(5,i=>`<g class="petal" transform="rotate(${i*72})"><path class="base" d="${PETAL}"/><path class="hot" fill="url(#okiHot${n})" d="${PETAL}"/><path class="vein" d="M-3-14Q-15-27-21-42M-1-15Q-7-33-8-51M2-15Q7-33 9-51M4-14Q17-27 24-40"/><path class="gloss" fill="url(#okiGlass${n})" d="M-24-30C-27-38-23-46-14-51C-7-55 6-55 14-51C5-49-8-46-13-39C-17-34-18-28-24-30Z"/></g>`)}
  <circle class="eye" r="18" fill="url(#okiEye${n})"/><g class="stamen"><path class="rim" d="M0 0Q-15-20-41-44"/><path d="M0 0Q-15-20-41-44"/>${DOTS.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="3.1"/>`).join('')}</g></svg>`
  const cell=(n,cls,label,unit,sub,subCls,tail)=>`<div class="cell">${flower(n)}<div class="cap">${label}<small>${unit}</small></div><div class="reel ${cls}" role="text"></div><div class="sub">${sub} <b class="${subCls}"></b>${tail}</div></div>`
  const panel=document.createElement('section')
  panel.className='oki'
  panel.innerHTML=cell(0,'hourly','期待時給','円/時','今','now',' 円/時')+cell(1,'spinrate','回転率','回/千円','ボーダー比','diff','')
   +'<aside><strong></strong><div class="pic" role="img"><i></i><img alt="" src="assets/skins/oki-assets/lamp.png?v=06629e7a01"><u></u></div><div class="next"><span></span><b></b></div></aside>'
  q('#v-meter').append(panel)
  // 幅の狭い端末では、長い収支・仕事量だけ縮める。
  const stack=q('.oki-stack'),values=all('.stat-v',stack)
  function fit(){
   for(const el of values){
    el.style.removeProperty('font-size')
    if(document.body.dataset.skin!=='oki'||!el.clientWidth||el.scrollWidth<=el.clientWidth)continue
    const size=parseFloat(getComputedStyle(el).fontSize)*el.clientWidth/el.scrollWidth
    el.style.setProperty('font-size',Math.floor(size)+'px','important')
   }
  }
  const watcher=new MutationObserver(fit)
  values.forEach(el=>watcher.observe(el,{childList:true,subtree:true,characterData:true}))
  new ResizeObserver(fit).observe(stack)
  document.fonts.ready.then(fit)

  // 変わった桁だけを、回胴のように上から回して止める
  function spin(reel,text){
   const old=reel.dataset.value
   if(old===text)return
   reel.dataset.value=text
   reel.setAttribute('aria-label',text)
   reel.classList.toggle('wide',text.length>5)
   const before=(old||'').padStart(text.length).slice(-text.length)
   const move=old&&old!=='—'&&text!=='—'&&!calm.matches&&document.body.dataset.skin==='oki'
   reel.replaceChildren(...[...text].map((c,i)=>{
    const d=document.createElement('span'),strip=document.createElement('i')
    d.className=/\d/.test(c)?'digit':'mark'
    strip.textContent=c
    d.append(strip)
    if(move&&/\d/.test(c)&&before[i]!==c){
     const run=[c,(+c+1)%10,(+c+2)%10,(+c+3)%10,/\d/.test(before[i])?before[i]:'']
     strip.replaceChildren(...run.map(v=>{const e=document.createElement('u');e.textContent=v;return e}))
     strip.animate([{transform:`translateY(-${(run.length-1)*100/run.length}%)`},{transform:'translateY(1.6%)',offset:.86},{transform:'none'}],{duration:360+i*110,easing:'cubic-bezier(.2,.6,.3,1)'})
      .finished.then(()=>{strip.textContent=c},()=>{})
    }
    return d
   }))
  }

  let last=null
  function update(full,now,rate,border){
   const t=getThresholds(),tier=kitaiTier(full,t),limits=[t.warn,t.ok,t.good,t.great,t.rainbow]
   const lamp=tier>=2
   panel.style.setProperty('--rank',COLORS[tier]||'#a893a6')
   panel.style.setProperty('--halo',Math.max(0,tier)*.2)
   panel.dataset.tier=tier
   spin(q('.hourly',panel),tier<0?'—':fmtN(Math.round(full)))
   spin(q('.spinrate',panel),rate>0?rate.toFixed(1):'—')
   const diff=rate>0&&border>0?Math.round((rate-border)*10)/10:null,el=q('.diff',panel)
   el.textContent=diff===null?'—':(diff>0?'+':'')+diff.toFixed(1)
   el.classList.toggle('plus',diff>0);el.classList.toggle('minus',diff!==null&&diff<0)
   q('.now',panel).textContent=now==null?'—':fmtN(Math.round(now))
   q('strong',panel).textContent=tier<0?'—':KITAI_TIER_NAMES[tier]
   const next=tier<0||tier===5?['','']:[KITAI_TIER_NAMES[tier+1]+'まで',fmtN(Math.ceil(limits[tier]-full))+'円']
   q('.next span',panel).textContent=next[0];q('.next b',panel).textContent=next[1]
   const rising=last!==null&&tier>last.tier&&last.tier>=0&&!calm.matches
   all('.flower',panel).forEach(f=>all('.petal',f).forEach((p,i)=>{
    const on=i<tier,fresh=on&&!p.classList.contains('on')
    p.classList.toggle('on',on)
    p.style.setProperty('--pc',tier===5?RAINBOW[i]:COLORS[tier]||'')
    // 増えた花びらだけ、1枚ずつ順に点く
    if(rising&&fresh)p.animate([{filter:'brightness(.25)'},{filter:'brightness(1.7)',offset:.55},{filter:'none'}],{duration:420,delay:(i-last.tier)*130,fill:'backwards'})
   }))
   if(!lamp)panel.classList.remove('strike')
   else if(last&&!last.lamp)panel.classList.add('strike')
   panel.classList.toggle('kana',lamp)
   q('.pic',panel).setAttribute('aria-label',lamp?'ランプ点灯：合格以上':'ランプ消灯')
   last={tier,lamp}
  }
  return update
 }

 function makeEva(){
  const COLORS=['#d8cfc6','#5cb8ff','#58f59a','#ff5140','#ffc21f','#ffb7fb']
  const SEG=[63,6,91,79,102,109,125,7,127,111]
  // 7セグの数字。消えている線もうっすら残す
  function digits(el,text){
   if(el.dataset.value===text)return
   el.dataset.value=text
   el.setAttribute('aria-label',text)
   let x=0,s=''
   for(const c of text){
    if(c===','){s+=`<path d="M${x+3} 41l-2.5 6" stroke="currentColor" stroke-width="3"/>`;x+=7;continue}
    if(c==='.'){s+=`<circle cx="${x+3}" cy="42" r="2.6" fill="currentColor"/>`;x+=9;continue}
    const m=SEG[+c]??64
    s+=`<g transform="translate(${x} 0)">`+[0,1,2,3,4,5,6].map(j=>`<path transform="translate(${[14,25,25,14,3,3,14][j]} ${[3,13,33,43,33,13,23][j]}) rotate(${[0,90,90,0,90,90,0][j]})" d="M-9.500 0l2.700-2.700h13.600L9.500 0 6.800 2.700h-13.600Z" fill="currentColor" opacity="${m&(1<<j)?1:.08}"/>`).join('')+'</g>'
    x+=31
   }
   el.innerHTML=`<svg viewBox="0 0 ${x+6} 48" aria-hidden="true"><g transform="translate(5 1) skewX(-5)">${s}</g></svg>`
  }
  const cell=(cls,label,unit,sub,subCls,tail)=>`<div class="cell"><div class="cap">${label}<small>${unit}</small></div><div class="seven ${cls}" role="text"></div><div class="sub">${sub} <b class="${subCls}"></b>${tail}</div></div>`
  const panel=document.createElement('section')
  panel.className='unit2'
  // 枠：八角の二重線・角の板・目盛り・警告の斜線。左半分を描き、右は裏返して使う
  const ticks=(x,len,y0,n,step)=>Array.from({length:n},(_,i)=>`M${x} ${y0+i*step}h${i%3?len*.55:len}`).join('')
  const half='<path class="face" d="M15 1H171L183 13V42L179 46V66L183 70V99L171 111H15L1 97V15Z"/>'
   +'<path class="thin" d="M34 6H168L178 16V38M178 74V96L168 106H112M6 74V95L17 106H26M6 38V17"/>'
   +'<path class="plate" d="M1 15L15 1H42L35 8H18L8 18V32L1 39Z"/><path class="plate" d="M183 97L171 111H140L147 104H168L176 95V80L183 73Z"/>'
   +`<path class="tick" d="${ticks(5,8,43,10,3)}"/><path class="tick" d="${ticks(178,-7,47,7,3)}"/>`
   +'<path class="hatch" d="M11 96l4-5M14 100l8-9M19 103l8-9"/>'
  const frame='<svg class="frame2" viewBox="0 0 374 112" preserveAspectRatio="none" aria-hidden="true">'+half+'<g transform="matrix(-1 0 0 1 374 0)">'+half+'</g>'
   +'<path class="joint" d="M185 5h4V36l-2 3-2-3ZM185 107h4V76l-2-3-2 3Z"/><path class="core" d="M187 43l3.500 6h-7ZM184 53h6v6h-6ZM187 69l3.500-6h-7Z"/></svg>'
  panel.innerHTML='<div class="duo">'+frame+cell('hourly','期待時給','円/時','今','now',' 円/時')+cell('spinrate','回転率','回/千円','ボーダー比','diff','')+'</div>'
   +'<footer><strong></strong><div class="cells" aria-hidden="true">'+'<i></i>'.repeat(24)+'</div><div class="next"><span></span><b></b></div></footer>'
  q('#v-meter').append(panel)

  let last=null
  function update(full,now,rate,border){
   const t=getThresholds(),tier=kitaiTier(full,t),limits=[t.warn,t.ok,t.good,t.great,t.rainbow]
   panel.style.setProperty('--rank',COLORS[tier]||'#a08f88')
   panel.dataset.tier=tier
   digits(q('.hourly',panel),tier<0?'-':fmtN(Math.round(full)))
   digits(q('.spinrate',panel),rate>0?rate.toFixed(1):'-')
   const diff=rate>0&&border>0?Math.round((rate-border)*10)/10:null,el=q('.diff',panel)
   el.textContent=diff===null?'—':(diff>0?'+':'')+diff.toFixed(1)
   el.classList.toggle('plus',diff>0);el.classList.toggle('minus',diff!==null&&diff<0)
   q('.now',panel).textContent=now==null?'—':fmtN(Math.round(now))
   const name=q('strong',panel)
   name.textContent=tier<0?'待機':KITAI_TIER_NAMES[tier]
   const next=tier<0||tier===5?['','']:[KITAI_TIER_NAMES[tier+1]+'まで',fmtN(Math.ceil(limits[tier]-full))+'円']
   q('.next span',panel).textContent=next[0];q('.next b',panel).textContent=next[1]
   const ratio=tier<0?0:Math.max(0,Math.min(full/Math.max(1,t.rainbow),1))
   all('.cells i',panel).forEach((c,i)=>c.classList.toggle('on',i<Math.round(ratio*24)))
   const rising=last!==null&&last>=0&&tier>last&&!calm.matches
   // 段階が上がった瞬間だけ、段階名が明滅する
   if(rising)name.animate([{opacity:.1},{opacity:1},{opacity:.2},{opacity:1}],{duration:320,easing:'steps(4)'})
   last=tier
  }
  return update
 }

 function makeFF(){
  const COLORS=['#c9d6e6','#6cc4ff','#5ff0a8','#ff7a6e','#ffd65c','#ffb7fb']
  const cell=(cls,label,unit,sub,subCls,tail)=>`<div class="cell"><svg class="frame3" aria-hidden="true"></svg><div class="cap">${label}<small>${unit}</small></div><div class="num2 ${cls}"></div><div class="sub">${sub} <b class="${subCls}"></b>${tail}</div></div>`
  // 計器の線。幅wに合わせて描くので、角の形が伸び縮みしない
  const LEFT=28,RIGHT=22,H=112
  const lines=w=>`<path class="soft" d="M30 29H${w-15}L${w-10} 35V74L${w-15} 79H30L13 54ZM28 84H${w-10}L${w-26} 104H16Z"/>`
   +`<path class="line" d="M28 25H${w-14}L${w-6} 34V75L${w-14} 83H28L9 54ZM28 83L13 105H${w-25}L${w-18} 98"/>`
   +`<path class="bold" d="M28 25H${Math.round(w*.42)}M28 83H${Math.round(w*.52)}M13 105H40"/>`
   +'<path class="gem" d="M9 49L14 54L9 59L4 54Z"/><path class="gem full" d="M13 101.500L16.500 105L13 108.500L9.500 105Z"/>'
   +`<path class="gem full" d="M${w-14} 80.500l2.500 2.500l-2.500 2.500l-2.500-2.500Z"/>`
  const panel=document.createElement('section')
  panel.className='limit'
  panel.innerHTML='<div class="flow" aria-hidden="true"><i></i></div><div class="duo">'+cell('hourly','期待時給','円/時','今','now',' 円/時')+cell('spinrate','回転率','回/千円','ボーダー比','diff','')+'</div>'
   +'<footer><strong></strong><div class="bars" aria-hidden="true">'+'<i><u></u></i>'.repeat(5)+'</div><div class="next"><span></span><b></b></div></footer>'
  q('#v-meter').append(panel)

  let last=null
  // 2つの数字の幅を測り、枠の幅を配分する。端末の書体が変わっても右の余白が左右でそろう
  function fit(){
   const duo=q('.duo',panel),total=duo.clientWidth
   if(!total)return
   const cells=all('.cell',duo),nums=all('.num2',duo),range=document.createRange()
   const wide=nums.map(n=>{n.style.fontSize='50px';n.style.letterSpacing='-.02em';range.selectNodeContents(n);return Math.max(range.getBoundingClientRect().width,70)/50})
   const labels=cells.map(c=>Math.max(...all('.cap,.sub',c).map(e=>{range.selectNodeContents(e);return range.getBoundingClientRect().width})))
   const size=Math.min(66,(total-2*(LEFT+RIGHT))/(wide[0]+wide[1]))
   const need=wide.map((w,i)=>Math.max(w*size+LEFT+RIGHT,labels[i]+LEFT+6)),rest=(total-need[0]-need[1])/2
   const first=Math.round(need[0]+rest)
   duo.style.gridTemplateColumns=first+'px '+(total-first)+'px'
   // 幅の狭い書体で余ったぶんは、詰めていた字間をゆるめて使う
   nums.forEach(n=>{n.style.fontSize=size.toFixed(1)+'px';n.style.letterSpacing=Math.min(.03,-.02+Math.max(0,rest)/(n.textContent.length*size)).toFixed(3)+'em'})
   cells.forEach((c,i)=>{const w=i?total-first:first,f=q('.frame3',c);f.setAttribute('viewBox',`0 0 ${w} ${H}`);f.innerHTML=lines(w)})
  }
  new ResizeObserver(fit).observe(q('.duo',panel))
  document.fonts?.ready.then(fit)
  document.fonts?.load('300 50px FFTitillium','0').then(fit,()=>{})
  function update(full,now,rate,border){
   const t=getThresholds(),tier=kitaiTier(full,t),limits=[t.warn,t.ok,t.good,t.great,t.rainbow]
   panel.style.setProperty('--rank',COLORS[tier]||'#8fa3bd')
   panel.dataset.tier=tier
   q('.hourly',panel).textContent=(tier<0?'—':fmtN(Math.round(full)))
   q('.spinrate',panel).textContent=(rate>0?rate.toFixed(1):'—')
   const diff=rate>0&&border>0?Math.round((rate-border)*10)/10:null,el=q('.diff',panel)
   el.textContent=diff===null?'—':(diff>0?'+':'')+diff.toFixed(1)
   el.classList.toggle('plus',diff>0);el.classList.toggle('minus',diff!==null&&diff<0)
   q('.now',panel).textContent=now==null?'—':fmtN(Math.round(now))
   q('strong',panel).textContent=tier<0?'待機':KITAI_TIER_NAMES[tier]
   const next=tier<0||tier===5?['','']:[KITAI_TIER_NAMES[tier+1]+'まで',fmtN(Math.ceil(limits[tier]-full))+'円']
   q('.next span',panel).textContent=next[0];q('.next b',panel).textContent=next[1]
   fit()
   // 1本が1段階。いっぱいになると次の段階に上がる
   const rising=last!==null&&last>=0&&tier>last&&!calm.matches
   all('.bars i',panel).forEach((bar,i)=>{
    const from=i?limits[i-1]:0,part=tier<0?0:i<tier?1:i===tier?Math.max(0,Math.min((full-from)/Math.max(1,limits[i]-from),1)):0
    bar.firstChild.style.width=(part*100).toFixed(1)+'%'
    bar.classList.toggle('max',part===1)
    if(rising&&i>=last&&i<tier)bar.animate([{filter:'brightness(2.6)'},{filter:'none'}],{duration:420,delay:(i-last)*90,fill:'backwards',easing:'ease-out'})
   })
   last=tier
  }
  return update
 }

 function makeRail(){
  const COLORS=['#cdd6ee','#7fc4ff','#74f0b6','#ff8d8d','#ffd98a','#ffc6f4']
  const STAR='M0-10Q1.200-1.200 10 0 1.200 1.200 0 10-1.200 1.200-10 0-1.200-1.200 0-10Z'
  const cell=(cls,label,unit,sub,subCls,tail)=>`<div class="cell"><div class="cap">${label}<small>${unit}</small></div><div class="num3 ${cls}"></div><div class="sub">${sub} <b class="${subCls}"></b>${tail}</div></div>`
  const panel=document.createElement('section')
  panel.className='ticket'
  panel.innerHTML='<div class="sky" aria-hidden="true"></div><svg class="edge" aria-hidden="true"></svg><div class="duo">'+cell('hourly','期待時給','円/時','今','now',' 円/時')+cell('spinrate','回転率','回/千円','ボーダー比','diff','')+'</div>'
   +'<footer><strong></strong><div class="route" aria-hidden="true"></div><div class="next"><span></span><b></b></div></footer>'
  q('#v-meter').append(panel)

  // 乗車券の輪郭。四隅と切り取り線の両端を内側へ丸くくぼませる
  const shape=(p,w,h,r,cut,n)=>`M${p+r} ${p}H${w-p-r}A${r} ${r} 0 0 0 ${w-p} ${p+r}V${cut-n}A${n} ${n} 0 0 0 ${w-p} ${cut+n}V${h-p-r}A${r} ${r} 0 0 0 ${w-p-r} ${h-p}H${p+r}A${r} ${r} 0 0 0 ${p} ${h-p-r}V${cut+n}A${n} ${n} 0 0 0 ${p} ${cut-n}V${p+r}A${r} ${r} 0 0 0 ${p+r} ${p}Z`
  // 今の段階（-1〜5）と、次の段階までの進み具合を足した値
  let tierNow=-1,part=0
  const n=v=>+v.toFixed(1)
  // 流星：弧の上を、尾を引いた光が進む。弧の上の5つの印が段階
  function meteor(w){
   const A=[5,38],B=[w*.5,34],C=[w-13,11],T=Math.min(part,5)/5
   const at=t=>[0,1].map(k=>(1-t)**2*A[k]+2*t*(1-t)*B[k]+t*t*C[k])
   const side=(t,d)=>{const a=at(Math.max(0,t-.01)),b=at(Math.min(1,t+.01)),l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,p=at(t);return [n(p[0]-(b[1]-a[1])/l*d),n(p[1]+(b[0]-a[0])/l*d)]}
   let out=`<path class="arc" d="M${A}Q${B} ${C}"/>`
   if(T>0){
    const steps=[...Array(17)].map((_,i)=>i/16),tail=(k,off,from)=>'M'+[...steps.map(u=>side(from+(T-from)*u,off-k*u**1.5)),...steps.slice().reverse().map(u=>side(from+(T-from)*u,off+k*u**1.5))].join('L')+'Z',h=at(T)
    out+=`<defs><linearGradient id="tail" gradientUnits="userSpaceOnUse" x1="${A[0]}" y1="0" x2="${n(h[0])}" y2="0"><stop stop-color="var(--rank)" stop-opacity="0"/><stop offset=".6" stop-color="var(--rank)" stop-opacity=".75"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>`
     +`<path class="glow" fill="url(#tail)" d="${tail(8,0,0)}"/><path fill="url(#tail)" d="${tail(4.6,0,0)}"/><path fill="url(#tail)" opacity=".6" d="${tail(.7,-9,T*.35)}"/><path fill="url(#tail)" opacity=".45" d="${tail(.6,8,T*.5)}"/>`
   }
   for(let i=1;i<=5;i++){const p=at(i/5);out+=`<path class="mark${i<=tierNow?' on':''}" transform="translate(${n(p[0])} ${n(p[1])}) scale(${i<=tierNow?.62:.5})" d="${STAR}"/>`}
   if(T>0){const h=at(T);out+=`<g class="head now" transform="translate(${n(h[0])} ${n(h[1])})"><circle r="9"/><path transform="scale(1.35)" d="${STAR}"/></g>`}
   return out
  }
  function drawRoute(){
   const box=q('.route',panel),w=box.clientWidth
   if(w)box.innerHTML=`<svg viewBox="0 0 ${w} 44" width="${w}" height="44">${meteor(w)}</svg>`
  }
  function draw(){
   const w=panel.clientWidth,h=panel.clientHeight
   if(!w)return
   const cut=q('.duo',panel).offsetHeight,mid=w/2,edge=q('.edge',panel),star=(x,y,s)=>`<path class="star" transform="translate(${x} ${y}) scale(${s})" d="${STAR}"/>`
   q('.sky',panel).style.clipPath=`path("${shape(.5,w,h,11,cut,7)}")`
   edge.setAttribute('viewBox',`0 0 ${w} ${h}`)
   edge.innerHTML=`<path class="orbit" d="M14 ${cut-16}Q${mid} ${cut-74} ${w-14} 20"/><path class="orbit" d="M14 ${cut-6}Q${mid} ${cut-40} ${w-14} 44"/>`
    +`<path class="outer" d="${shape(.8,w,h,11,cut,7)}"/><path class="inner" d="${shape(4.5,w,h,11,cut,7.500)}"/>`
    +`<path class="perf" d="M16 ${cut}H${w-16}"/><path class="mid" d="M${mid} 14V${cut/2-13}M${mid} ${cut/2+13}V${cut-12}"/>`+star(mid,cut/2,.95)
    +star(mid,1,.62)
   drawRoute()
   // 数字は枠に入る最大の大きさにする
   const nums=all('.num3',panel),range=document.createRange()
   const wide=nums.map(n=>{n.style.fontSize='50px';range.selectNodeContents(n);return range.getBoundingClientRect().width/50})
   const size=Math.min(54,(mid-34)/Math.max(...wide,1))
   nums.forEach(n=>{n.style.fontSize=size.toFixed(1)+'px'})
  }
  new ResizeObserver(draw).observe(panel)

  let last=null
  function update(full,now,rate,border){
   const t=getThresholds(),tier=kitaiTier(full,t),limits=[t.warn,t.ok,t.good,t.great,t.rainbow]
   panel.style.setProperty('--rank',COLORS[tier]||'#93a0c4')
   panel.dataset.tier=tier
   q('.hourly',panel).textContent=tier<0?'—':fmtN(Math.round(full))
   q('.spinrate',panel).textContent=rate>0?rate.toFixed(1):'—'
   const diff=rate>0&&border>0?Math.round((rate-border)*10)/10:null,el=q('.diff',panel)
   el.textContent=diff===null?'—':(diff>0?'+':'')+diff.toFixed(1)
   el.classList.toggle('plus',diff>0);el.classList.toggle('minus',diff!==null&&diff<0)
   q('.now',panel).textContent=now==null?'—':fmtN(Math.round(now))
   q('strong',panel).textContent=tier<0?'待機':KITAI_TIER_NAMES[tier]
   const next=tier<0||tier===5?['','']:[KITAI_TIER_NAMES[tier+1]+'まで',fmtN(Math.ceil(limits[tier]-full))+'円']
   q('.next span',panel).textContent=next[0];q('.next b',panel).textContent=next[1]
   // 段階の数に、次の段階までの進み具合を足した値
   const from=tier>0?limits[tier-1]:0
   part=tier<0?0:tier===5?5:tier+Math.max(0,Math.min((full-from)/Math.max(1,limits[tier]-from),1))
   tierNow=tier
   draw()
   // 段階が上がったときだけ、着いた所を一度光らせる
   const mark=q('.route .now',panel)
   if(mark&&last!==null&&last>=0&&tier>last&&!calm.matches)mark.animate([{opacity:.2,filter:'brightness(3)'},{opacity:1,filter:'none'}],{duration:700,easing:'ease-out'})
   last=tier
  }
  return update
 }
 function makeYoi(){
  // 印の色：墨・藍・松葉・朱・金・螺鈿
  const SEAL=['#4b443f','#23507e','#2f6b48','#b3261a','#d6a04c','#e0c3ff'],GLOW=['#cbbfae80','#62aef099','#6fdc9a99','#ff6a5299','#ffc95fb3','#ffd0ec']
  const RAINBOW=['#ff8088','#ffc65c','#7fe8a4','#7cc4ff','#cf9bff']
  const cell=(cls,label,unit,sub,subCls,tail)=>`<div class="cell"><div class="cap">${label}<small>${unit}</small></div><div class="num3 ${cls}"></div><div class="sub">${sub} <b class="${subCls}"></b>${tail}</div></div>`
  const panel=document.createElement('section')
  panel.className='jubako'
  panel.innerHTML='<div class="lid" aria-hidden="true"></div><svg class="rim" aria-hidden="true"></svg><div class="duo">'+cell('hourly','期待時給','円/時','今','now',' 円/時')+cell('spinrate','回転率','回/千円','ボーダー比','diff','')+'</div>'
   +'<footer><strong></strong><div class="eda" aria-hidden="true">'+[[0,0],[1,20],[2,-14],[3,8],[0,150]].map(([k,r])=>`<div class="hana" style="--k:${k};--r:${r}deg"><i class="tsubomi"></i><i class="saku"></i></div>`).join('')+'</div><div class="next"><span></span><b></b></div></footer>'
  q('#v-meter').append(panel)
  // 隅の飾り金具。左上の形を4隅に回して使う
  const HINGE='M0 9Q0 0 9 0H29Q26.500 5.500 21 5.200Q20.500 10.500 14.500 10.200Q13.500 13.500 10.200 14.500Q10.500 20.500 5.200 21Q5.500 26.500 0 29Z'
  function draw(){
   const w=panel.clientWidth,h=panel.clientHeight
   if(!w)return
   const cut=q('.duo',panel).offsetHeight,mid=w/2,rim=q('.rim',panel)
   const corner=(x,y,sx,sy)=>`<g transform="translate(${x} ${y}) scale(${sx} ${sy})"><path class="hinge" d="${HINGE}"/><path class="cut" d="M3.500 22V10Q3.500 3.500 10 3.500H22"/><circle class="nail" cx="8.500" cy="8.500" r="1.700"/></g>`
   rim.setAttribute('viewBox',`0 0 ${w} ${h}`)
   rim.innerHTML=`<defs><linearGradient id="yoiKin" gradientUnits="userSpaceOnUse" x2="${w}" y2="${h*.4}"><stop stop-color="#b88a43"/><stop offset=".22" stop-color="#fbeabb"/><stop offset=".45" stop-color="#c4924a"/><stop offset=".72" stop-color="#fdf0c9"/><stop offset="1" stop-color="#b07f39"/></linearGradient></defs>`
    +`<rect class="o" x="1.1" y="1.1" width="${w-2.2}" height="${h-2.2}" rx="10"/><rect class="i" x="5" y="5" width="${w-10}" height="${h-10}" rx="6.500"/>`
    +`<path class="mid" d="M${mid} 15V${cut-9}"/><path class="seam" d="M5 ${cut}H${w-5}"/>`
    +corner(0,0,1,1)+corner(w,0,-1,1)+corner(0,h,1,-1)+corner(w,h,-1,-1)
   // 数字は枠に入る最大の大きさにする
   const nums=all('.num3',panel),range=document.createRange()
   const wide=nums.map(n=>{n.style.fontSize='50px';range.selectNodeContents(n);return range.getBoundingClientRect().width/50})
   const size=Math.min(56,(mid-30)/Math.max(...wide,1))
   nums.forEach(n=>{n.style.fontSize=size.toFixed(1)+'px'})
  }
  new ResizeObserver(draw).observe(panel)
  // 書体が後から届いたら、数字の大きさを測り直す
  document.fonts?.addEventListener?.('loadingdone',draw)
  let last=null
  return function update(full,now,rate,border){
   const t=getThresholds(),tier=kitaiTier(full,t),limits=[t.warn,t.ok,t.good,t.great,t.rainbow]
   panel.style.setProperty('--seal',SEAL[tier]||'#332c28')
   panel.dataset.tier=tier
   q('.hourly',panel).textContent=tier<0?'—':fmtN(Math.round(full))
   q('.spinrate',panel).textContent=rate>0?rate.toFixed(1):'—'
   const diff=rate>0&&border>0?Math.round((rate-border)*10)/10:null,el=q('.diff',panel)
   el.textContent=diff===null?'—':(diff>0?'+':'')+diff.toFixed(1)
   el.classList.toggle('plus',diff>0);el.classList.toggle('minus',diff!==null&&diff<0)
   q('.now',panel).textContent=now==null?'—':fmtN(Math.round(now))
   q('strong',panel).textContent=tier<0?'待機':KITAI_TIER_NAMES[tier]
   const next=tier<0||tier===5?['','']:[KITAI_TIER_NAMES[tier+1]+'まで',fmtN(Math.ceil(limits[tier]-full))+'円']
   q('.next span',panel).textContent=next[0];q('.next b',panel).textContent=next[1]
   const from=tier>0?limits[tier-1]:0,part=tier<0||tier===5?0:Math.max(0,Math.min((full-from)/Math.max(1,limits[tier]-from),1))
   const flowers=all('.hana',panel)
   flowers.forEach((f,i)=>{
    f.classList.toggle('on',i<tier);f.classList.toggle('now',i===tier-1&&tier<5)
    f.style.setProperty('--o',i===tier?part.toFixed(2):0)
    f.style.setProperty('--glow',tier===5?RAINBOW[i]:GLOW[tier]||'transparent')
   })
   draw()
   // 段階が上がったときだけ、咲いた花を一度開かせる
   if(last!==null&&last>=0&&tier>last&&!calm.matches)flowers.slice(last,tier).forEach((f,i)=>q('.saku',f).animate([{transform:'rotate(calc(var(--r) - 50deg)) scale(.3)',opacity:.2},{transform:'rotate(var(--r)) scale(1)',opacity:1}],{duration:650,delay:i*90,easing:'cubic-bezier(.2,.8,.3,1.2)',fill:'backwards'}))
   last=tier
  }
 }
 function makeNeon(){
  // 段階の灯の色：消灯・青・緑・赤・金。虹は棟ごとに変える
  const LAMP=['#8fa3c4','#2fb4ff','#35f29a','#ff4668','#ffd02e','#fff']
  const RAINBOW=['#ff4a78','#ffc02e','#3df29a','#32b8ff','#c36bff']
  const cell=(cls,label,unit,sub,subCls,tail)=>`<div class="cell"><div class="cap">${label}<small>${unit}</small></div><div class="num3 ${cls}"></div><div class="sub">${sub} <b class="${subCls}"></b>${tail}</div></div>`
  const panel=document.createElement('section')
  panel.className='holo'
  panel.innerHTML='<div class="lid" aria-hidden="true"></div><svg class="rim" aria-hidden="true"></svg><div class="duo">'+cell('hourly','期待時給','円/時','今','now',' 円/時')+cell('spinrate','回転率','回/千円','ボーダー比','diff','')+'</div>'
   +'<footer><strong></strong><div class="city" aria-hidden="true">'+[[11,17,13],[15,22,18],[20,27,16],[23,32,25],[28,37,31]].map(t=>{const bars=t.map(h=>`<b style="height:${h}px"></b>`).join('');return `<div class="tower"><i class="off">${bars}</i><i class="lit">${bars}</i></div>`}).join('')+'</div><div class="next"><span></span><b></b></div></footer>'
  q('#v-meter').append(panel)
  function draw(){
   const w=panel.clientWidth,h=panel.clientHeight
   if(!w)return
   const cut=q('.duo',panel).offsetHeight,mid=w/2,a=3.5,r=w-a,b=h-a,rim=q('.rim',panel)
   // 看板の枠：水色と桃色の2本のネオン管。切れ目に口金と配線が見える
   const cyan=`M${w*.33} ${b}H${a+15}L${a} ${b-15}V${a+8}Q${a} ${a} ${a+8} ${a}H${w*.6}`
   const pink=`M${w*.67} ${a}H${r-15}L${r} ${a+15}V${b-8}Q${r} ${b} ${r-8} ${b}H${w*.4}`
   const tube=(d,c)=>`<g class="tube ${c}">${[1,2,3,4].map(i=>`<path class="t${i}" d="${d}"/>`).join('')}</g>`
   const cap=(x,y)=>`<rect class="cap2" x="${x-5}" y="${y-3}" width="10" height="6" rx="1.500"/><path class="pin" d="M${x-1.5} ${y-3}v6M${x+1.5} ${y-3}v6"/>`
   rim.setAttribute('viewBox',`0 0 ${w} ${h}`)
   rim.innerHTML=`<defs><linearGradient id="neonSeam"><stop stop-color="#33e6ff" stop-opacity=".15"/><stop offset=".5" stop-color="#d8fbff"/><stop offset="1" stop-color="#ff4fc3" stop-opacity=".15"/></linearGradient></defs>`
    +`<path class="wire" d="M${w*.6} ${a}H${w*.67}M${w*.33} ${b}H${w*.4}"/><rect class="seam" x="9" y="${cut-.6}" width="${w-18}" height="1.200"/><path class="mid" d="M${mid} 16V${cut-12}"/>`
    +tube(cyan,'c')+tube(pink,'p')+cap(w*.6,a)+cap(w*.67,a)+cap(w*.33,b)+cap(w*.4,b)
   // 数字は枠に入る最大の大きさにする
   const nums=all('.num3',panel),range=document.createRange()
   const wide=nums.map(n=>{n.style.fontSize='50px';range.selectNodeContents(n);return range.getBoundingClientRect().width/50})
   const size=Math.min(62,(mid-32)/Math.max(...wide,1))
   nums.forEach(n=>{n.style.fontSize=size.toFixed(1)+'px'})
  }
  new ResizeObserver(draw).observe(panel)
  // 書体が後から届いたら、数字の大きさを測り直す
  document.fonts?.addEventListener?.('loadingdone',draw)
  let last=null
  return function update(full,now,rate,border){
   const t=getThresholds(),tier=kitaiTier(full,t),limits=[t.warn,t.ok,t.good,t.great,t.rainbow]
   panel.style.setProperty('--lamp',LAMP[tier]||'#8fa3c4')
   panel.dataset.tier=tier
   q('.hourly',panel).textContent=tier<0?'—':fmtN(Math.round(full))
   q('.spinrate',panel).textContent=rate>0?rate.toFixed(1):'—'
   const diff=rate>0&&border>0?Math.round((rate-border)*10)/10:null,el=q('.diff',panel)
   el.textContent=diff===null?'—':(diff>0?'+':'')+diff.toFixed(1)
   el.classList.toggle('plus',diff>0);el.classList.toggle('minus',diff!==null&&diff<0)
   q('.now',panel).textContent=now==null?'—':fmtN(Math.round(now))
   q('strong',panel).textContent=tier<0?'待機':KITAI_TIER_NAMES[tier]
   const next=tier<0||tier===5?['','']:[KITAI_TIER_NAMES[tier+1]+'まで',fmtN(Math.ceil(limits[tier]-full))+'円']
   q('.next span',panel).textContent=next[0];q('.next b',panel).textContent=next[1]
   const from=tier>0?limits[tier-1]:0,part=tier<0||tier===5?0:Math.max(0,Math.min((full-from)/Math.max(1,limits[tier]-from),1))
   const towers=all('.tower',panel)
   towers.forEach((f,i)=>{
    f.classList.toggle('on',i<tier)
    f.style.setProperty('--o',i<tier?1:i===tier?part.toFixed(2):0)
    f.style.setProperty('--glow',tier===5?RAINBOW[i]:LAMP[tier]||'#8fa3c4')
   })
   draw()
   // 段階が上がったときだけ、ネオン管のように瞬いて灯る
   if(last!==null&&last>=0&&tier>last&&!calm.matches)towers.slice(last,tier).forEach((f,i)=>q('.lit',f).animate([{opacity:0},{opacity:1,offset:.12},{opacity:.15,offset:.24},{opacity:.9,offset:.4},{opacity:.35,offset:.52},{opacity:1}],{duration:620,delay:i*110,fill:'backwards'}))
   last=tier
  }
 }
})()
