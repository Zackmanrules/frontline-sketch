"""Terrain overlay data: forest, marsh and local relief on a 0.012 degree grid, one 250 x 250 PNG per 3 x 3 degree square
(R: share of the cell under trees, G: share that is marsh, both 0-15 x 17; B: relief, metres / 4).
Sources: ESA WorldCover 2021 (CC BY 4.0) for trees and open marsh, OpenStreetMap wetlands via Overture Maps (ODbL) for
swamps, AWS Terrain Tiles for heights. Needs rasterio, numpy, pillow, pyarrow, shapely.
  python build.py wet WORK          fetch the wetlands (once)
  python build.py tiles WORK OUT    make the tiles; squares.json in WORK lists them as [lon, lat] of the south-west corner"""
import sys,os,json,io,math,time,urllib.request
from concurrent.futures import ThreadPoolExecutor,ProcessPoolExecutor
import numpy as np
W=sys.argv[2];SQ=[tuple(q) for q in json.load(open(W+'/squares.json'))];N=250;S=6 # S: samples a cell, each way, for heights and wetlands
WET_MIN=.01 # a wetland smaller than this (degrees, either way) is left out: about 1 km

def wet():
    import pyarrow.fs as fs,pyarrow.parquet as pq,pyarrow.compute as pc,pickle
    s3=fs.S3FileSystem(anonymous=True,region='us-west-2')
    rel=sorted(x.path for x in s3.get_file_info(fs.FileSelector('overturemaps-us-west-2/release')))[-1]
    files=[f.path for f in s3.get_file_info(fs.FileSelector(rel+'/theme=base/type=land')) if f.size]
    inside=lambda a:any(q[0]<a[2] and q[0]+3>a[0] and q[1]<a[3] and q[1]+3>a[1] for q in SQ)
    jobs=[]
    def groups(p):
        m=pq.ParquetFile(p,filesystem=s3).metadata;ix={m.schema.column(i).path:i for i in range(m.num_columns)};o=[]
        for g in range(m.num_row_groups):
            st=lambda c:m.row_group(g).column(ix[c]).statistics
            su=st('subtype')
            if inside((st('bbox.xmin').min,st('bbox.ymin').min,st('bbox.xmax').max,st('bbox.ymax').max)) and not(su and su.has_min_max and(su.max<'wetland' or su.min>'wetland')):o.append(g)
        return[(p,o[i:i+4]) for i in range(0,len(o),4)]
    with ThreadPoolExecutor(16) as ex:
        for r in ex.map(groups,files):jobs+=r
    print(len(jobs),'reads',flush=True);out=[];t0=time.time()
    def read(j):
        f=pq.ParquetFile(j[0],filesystem=s3);t=f.read_row_groups(j[1],columns=['subtype','bbox'],use_threads=False)
        b=pc.struct_field;bb=t['bbox'].combine_chunks();x0,y0,x1,y1=[pc.struct_field(bb,k).to_numpy(zero_copy_only=False) for k in('xmin','ymin','xmax','ymax')]
        k=(np.array(t['subtype'].to_pylist(),dtype=object)=='wetland')&((x1-x0>WET_MIN)|(y1-y0>WET_MIN))
        i=[n for n in np.nonzero(k)[0] if inside((x0[n],y0[n],x1[n],y1[n]))]
        if not i:return[]
        g=f.read_row_groups(j[1],columns=['geometry','source_tags'],use_threads=False).take(i)
        return[(a,dict(s or []).get('wetland')) for a,s in zip(g['geometry'].to_pylist(),g['source_tags'].to_pylist())]
    with ThreadPoolExecutor(14) as ex:
        for n,r in enumerate(ex.map(read,jobs)):
            out+=r
            if n%25==0:print(n,len(out),round(time.time()-t0),flush=True)
    pickle.dump(out,open(W+'/wet.pkl','wb'));print('done',len(out),round(time.time()-t0),flush=True)

