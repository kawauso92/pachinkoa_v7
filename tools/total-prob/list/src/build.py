# 取得済みの記事（作業フォルダのc*.json）から all.json を作る。link.json（機種の対応）も作業フォルダに置く
import json,glob,html,re,collections,os,subprocess
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'parse2.py'),encoding='utf-8').read().split("out=[]\nfor f in sorted")[0])
P={}
for f in glob.glob('c*.json')+glob.glob('x*.json'):
    for x in json.load(open(f)): P[str(x['id'])]=x
L={v[0] for v in json.load(open('link.json')).values()}; C={str(x['id']) for f in glob.glob('c*.json') for x in json.load(open(f))}
S={i:x for i,x in P.items() if '/spec/' in x['link'] and (i in C or i in L)}
need=[];pair={}
for i,x in S.items():
    L=collections.Counter(re.findall(r'spec-detail/(\d+)',x['content']['rendered'])).most_common(1)
    if L: pair[i]=L[0][0]; (L[0][0] in P) or need.append(L[0][0])
need=sorted(set(need)); print('spec',len(S),'詳細あり',len(pair),'追加取得',len(need))
for k in range(0,len(need),50):
    o=f'x_{need[k]}_{len(need[k:k+50])}.json'
    if not os.path.exists(o): subprocess.run(['curl','-s','-m','50','--compressed','-A','Mozilla/5.0','https://pachinko-spec.info/wp-json/wp/v2/posts?per_page=50&_fields=id,link,title,date,content&include='+','.join(need[k:k+50]),'-o',o])
    for x in json.load(open(o)): P[str(x['id'])]=x
out=[];bad=[]
for i,d in pair.items():
    if d not in P: bad.append((i,'詳細なし'));continue
    x=S[i];t=html.unescape(x['title']['rendered'])
    try: s=summary('<title>'+t+'</title>'+x['content']['rendered'])
    except Exception as e: bad.append((i,t[:30],repr(e)[:50]));continue
    T=tables(P[d]['content']['rendered']); basic={r[0]:r[1] for c,rows in T if c=='' for r in rows if len(r)>1}
    out.append(dict(id=i,detail=d,title=t,date=x['date'][:10],sum=s,tables=T,intro=basic.get('導入予定日',''),maker=basic.get('メーカー',''),type=re.search(r'【(.*?)】',t)[1] if '【' in t else '',units=basic.get('販売予定台数',''),note=[]))
    out[-1]['recent']=i in C
    note=[]
    for raw in (x['content']['rendered'],P[d]['content']['rendered']):
        t2=re.sub(r'<br[^>]*>|</p>|</li>','\n',raw); t2=html.unescape(re.sub(r'<[^>]+>','',t2))
        m=re.search(r'【機種備考】(.*?)(?:【|$)',t2,re.S)
        if m: note+=[y.strip(' ･・') for y in m[1].split('\n') if y.strip(' ･・')]
    out[-1]['note']=list(dict.fromkeys(note))
json.dump(out,open('all.json','w'),ensure_ascii=False)
print('読めた',len(out),'失敗',bad); print('条件なし',[o['title'][:30] for o in out if not o['sum']['conds'] or not o['sum'].get('t1R')])
U=re.compile('暫定|想定|逆算|推定|仮定|未公表|不明|と思われ'); print('備考あり',sum(1 for o in out if o['note']),'不確か',sum(1 for o in out if any(U.search(n) for n in o['note'])),'最近',sum(o['recent'] for o in out)); [print(' ',n,t) for t,n in collections.Counter(n for o in out for n in o['note']).most_common(25)]
print(sorted(o['intro'] for o in out)[:5],sorted(o['intro'] for o in out)[-5:])
