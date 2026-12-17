"""Cut Overture major-road segments into world-grid tiles for the game.
usage: python3 tiles.py in.parquet out_dir
Two levels: d = every major road (motorway..secondary) in 1-degree tiles; c = motorway, trunk, primary in 2-degree tiles.
Tile file: gzip of zigzag varints. Nodes are shared between tiles by exact coordinates (1e-5 degree units):
every edge lies inside one tile, edges crossing a grid line are cut there."""
import pyarrow.parquet as pq, shapely, numpy as np, sys, os, gzip, json, math, time
from collections import defaultdict
t0=time.time()
src,out=sys.argv[1],sys.argv[2]
CLIP=tuple(map(float,sys.argv[3].split(','))) if len(sys.argv)>3 else None  # only write tiles whose centre lies in xmin,ymin,xmax,ymax
CLS={'motorway':0,'trunk':1,'primary':2,'secondary':3}
T=pq.read_table(src,columns=['class','connectors','geometry'])
cls=T.column('class').to_pylist();cons=T.column('connectors').to_pylist();geo=shapely.from_wkb(np.array(T.column('geometry').to_pylist(),dtype=object))
print('rows',len(cls),round(time.time()-t0),'s',flush=True)
def cut(c,f0,f1):
    d=np.hypot(np.diff(c[:,0])*math.cos(math.radians(c[0,1])),np.diff(c[:,1]));L=np.concatenate([[0],np.cumsum(d)]);tot=L[-1] or 1
    a,b=f0*tot,f1*tot
    def at(s):
        i=min(max(np.searchsorted(L,s),1),len(L)-1);t=(s-L[i-1])/((L[i]-L[i-1]) or 1);return c[i-1]+(c[i]-c[i-1])*t
    inner=c[(L>a)&(L<b)]
    return np.vstack([at(a),inner,at(b)])
# 1. split at connectors -> raw edges between connector ids
pos={};edges=[]
for k in range(len(cls)):
    g=geo[k]
    if g is None or g.geom_type!='LineString':continue
    cn=sorted(cons[k] or [],key=lambda x:x['at'])
    if len(cn)<2:continue
    c=np.asarray(g.coords)[:,:2];cl=CLS[cls[k]]
    for x,y in zip(cn,cn[1:]):
        if y['at']-x['at']<=0:continue
        part=cut(c,x['at'],y['at'])
        pos.setdefault(x['connector_id'],part[0]);pos.setdefault(y['connector_id'],part[-1])
        edges.append((x['connector_id'],y['connector_id'],cl,part))
