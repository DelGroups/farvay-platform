# Builds public/assets/map/walk.json: the walking network of central Baku for the stand-in map (ADR 0029).
# Input: Overpass API answer for the query in walk-query.txt (out body geom), saved as /tmp/walk/ways.json.
# Data: OpenStreetMap contributors, ODbL. Run: python3 scripts/map/walk-graph.py public/assets/map/walk.json
import json,math,re,sys
LON,LAT=49.8385,40.3675
KX=math.cos(math.radians(LAT))*40075016.686/360
def my(l):return math.asinh(math.tan(math.radians(l)))
K2=math.cos(math.radians(LAT))*40075016.686/(2*math.pi)
def xy(lon,lat):return ((lon-LON)*KX, -(my(lat)-my(LAT))*K2)
d=json.load(open('/tmp/walk/ways.json'))
ways=[]
for w in d['elements']:
    t=w.get('tags',{})
    if t.get('foot') in('no','private'):continue
    if t.get('access') in('private','no') and t.get('foot') not in('yes','designated','permissive'):continue
    if t.get('highway')=='service' and t.get('service') in ('parking_aisle',) :pass
    if t.get('area')=='yes' and t.get('highway')!='pedestrian':continue
    ways.append(w)
use={}
for w in ways:
    ns=w['nodes']
    for i,n in enumerate(ns):use[n]=use.get(n,0)+(2 if i in(0,len(ns)-1) else 1)
def nm(t):
    for k in('name:en','name','name:az'):
        v=t.get(k)
        if v and not re.search('[\u0400-\u04FF]',v):return v
    return ''
V={};vx=[]
def vid(n,p):
    if n not in V:V[n]=len(vx);vx.append(p)
    return V[n]
def dp(pts,eps=1.5):
    if len(pts)<3:return pts
    a,b=pts[0],pts[-1];dx,dy=b[0]-a[0],b[1]-a[1];L=math.hypot(dx,dy) or 1e-9
    i,m=0,0
    for k in range(1,len(pts)-1):
        p=pts[k];dd=abs(dy*(p[0]-a[0])-dx*(p[1]-a[1]))/L
        if dd>m:i,m=k,dd
    if m<eps:return [a,b]
    return dp(pts[:i+1],eps)[:-1]+dp(pts[i:],eps)
names=[''];NI={'':0}
E=[];seen=set()
for w in ways:
    t=w['tags'];h=t['highway']
    c=1.4 if h in('trunk','trunk_link') else 1.15 if h=='steps' else 1.0
    n=nm(t);
    if n not in NI:NI[n]=len(names);names.append(n)
    geom=[xy(g['lon'],g['lat']) for g in w['geometry']]
    ns=w['nodes'];start=0
    for i in range(1,len(ns)):
        if use[ns[i]]>=2 or i==len(ns)-1:
            seg=geom[start:i+1]
            a=vid(ns[start],seg[0]);b=vid(ns[i],seg[-1])
            L=sum(math.hypot(seg[k+1][0]-seg[k][0],seg[k+1][1]-seg[k][1]) for k in range(len(seg)-1))
            key=(min(a,b),max(a,b),round(L))
            if a!=b and key not in seen:
                seen.add(key)
                mid=dp(seg)[1:-1]
                E.append([a,b,round(L*c),NI[n],[round(v) for p in mid for v in p]])
            start=i
# keep only the largest connected part
adj=[[] for _ in vx]
for k,e in enumerate(E):adj[e[0]].append(e[1]);adj[e[1]].append(e[0])
comp=[-1]*len(vx);best=None;bs=0
for s in range(len(vx)):
    if comp[s]>=0:continue
    st=[s];comp[s]=s;cnt=0
    while st:
        u=st.pop();cnt+=1
        for w_ in adj[u]:
            if comp[w_]<0:comp[w_]=s;st.append(w_)
    if cnt>bs:bs,best=cnt,s
keep=[i for i in range(len(vx)) if comp[i]==best];R={o:i for i,o in enumerate(keep)}
E2=[[R[e[0]],R[e[1]]]+e[2:] for e in E if e[0] in R]
out={'o':'OpenStreetMap contributors, ODbL','v':[round(v) for i in keep for v in vx[i]],'n':names,'e':[x for e in E2 for x in (e[0],e[1],e[2],e[3],len(e[4])//2,*e[4])]}
s=json.dumps(out,separators=(',',':'),ensure_ascii=False)
open(sys.argv[1],'w').write(s)
print(len(vx),len(keep),len(E2),len(s))
