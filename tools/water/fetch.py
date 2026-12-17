"""Fetch Overture lakes, reservoirs and ponds (polygons) for a box: python3 fetch.py xmin,ymin,xmax,ymax out.parquet"""
import pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc, sys, time
from concurrent.futures import ThreadPoolExecutor
s3=fs.S3FileSystem(anonymous=True,region='us-west-2')
base='overturemaps-us-west-2/release/2026-11-18.0/theme=base/type=water/'
BB=tuple(map(float,sys.argv[1].split(',')));out=sys.argv[2]
KEEP=['lake','reservoir','pond','water']
files=[f.path for f in s3.get_file_info(fs.FileSelector(base))]
def stat_idx(md,name):
    for i in range(len(md.schema)):
        if md.schema.column(i).path==name:return i
def scan(f):
    m=pq.ParquetFile(f,filesystem=s3);md=m.metadata;ix={k:stat_idx(md,'bbox.'+k) for k in['xmin','xmax','ymin','ymax']};rgs=[]
    for r in range(md.num_row_groups):
        g=md.row_group(r);st={k:g.column(i).statistics for k,i in ix.items()}
        if st['xmin'].min>BB[2] or st['xmax'].max<BB[0] or st['ymin'].min>BB[3] or st['ymax'].max<BB[1]:continue
        rgs.append(r)
    return f,rgs
t=time.time()
with ThreadPoolExecutor(16) as ex:hits=[h for h in ex.map(scan,files) if h[1]]
print('row groups',sum(len(r) for f,r in hits),'in',len(hits),'files',round(time.time()-t),'s',flush=True)
def read(h):
    f,rgs=h;m=pq.ParquetFile(f,filesystem=s3);parts=[]
    for r in rgs:
        t=m.read_row_group(r,columns=['subtype','class','geometry','bbox']);b=t.column('bbox')
        mask=pc.and_(pc.and_(pc.less_equal(pc.struct_field(b,'xmin'),BB[2]),pc.greater_equal(pc.struct_field(b,'xmax'),BB[0])),
                     pc.and_(pc.less_equal(pc.struct_field(b,'ymin'),BB[3]),pc.greater_equal(pc.struct_field(b,'ymax'),BB[1])))
        mask=pc.and_(mask,pc.is_in(t.column('subtype'),value_set=pa.array(KEEP)))
        # big enough to matter: at least ~200 m across its box
        w=pc.subtract(pc.struct_field(b,'xmax'),pc.struct_field(b,'xmin'));hh=pc.subtract(pc.struct_field(b,'ymax'),pc.struct_field(b,'ymin'))
        mask=pc.and_(mask,pc.and_(pc.greater(w,.0022),pc.greater(hh,.0018)))
        parts.append(t.filter(mask).select(['subtype','class','geometry']))
    return pa.concat_tables(parts) if parts else None
with ThreadPoolExecutor(8) as ex:tabs=[x for x in ex.map(read,hits) if x is not None and x.num_rows]
T=pa.concat_tables(tabs);pq.write_table(T,out)
print('features',T.num_rows,pc.value_counts(T.column('subtype')).to_pylist(),round(time.time()-t),'s')
