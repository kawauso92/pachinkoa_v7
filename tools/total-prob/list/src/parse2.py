# 公開ページから、まとめの数字と計算用スペックを読み取る
import re,html,json,glob
def clean(x): return html.unescape(re.sub(r'<[^>]+>','',re.sub(r'<br[^>]*>','\n',x))).strip()
def tables(s):
    out=[]
    for m in re.finditer(r'<figure class="wp-block-table[^"]*">(.*?)</figure>',s,re.S):
        cap=re.search(r'<figcaption[^>]*>(.*?)</figcaption>',m[1],re.S); rows=[];span={}
        for r in re.split(r'<tr[^>]*>',m[1])[1:]:
            cells=[(int(x[1]) if (x:=re.search(r'rowspan="(\d+)"',c[0])) else 1,clean(c[1])) for c in re.findall(r'<t[dh]([^>]*)>(.*?)</t[dh]>',r,re.S)]
            row=[];ci=0;col=0
            while ci<len(cells) or col in span:
                if col in span:
                    row.append(span[col][1]); span[col][0]-=1
                    if not span[col][0]: del span[col]
                else:
                    n,t=cells[ci];ci+=1;row.append(t)
                    if n>1: span[col]=[n-1,t]
                col+=1
            if row: rows.append(row)
        out.append((clean(cap[1]) if cap else '',rows))
    return out
num=lambda t:(lambda m:float(m[0].replace(',','')) if m else None)(re.search(r'[\d,]+(?:\.\d+)?',t or ''))
def den(t):
    m=re.search(r'1/([\d.,]+)',t or ''); return float(m[1].replace(',','')) if m else None
def summary(s):
    T=tables(s);r={}
    t=re.search(r'<title>(.*?)</title>',s,re.S)[1]; r['name']=re.sub(r'^【.*?】','',clean(t)).split('|')[0].strip()
    r['conds']=[]
    for cap,rows in T:
        if cap.startswith('各算出条件時平均値'):
            for x in rows[1:]: r['conds'].append(dict(cond=' '.join(x[:2]),ts=num(x[2]),heiren=num(x[5]),avgR=num(x[6]),balls=num(x[7])))
        if cap.startswith('各算出条件時トータル確率'): r['t1R']=[den(x[2]) for x in rows[1:]]; r['oneR']=[num(x[3]) for x in rows[1:]]
        if cap.startswith('各算出条件時ボーダー'): r['border']=[num(x[2]) for x in rows[1:]]
    r['feature']=(re.search(r'【機種特徴】(?:<[^>]+>|\s)*([^<]*)',s) or [0,''])[1]
    return r
def spec(s):
    # 最初の算出条件だけを使う
    T=tables(s);g={}
    for cap,rows in T: g.setdefault(cap.split('\n')[0],rows)
    why=[]
    st={x[0]:(den(x[1]),num(x[2])) for x in g.get('実質大当り確率･継続率',[])[1:]}
    p1={x[0]:(den(x[2]),num(x[3])) for x in g.get('一種確率',[])[1:]}
    p2={}
    for x in g.get('二種確率',[])[1:]: p2[x[1]]=(x[0],den(x[2]))
    fu={}
    for x in g.get('普図抽選',[])[1:]: fu.setdefault(x[0],[]).append((den(x[2]),x[3]))
    al={}
    for x in g.get('一種大当り振分',[])[1:]: al.setdefault(x[0],{'p':(p1.get(x[0]) or (None,))[0],'w':[]})['w'].append(x)
    al2={}
    for x in g.get('二種大当り振分',[])[1:]:
        q,p=p2.get(x[0],(None,None)); al2.setdefault(q,{}).setdefault(x[0],{'p':p,'w':[]})['w'].append(x)
    ji={x[0]:dict(state=x[1],rate=num(x[2]),n=num(x[3]),stop=x[4 if False else 3],zan=num(x[4]),other=x[5],limit=x[6] if len(x)>6 else '') for x in g.get('時短条件',[])[1:]}
    if any('リミット' in str(v) or (v['limit'] not in('–','-','')) for v in ji.values()): why.append('リミットあり')
    if 'c時短発生確率' in g: why.append('c時短')
    def wins(q):
        src=[]
        if q in al: src.append((al[q]['p'],al[q]['w']))
        for k,v in al2.get(q,{}).items(): src.append((v['p'],v['w']))
        src=[(1/p if p else 0,w) for p,w in src]; tot=sum(p for p,_ in src)
        if not src: return []
        if tot==0: src=[(1,w) for _,w in src];tot=len(src)
        out=[]
        for p,w in src:
            ss=sum(num(x[2]) or 0 for x in w) or 1
            for x in w:
                R=re.search(r'\((\d+)R\)',x[1]); nx=x[4]
                out.append(dict(share=100*p/tot*(num(x[2]) or 0)/ss,rounds=float(R[1]) if R else 0,next=None if nx not in ji or ji[nx]['state']=='通常' else nx))
        return out
    tot={}
    def note(x):
        r=num(x[5]) if len(x)>5 else None
        if r is not None: t=tot.setdefault(x[4],[0,0]); t[0]+=r*(num(x[2]) or 0); t[1]+=num(x[2]) or 0
    for q in al.values(): [note(x) for x in q['w']]
    for q in al2.values(): [note(x) for v in q.values() for x in v['w']]
    for k,v in ji.items():
        if v['zan'] and k in tot and tot[k][1]: v['rate']=tot[k][0]/tot[k][1]
    states=[]
    for k,v in ji.items():
        if v['state']=='通常': continue
        q=v['state']; w=wins(q)
        if not w and q in fu:
            z=sum(1/p for p,_ in fu[q] if p) or 1; w=[]
            for p,t in fu[q]:
                if t in ji:
                    for y in wins(ji[t]['state']): w.append({**y,'share':y['share']*(1/p)/z})
        if v['zan']: why.append('残保留')
        st_n=(p1.get(q) or (0,None))[1]
        if st_n and v['n'] and st_n<v['n']: why.append('STの途中で確率が変わる')
        states.append(dict(id=k,label=k,kind='rate',rate=v['rate'] or 0,onMiss=None,wins=w or [dict(share=100,rounds=0,next=None)]))
        if not w and v['rate']: why.append('振り分けが読めない:'+q)
    f=wins('通常')
    if not f: why.append('初当たりの振り分けが読めない')
    ob=[c for c in g if '設定' in c]
    return dict(first=f,states=states),sorted(set(why)),(st.get('通常') or (None,))[0]
out=[]
for f in sorted(glob.glob('pages/s*.html')):
    s=open(f,encoding='utf-8',errors='ignore').read(); d=open(f.replace('/s','/d'),encoding='utf-8',errors='ignore').read()
    r=summary(s)
    try: r['spec'],r['why'],r['ts2']=spec(d)
    except Exception as e: r['spec']=None;r['why']=['読み取り失敗 '+repr(e)[:60]]
    out.append(r)
json.dump(out,open('out2.json','w'),ensure_ascii=False)
