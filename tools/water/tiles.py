"""Cut lakes into 1-degree world-grid tiles: python3 tiles.py in.parquet out_dir [x0,y0,x1,y1]
Lakes no more than ~200 m across anywhere (gone after shrinking 100 m) are dropped; the rest are merged,
simplified to ~25 m and clipped to tiles. Tile file: gzip of zigzag varints, lon/lat in 1e-5 degrees:
polygons, then for each its rings, then for each ring its points (deltas). out_dir/index.json lists the tiles."""
import pyarrow.parquet as pq, shapely, numpy as np, sys, os, gzip, json, math, time
from shapely.geometry import box, Polygon, MultiPolygon
from shapely.ops import unary_union
from shapely.geometry.polygon import orient
t0=time.time();src,out=sys.argv[1],sys.argv[2]
CLIP=tuple(map(float,sys.argv[3].split(','))) if len(sys.argv)>3 else None
T=pq.read_table(src,columns=['geometry'])
geo=shapely.from_wkb(np.array(T.column('geometry').to_pylist(),dtype=object))
polys=[]
for g in geo:
    if g is None or g.geom_type not in('Polygon','MultiPolygon'):continue
    for p in getattr(g,'geoms',[g]):
        lat=p.centroid.y;kx=math.cos(math.radians(lat))
        d=100/111320
        sq=shapely.affinity.scale(p,xfact=kx,yfact=1,origin=(p.centroid.x,lat))
        if not sq.is_valid:sq=sq.buffer(0)
        if sq.buffer(-d).is_empty:continue
        sq=sq.simplify(25/111320,preserve_topology=True)
        g=shapely.make_valid(shapely.affinity.scale(sq,xfact=1/kx,yfact=1,origin=(p.centroid.x,lat)))
        polys.extend(q for q in getattr(g,'geoms',[g]) if q.geom_type=='Polygon' and not q.is_empty)
print('lakes kept',len(polys),'of',len(geo),round(time.time()-t0),'s',flush=True)
tree=shapely.STRtree(polys)
xs=[p.bounds for p in polys];
x0=math.floor(min(b[0] for b in xs));x1=math.floor(max(b[2] for b in xs));y0=math.floor(min(b[1] for b in xs));y1=math.floor(max(b[3] for b in xs))
os.makedirs(out+'/t',exist_ok=True);idx={}
def zz(v):return v*2 if v>=0 else -v*2-1
def vint(o,v):
    while True:
        b=v&127;v>>=7
        if v:o.append(b|128)
        else:o.append(b);return
Q=lambda v:int(round(v*1e5))
for x in range(x0,x1+1):
    for y in range(y0,y1+1):
        if CLIP and not(CLIP[0]<=x+.5<CLIP[2] and CLIP[1]<=y+.5<CLIP[3]):continue
        B=box(x,y,x+1,y+1);hits=[polys[i] for i in tree.query(B)]
        if not hits:continue
        g=shapely.make_valid(unary_union([h.intersection(B) for h in hits if h.intersects(B)]))
        P=[p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and not p.is_empty and p.area>1e-9]
        if not P:continue
        o=bytearray();vint(o,len(P));px=x*100000;py=y*100000
        for p in P:
            p=orient(p,1.0);rings=[p.exterior]+list(p.interiors);vint(o,len(rings))
            for r in rings:
                c=[(Q(a),Q(b)) for a,b in r.coords][:-1];vint(o,len(c))
                for a,b in c:vint(o,zz(a-px));vint(o,zz(b-py));px,py=a,b
        k=f'{x}_{y}';open(f'{out}/t/{k}.bin.gz','wb').write(gzip.compress(bytes(o),9,mtime=0));idx[k]=len(o)
json.dump({'v':1,'deg':1,'tiles':idx,'source':'Overture Maps 2026-11-18 base/water: lakes, reservoirs, ponds (OpenStreetMap, ODbL)'},open(out+'/index.json','w'),separators=(',',':'))
print('tiles',len(idx),'KB',round(sum(os.path.getsize(f'{out}/t/{k}.bin.gz') for k in idx)/1024),round(time.time()-t0),'s')
