import pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc, sys, time, json
from concurrent.futures import ThreadPoolExecutor
s3=fs.S3FileSystem(anonymous=True,region='us-west-2')
base='overturemaps-us-west-2/release/2026-11-18.0/theme=transportation/type=segment/'
BB=tuple(map(float,sys.argv[1].split(',')))  # xmin,ymin,xmax,ymax
out=sys.argv[2]
files=[f.path for f in s3.get_file_info(fs.FileSelector(base))]
def stat_idx(md,name):
    sch=md.schema
    for i in range(len(sch)):
        if sch.column(i).path==name:return i
def scan(f):
    m=pq.ParquetFile(f,filesystem=s3);md=m.metadata
    ix={k:stat_idx(md,'bbox.'+k) for k in['xmin','xmax','ymin','ymax']}
    rgs=[]
    for r in range(md.num_row_groups):
        g=md.row_group(r);st={k:g.column(i).statistics for k,i in ix.items()}
        if st['xmin'].min>BB[2] or st['xmax'].max<BB[0] or st['ymin'].min>BB[3] or st['ymax'].max<BB[1]:continue
        rgs.append(r)
    return f,rgs
t=time.time()
with ThreadPoolExecutor(16) as ex:hits=[h for h in ex.map(scan,files) if h[1]]
print('row groups',sum(len(r) for f,r in hits),'in',len(hits),'files',round(time.time()-t),'s',flush=True)
CLS={'motorway','trunk','primary','secondary'}
def read(h):
    f,rgs=h;m=pq.ParquetFile(f,filesystem=s3);parts=[]
    for r in rgs:
        t=m.read_row_group(r,columns=['id','subtype','class','connectors','geometry','bbox'])
        b=t.column('bbox')
        mask=pc.and_(pc.and_(pc.less_equal(pc.struct_field(b,'xmin'),BB[2]),pc.greater_equal(pc.struct_field(b,'xmax'),BB[0])),
                     pc.and_(pc.less_equal(pc.struct_field(b,'ymin'),BB[3]),pc.greater_equal(pc.struct_field(b,'ymax'),BB[1])))
        mask=pc.and_(mask,pc.is_in(t.column('class'),value_set=pa.array(list(CLS))))
        mask=pc.and_(mask,pc.equal(t.column('subtype'),'road'))
        parts.append(t.filter(mask))
    return pa.concat_tables(parts) if parts else None
with ThreadPoolExecutor(8) as ex:tabs=[x for x in ex.map(read,hits) if x is not None and x.num_rows]
T=pa.concat_tables(tabs)
pq.write_table(T,out)
print('segments',T.num_rows,'classes',pc.value_counts(T.column('class')).to_pylist(),round(time.time()-t),'s')