del geo,cons,cls,T
print('raw edges',len(edges),'nodes',len(pos),round(time.time()-t0),'s',flush=True)
Q=lambda v:int(round(v*1e5))
def level(name,maxcls,deg,tol):
    E=[e for e in edges if e[2]<=maxcls]
    # merge chains through nodes joining exactly two edges of the same class
    adj=defaultdict(list)
    for i,e in enumerate(E):adj[e[0]].append(i);adj[e[1]].append(i)
    used=[False]*len(E);M=[]
    ok=lambda n:len(adj[n])==2 and adj[n][0]!=adj[n][1] and E[adj[n][0]][2]==E[adj[n][1]][2]
    for i,e in enumerate(E):
        if used[i]:continue
        used[i]=True;a,b,cl=e[0],e[1],e[2];g=[e[3]]
        while ok(b) and b!=a:
            j=[k for k in adj[b] if not used[k]]
            if not j:break
            f=E[j[0]];used[j[0]]=True
            if f[0]==b:g.append(f[3][1:]);b=f[1]
            else:g.append(f[3][::-1][1:]);b=f[0]
        while ok(a) and a!=b:
            j=[k for k in adj[a] if not used[k]]
            if not j:break
            f=E[j[0]];used[j[0]]=True
            if f[1]==a:g.insert(0,f[3][:-1]);a=f[0]
            else:g.insert(0,f[3][::-1][:-1]);a=f[1]
        M.append((a,b,cl,np.vstack(g)))
    # drop small islands (under 3 km of road in all)
    par={}
    def find(x):
        r=x
        while par.get(r,r)!=r:r=par[r]
        while par.get(x,x)!=r:par[x],x=r,par[x]
        return r
    for a,b,_,_ in M:
        ra,rb=find(a),find(b)
        if ra!=rb:par[ra]=rb
    km=defaultdict(float)
    for a,b,_,g in M:km[find(a)]+=np.hypot(np.diff(g[:,0])*0.66,np.diff(g[:,1])).sum()*111
    M=[m for m in M if km[find(m[0])]>=3]
    # cut at grid lines first (on the raw geometry, so neighbouring runs agree exactly), then simplify each piece
    S=int(deg*1e5);tiles=defaultdict(lambda:{'nodes':{},'edges':[]})
    def node(t,p):
        d=t['nodes']
        if p not in d:d[p]=len(d)
        return d[p]
    def keep(key):
        if not CLIP:return True
        cx=(key[0]+.5)*deg;return CLIP[0]<=cx<CLIP[2]
    def emit(cl,piece):
        if len(piece)<2:return
        ls=shapely.LineString(piece)
        if ls.length==0:return
        s=shapely.simplify(ls,tol*1e5,preserve_topology=False)
        pts=[(int(round(x)),int(round(y))) for x,y in s.coords]
        pts[0]=(int(round(piece[0][0])),int(round(piece[0][1])));pts[-1]=(int(round(piece[-1][0])),int(round(piece[-1][1])))
        q=[pts[0]]
        for p in pts[1:]:
            if p!=q[-1]:q.append(p)
        if len(q)<2:return
        mx=(piece[0][0]+piece[1][0])/2;my=(piece[0][1]+piece[1][1])/2
        key=(math.floor(mx/S),math.floor(my/S))
        if not keep(key):return
        t=tiles[key];t['edges'].append((node(t,q[0]),node(t,q[-1]),cl,q[1:-1]))
    for a,b,cl,g in M:
        P=[(float(x)*1e5,float(y)*1e5) for x,y in g];P[0]=(pos[a][0]*1e5,pos[a][1]*1e5);P[-1]=(pos[b][0]*1e5,pos[b][1]*1e5)
        cur=[P[0]]
        for i in range(1,len(P)):
            p0,p1=P[i-1],P[i];cr=[]
            for ax in (0,1):
                lo,hi=sorted((p0[ax],p1[ax]));k=math.floor(lo/S)+1
                while k*S<hi:
                    cr.append(((k*S-p0[ax])/(p1[ax]-p0[ax]),ax,k*S));k+=1
            for t,ax,v in sorted(cr):
                q=[0.,0.];q[ax]=float(v);q[1-ax]=float(round(p0[1-ax]+(p1[1-ax]-p0[1-ax])*t));q=tuple(q)
                if q!=cur[-1]:cur.append(q)
                emit(cl,cur);cur=[q]
            if p1!=cur[-1]:cur.append(p1)
        emit(cl,cur)
    os.makedirs(f'{out}/{name}',exist_ok=True)
    def zz(v):return (v<<1)^(v>>63)
    def vint(buf,v):
        while v>=0x80:buf.append((v&0x7f)|0x80);v>>=7
        buf.append(v)
    idx={};tot=0
    for (tx,ty),t in tiles.items():
        buf=bytearray();vint(buf,1);vint(buf,len(t['nodes']));vint(buf,len(t['edges']))
        px,py=tx*S,ty*S
        for (x,y) in t['nodes']:vint(buf,zz(x-px));vint(buf,zz(y-py));px,py=x,y
        nodes=list(t['nodes'])
        for a,b,cl,inner in t['edges']:
            vint(buf,a);vint(buf,b);vint(buf,cl);vint(buf,len(inner))
            px,py=nodes[a]
            for x,y in inner:vint(buf,zz(x-px));vint(buf,zz(y-py));px,py=x,y
        z=gzip.compress(bytes(buf),9);k=f'{tx}_{ty}'
        open(f'{out}/{name}/{k}.bin.gz','wb').write(z);idx[k]=len(z);tot+=len(z)
    print(name,'tiles',len(tiles),'edges',sum(len(t['edges']) for t in tiles.values()),'MB',round(tot/1e6,2),'largest KB',max(idx.values())//1024,round(time.time()-t0),'s',flush=True)
    return idx
d=level('d',3,1,0.00015)
c=level('c',2,2,0.0005)
json.dump({'v':1,'q':1e5,'levels':{'d':{'deg':1,'classes':[0,1,2,3],'tiles':d},'c':{'deg':2,'classes':[0,1,2],'tiles':c}},
  'source':'Overture Maps 2026-11-18 transportation segments (derived from OpenStreetMap, ODbL)'},open(f'{out}/index.json','w'),separators=(',',':'))
