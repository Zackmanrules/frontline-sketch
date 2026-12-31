"""Fetch Overture river and canal areas (polygons; most small rivers are only lines) for a box:
python3 rivers.py xmin,ymin,xmax,ymax out.parquet"""
import pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc, sys, time
from concurrent.futures import ThreadPoolExecutor
s3=fs.S3FileSystem(anonymous=True,region='us-west-2')
rel=sorted(x.path for x in s3.get_file_info(fs.FileSelector('overturemaps-us-west-2/release')))[-1]
BB=tuple(map(float,sys.argv[1].split(',')));out=sys.argv[2];KEEP=['river','canal','stream','human_made']
files=[f.path for f in s3.get_file_info(fs.FileSelector(rel+'/theme=base/type=water')) if f.size]
def scan(f):
    md=pq.ParquetFile(f,filesystem=s3).metadata;ix={md.schema.column(i).path:i for i in range(md.num_columns)};rgs=[]
    for r in range(md.num_row_groups):
        s={k:md.row_group(r).column(ix['bbox.'+k]).statistics for k in('xmin','xmax','ymin','ymax')}
        if s['xmin'].min>BB[2] or s['xmax'].max<BB[0] or s['ymin'].min>BB[3] or s['ymax'].max<BB[1]:continue
        rgs.append((f,r))
    return rgs
t=time.time()
with ThreadPoolExecutor(16) as ex:hits=[h for l in ex.map(scan,files) for h in l]
print(rel,'row groups',len(hits),round(time.time()-t),'s',flush=True)
def read(h):
    m=pq.ParquetFile(h[0],filesystem=s3);t=m.read_row_group(h[1],columns=['subtype','class','geometry','bbox'],use_threads=False);b=t.column('bbox').combine_chunks()
    g=lambda k:pc.struct_field(b,k)
    k=pc.and_(pc.and_(pc.less_equal(g('xmin'),BB[2]),pc.greater_equal(g('xmax'),BB[0])),pc.and_(pc.less_equal(g('ymin'),BB[3]),pc.greater_equal(g('ymax'),BB[1])))
    k=pc.and_(k,pc.is_in(t.column('subtype').combine_chunks(),value_set=pa.array(KEEP)))
    k=pc.and_(k,pc.and_(pc.greater(pc.subtract(g('xmax'),g('xmin')),.00045),pc.greater(pc.subtract(g('ymax'),g('ymin')),.00045))) # 50 m either way, at least
    t=t.filter(k).select(['subtype','class','geometry'])
    return t.filter(pa.array([x is not None and x[1] in(3,6) for x in t.column('geometry').to_pylist()],pa.bool_())) # areas only
with ThreadPoolExecutor(10) as ex:
    tabs=[];
    for i,x in enumerate(ex.map(read,hits)):
        if x.num_rows:tabs.append(x)
        if i%100==0:print(i,round(time.time()-t),'s',flush=True)
T=pa.concat_tables(tabs);pq.write_table(T,out);print('areas',T.num_rows,pc.value_counts(T.column('subtype')).to_pylist(),round(time.time()-t),'s')