def heights(lon,lat):
    """metres on the fine grid, one cell wider than the square all round"""
    from PIL import Image
    z=9;n=2**z*256;d=3/N/S;m=S*2
    xs=(lon-m*d+d*(np.arange(N*S+2*m)+.5)+180)/360*n;la=np.radians(lat+3+m*d-d*(np.arange(N*S+2*m)+.5))
    ys=(1-np.log(np.tan(la)+1/np.cos(la))/math.pi)/2*n;X=xs.astype(int);Y=ys.astype(int);x0,y0=X[0]//256,Y[0]//256
    A=np.zeros(((Y[-1]//256-y0+1)*256,(X[-1]//256-x0+1)*256),np.float32)
    def get(k):
        for a in range(4):
            try:
                r=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{k[0]}/{k[1]}.png',timeout=30).read()
                q=np.asarray(Image.open(io.BytesIO(r)).convert('RGB')).astype(np.float32);A[(k[1]-y0)*256:(k[1]-y0+1)*256,(k[0]-x0)*256:(k[0]-x0+1)*256]=q[:,:,0]*256+q[:,:,1]+q[:,:,2]/256-32768;return
            except Exception as e:err=e;time.sleep(1+a)
        raise err
    with ThreadPoolExecutor(8) as ex:list(ex.map(get,[(x,y) for x in range(x0,X[-1]//256+1) for y in range(y0,Y[-1]//256+1)]))
    P=np.pad(A,1,'edge');h,w=A.shape # 3 x 3 median: the source has single-pixel spikes of hundreds of metres along coasts
    A=np.median(np.stack([P[i:i+h,j:j+w] for i in range(3) for j in range(3)]),0)
    return np.maximum(A[np.ix_(Y-y0*256,X-x0*256)],0)

def tile(q):
    import rasterio,pickle,shapely
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from PIL import Image
    lon,lat=q;out=f'{sys.argv[3]}/{lon}_{lat}.png'
    if os.path.exists(out):return
    name=f"{'N' if lat>=0 else 'S'}{abs(lat):02d}{'E' if lon>=0 else 'W'}{abs(lon):03d}"
    url=f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{name}_Map.tif'
    for a in range(4):
        try:
            with rasterio.open('/vsicurl/'+url) as d:c=d.read(1,out_shape=(4500,4500));break
        except Exception as e:
            if '404' in str(e):print('no land cover',name,flush=True);return # all sea
            time.sleep(2);c=None
    if c is None:raise RuntimeError(name)
    box=lambda a:a.reshape(N,a.shape[0]//N,N,a.shape[1]//N).mean((1,3))
    tree,esa=box((c==10)*1.),box(((c==90)|(c==95))*1.)
    g=[a for a,b in pickle.load(open(W+'/wet/%d_%d.pkl'%q,'rb'))]
    F=N*S;osm=box(rasterize([(shapely.from_wkb(a),1) for a in g],out_shape=(F,F),transform=from_origin(lon,lat+3,3/F,3/F),dtype='uint8').astype(float)*(c[::3,::3]!=80)) if g else 0
    marsh=np.maximum(esa,osm)
    H=heights(lon,lat);M=N+4;hi=H.reshape(M,S,M,S).max((1,3));lo=H.reshape(M,S,M,S).min((1,3)) # relief: highest less lowest over the cell and its neighbours
    win=lambda a,f:f(np.stack([a[1+i:M-3+i,1+j:M-3+j] for i in range(3) for j in range(3)]),0)
    rel=win(hi,np.max)-win(lo,np.min)
    Image.fromarray(np.dstack([np.round(tree*15)*17,np.round(marsh*15)*17,np.clip(rel/4,0,255)//4*4]).astype(np.uint8)).save(out,optimize=True)

if __name__=='__main__':
    if sys.argv[1]=='wet':wet()
    else:
        import pickle,shapely
        G=pickle.load(open(W+'/wet.pkl','rb'));os.makedirs(W+'/wet',exist_ok=True);os.makedirs(sys.argv[3],exist_ok=True)
        B={q:[] for q in SQ}
        for g in G:
            b=shapely.bounds(shapely.from_wkb(g[0]))
            for x in range(int(b[0]//3)*3,int(b[2]//3)*3+1,3):
                for y in range(int(b[1]//3)*3,int(b[3]//3)*3+1,3):
                    if(x,y)in B:B[(x,y)].append(g)
        for q in SQ:pickle.dump(B[q],open(W+'/wet/%d_%d.pkl'%q,'wb'))
        del G,B;t0=time.time()
        with ProcessPoolExecutor(6) as ex:
            for n,_ in enumerate(ex.map(tile,SQ)):
                if n%20==0:print(n,round(time.time()-t0),flush=True)
        have=sorted(f[:-4] for f in os.listdir(sys.argv[3]) if f.endswith('.png'));json.dump(have,open(sys.argv[3]+'/index.json','w'),separators=(',',':'))
        print('done',round(time.time()-t0))
