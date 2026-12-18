function setupMeter(){
const root=document.getElementById('v-meter')
const svg=(w,h,s)=>'<svg viewBox="0 0 '+w+' '+h+'" aria-hidden="true">'+s+'</svg>';let digital=false
function digits(b){
 const value=b.textContent.replaceAll(',','')
 const masks=[63,6,91,79,102,109,125,7,127,111]
 let x=0,s=''
 for(const c of value){
 if(c==='.'){s+='<circle cx="'+(x+3)+'" cy="42" r="2.5" fill="currentColor"/>';x+=9;continue}
 const m=masks[+c]??64
 s+='<g transform="translate('+x+' 0)">'+[0,1,2,3,4,5,6].map(j=>{
 const r=[0,90,90,0,90,90,0][j],px=[14,25,25,14,3,3,14][j],py=[3,13,33,43,33,13,23][j]
 return '<path transform="translate('+px+' '+py+') rotate('+r+')" d="M-9 0l2.5 -2.3h13L9 0 6.5 2.3h-13Z" fill="currentColor" opacity="'+(m&(1<<j)?1:.07)+'"/>'
 }).join('')+'</g>';x+=32
 }
 b.setAttribute('aria-label',value)
 b.innerHTML=svg(x+4,46,'<g transform="translate(4 0) skewX(-5)">'+s+'</g>')
}
const colors=['#e0e4ef','#82c5ff','#77f5ba','#ff9086','#ffe28e','#ffb7fb']
const panels=root.querySelectorAll("section")
for(const panel of panels)panel.innerHTML=`<div class="pair"><div><div class="label">期待時給<small>円/時</small></div><div class="metric hourly"></div><span>今 <b class="now"></b> 円/時</span></div><div><div class="label">回転率<small>回/千円</small></div><div class="metric rate"></div><span>ボーダー比 <b class="diff"></b></span></div></div><footer><strong></strong><div class="track" aria-hidden="true"></div><span></span></footer>`
const mirror=shape=>shape+'<g transform="translate(374 0) scale(-1 1)">'+shape+'</g>'
const repeat=(n,draw)=>Array.from({length:n},(_,k)=>draw(k)).join('')
const line=(x)=>`<g transform="translate(${x} 0)">
<path d="M6 95L27 74L4 51L26 29H146" stroke="#4cb7f3" stroke-width=".9" opacity=".68"/>
<path d="M26 74H144M29 96H121" stroke="#68c1ec" stroke-width=".65" opacity=".6"/>
<path d="M26 74H87" stroke="#8feaff" stroke-width="1.3"/>
<path d="M2 95L6 91L10 95L6 99Z" fill="#4a9bcb"/>
<path d="M0 51L4 47L8 51L4 55Z" fill="#053b72" stroke="#7dd8ff"/>
<path d="M26 29H67" stroke="#51d7ff" stroke-width="1.4"/></g>`
const designs=[`<path d="M0 1H374M0 103H374" stroke="#85d9ff" opacity=".32"/>`+line(19)+line(187),
`<path d="M0 3Q187 15 374 3M0 102Q187 90 374 102" stroke="#f6e8ce" opacity=".48"/>
<path d="M17 74H170M204 74H357" stroke="#ffe7b3" opacity=".52"/>
<path d="M46 74H67M204 74H225" stroke="#ffdf9a" stroke-width="2"/>
<path d="M2 16H11L5 22M372 16H363L369 22" stroke="#d9c7a1" opacity=".8"/>`,
mirror(`<path d="M1 14L14 1H165L180 16V88L165 103H14L1 90Z" stroke="#ff892a" stroke-width="1.5"/>
<path d="M0 27H9L23 13H38M148 14H157L172 29V37M148 90H157L172 75V67M0 77H8L21 90H37" stroke="#eb7b2b"/>
<path d="M1 14L14 1H35L21 14ZM165 103H143L157 90H178Z" fill="#ff8520" opacity=".68"/>
${repeat(7,k=>'<path d="M'+(12+4*k)+' 98l5-7h3l-5 7Z" fill="#ff8a2b"/>')}
${repeat(11,k=>'<path d="M4 '+(32+k*4)+'h'+(k%5?5:11)+'" stroke="#fc8c36"/>')}
${repeat(6,k=>'<path d="M174 '+(39+k*5)+'h5" stroke="#ff8325" stroke-width="2"/>')}
<path d="M182 2H186V31L182 27ZM182 102H186V73L182 77Z" fill="#ff902a"/>`)+`<path d="M187 36L191 46H183ZM187 68L191 58H183Z" class="light"/><rect class="light" x="184" y="49" width="6" height="6"/>`]
panels.forEach((panel,i)=>panel.querySelector('.pair').insertAdjacentHTML('afterbegin','<svg class="frame" viewBox="0 0 374 104" preserveAspectRatio="none" aria-hidden="true" fill="none">'+designs[i]+'</svg>'))
root.querySelector('.rail .frame').insertAdjacentHTML('beforeend','<defs><linearGradient id="signalGold"><stop stop-color="#ffdb83"/><stop offset=".52" stop-color="#ffedc3"/><stop offset="1" stop-color="#95c8ff"/></linearGradient></defs>')
let previous=-1
window.updateV8Meter=(full,now,rate,border)=>{
  const t=getThresholds(), i=kitaiTier(full,t)
  const limits=[t.warn,t.ok,t.good,t.great,t.rainbow]
  const label=i<0?'未判定':KITAI_TIER_NAMES[i]
  const color=colors[i]||'#b0bed0'
  root.style.setProperty('--rank',color)
  root.style.setProperty('--fill',i===5?'linear-gradient(90deg,#ff7385,#ffe58b,#6affa7,#84dbff,#fc88ff)':color)
  root.style.setProperty('--pct',Math.max(0,Math.min((full||0)/Math.max(1,t.rainbow)*100,100))+'%')
  root.classList.toggle('active',i>=2)
  root.classList.toggle('empty',i<0)
  for(const panel of panels){
    const q=s=>panel.querySelector(s)
    q('.hourly').textContent=i<0?'—':fmtN(Math.round(full))
    q('.rate').textContent=rate>0?rate.toFixed(1):'—'
    const diff=rate>0&&border>0?Math.round((rate-border)*10)/10:null
    q('.diff').textContent=diff===null?'—':diff>0?'+'+diff.toFixed(1):diff<0?diff.toFixed(1):'0.0'
    q('.diff').classList.toggle('plus',diff!==null&&diff>0)
    q('.diff').classList.toggle('minus',diff!==null&&diff<0)
    q('.now').textContent=now==null?'—':fmtN(Math.round(now))
    q('strong').textContent=label
    q('footer span').textContent=i<0?(isTrialKishu(S.kishu)?'収支・稼働時間':'回転・投資を入力'):i===5?'最高ランク':KITAI_TIER_NAMES[i+1]+'まで '+fmtN(Math.ceil(limits[i]-full))+'円'
    const rail=panel.classList.contains('rail')
    if(rail)q('.track').innerHTML=KITAI_TIER_NAMES.map((_,j)=>'<i class="'+(j<=i?'on ':'')+(j===i?'last':'')+'"></i>').join('')
    else if(!q('.track i'))q('.track').innerHTML='<i></i>'
    for(const n of [q('.hourly'),q('.rate')]){
      n.classList.toggle('wide',n.textContent.length>5)
      if(panel.classList.contains('eva')&&n.textContent!=='—')digits(n)
      else n.removeAttribute('aria-label')
    }
    if(i>=2&&i>previous&&previous>=0&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
      q(panel.classList.contains('eva')?'strong':'.track').animate?.([{filter:'brightness(1)'},{filter:'brightness(1.95)'},{filter:'brightness(1)'}],{duration:540})
    }
  }
  previous=i
}
}
setupMeter()
