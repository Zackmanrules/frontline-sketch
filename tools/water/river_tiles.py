"""Cut river areas into the game's 1-degree tiles, keeping only the stretches at least 50 m wide:
python3 river_tiles.py out_dir a.parquet [b.parquet ...]
Each tile's areas are joined, shrunk 25 m and grown back (what's narrower is gone), bits under ~2.5 ha dropped, and
simplified to ~8 m. Same tile format as the lakes (tiles.py)."""
import pyarrow.parquet as pq, shapely, numpy as np, multiprocessing, sys, os, gzip, json, math, time
from shapely.geometry.polygon import orient
from concurrent.futures import ProcessPoolExecutor
t0=time.time();out=sys.argv[1];HALF=25;M=111320;PAD=.01
def load():
    G=[]
    for f in sys.argv[2:]:G+=pq.read_table(f,columns=['geometry']).column('geometry').to_pylist()
    return np.array(list(dict.fromkeys(G)),dtype=object)
def tile(job):
    x,y,ix=job;f=f'{out}/t/{x}_{y}.bin.gz'
    if os.path.exists(f):z=open(f,'rb').read();return f'{x}_{y}',len(gzip.decompress(z)),len(z) # done in an earlier run
    W=ALL[ix];kx=math.cos(math.radians(y+.5));B=shapely.box(x-PAD,y-PAD,x+1+PAD,y+1+PAD)
    g=shapely.clip_by_rect(shapely.from_wkb(W),*B.bounds);g=shapely.make_valid(g[~shapely.is_empty(g)]);g=g[~shapely.is_empty(g)]
    if not len(g):return None
    g=shapely.transform(g,lambda c:np.column_stack([(c[:,0]-x)*M*kx,(c[:,1]-y)*M]))
    g=shapely.make_valid(shapely.simplify(g,4));tree=shapely.STRtree(g);U=[];N=5;sx=M*kx/N;sy=M/N # in small squares: a fretted coast is very slow in one go
    for i in range(N):
        for j in range(N):
            S=shapely.box(i*sx-300,j*sy-300,(i+1)*sx+300,(j+1)*sy+300);h=shapely.intersection(g[tree.query(S)],S);h=h[shapely.area(h)>0]
            if not len(h):continue
            h=shapely.simplify(shapely.buffer(shapely.union_all(shapely.buffer(h,2,quad_segs=1)),-2),3)
            h=shapely.buffer(shapely.buffer(h,-HALF,quad_segs=3),HALF,quad_segs=3)
            if not h.is_empty:U.append(shapely.intersection(h,shapely.box(i*sx-1,j*sy-1,(i+1)*sx+1,(j+1)*sy+1)))
    if not U:return None
    u=shapely.simplify(shapely.union_all(U),8)
    u=shapely.intersection(shapely.make_valid(u),shapely.box(0,0,M*kx,M))
    P=[p for p in shapely.get_parts(u) if p.geom_type=='Polygon' and p.area>2.5e4]
    if not P:return None
    zz=lambda v:v*2 if v>=0 else -v*2-1;o=bytearray()
    def vint(v):
        while True:
            b=v&127;v>>=7
            if v:o.append(b|128)
            else:o.append(b);return
    vint(len(P));px=x*100000;py=y*100000
    for p in P:
        p=orient(p,1.0);R=[p.exterior]+[r for r in p.interiors if shapely.Polygon(r).area>2e4];vint(len(R))
        for r in R:
            c=[(int(round((a/M/kx+x)*1e5)),int(round((b/M+y)*1e5))) for a,b in r.coords][:-1];vint(len(c))
            for a,b in c:vint(zz(a-px));vint(zz(b-py));px,py=a,b
    k=f'{x}_{y}';z=gzip.compress(bytes(o),9,mtime=0);open(f'{out}/t/{k}.bin.gz','wb').write(z);return k,len(o),len(z)
if __name__=='__main__':
    ALL=load();b=np.concatenate([shapely.bounds(shapely.from_wkb(ALL[i:i+5000])) for i in range(0,len(ALL),5000)]);os.makedirs(out+'/t',exist_ok=True);J={}
    for i,(x0,y0,x1,y1) in enumerate(b):
        for x in range(math.floor(x0-PAD),math.floor(x1+PAD)+1):
            for y in range(math.floor(y0-PAD),math.floor(y1+PAD)+1):J.setdefault((x,y),[]).append(i)
    print(len(ALL),'areas',len(J),'tiles',round(time.time()-t0),'s',flush=True);idx={};n=0
    with ProcessPoolExecutor(3,mp_context=multiprocessing.get_context('fork')) as ex:
        for r in ex.map(tile,((x,y,i) for (x,y),i in J.items()),chunksize=4):
            if r:idx[r[0]]=r[1];n+=r[2]
    json.dump({'v':1,'deg':1,'tiles':idx,'source':'Overture Maps base/water: rivers and canals at least 50 m wide (OpenStreetMap, ODbL)'},open(out+'/index.json','w'),separators=(',',':'))
    print('tiles',len(idx),'KB',n//1024,round(time.time()-t0),'s')
