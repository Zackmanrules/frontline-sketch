"""Built-up land for the terrain overlay, put into the terrain tiles' red channel (upper 4 bits trees, lower 4 bits this):
python urban.py WORK TILES   (WORK holds squares.json; needs rasterio, numpy, scipy, pillow)
From ESA WorldCover 2021: the share of each cell that is built up, averaged with its neighbours. Level n (1 to 15) stands
for 20 + 5n % or more; a cell only keeps a level if it is part of a patch of at least MIN_KM2 that reaches it, so at any
threshold single airports, malls and small towns mostly drop out and cities stay."""
import sys,os,json,numpy as np,rasterio
from concurrent.futures import ThreadPoolExecutor
from scipy.ndimage import label,convolve
from PIL import Image
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='4',GDAL_HTTP_RETRY_DELAY='1')
W,OUT=sys.argv[1:3];SQ=[tuple(q) for q in json.load(open(W+'/squares.json'))];N=250;MIN_KM2=10
def share(q):
    f=f'{W}/urban/{q[0]}_{q[1]}.npy'
    if os.path.exists(f):return q,np.load(f)
    lo,la=q;n=f"{'N' if la>=0 else 'S'}{abs(la):02d}{'E' if lo>=0 else 'W'}{abs(lo):03d}"
    try:
        with rasterio.open(f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{n}_Map.tif') as d:a=d.read(1,out_shape=(3000,3000))
    except rasterio.errors.RasterioIOError as e:
        if '404' not in str(e) and 'not exist' not in str(e):raise
        a=np.zeros((3000,3000),np.uint8) # open sea
    s=(a==50).reshape(N,12,N,12).mean((1,3)).astype(np.float32);np.save(f,s);return q,s
os.makedirs(W+'/urban',exist_ok=True)
with ThreadPoolExecutor(8) as ex:R=dict(ex.map(share,SQ))
print('read',len(R),flush=True)
for part in([q for q in SQ if q[0]<-20],[q for q in SQ if q[0]>=-20]): # each side of the Atlantic in one piece, so patches aren't cut at tile edges
    x0=min(q[0] for q in part);y1=max(q[1] for q in part)+3;w=(max(q[0] for q in part)+3-x0)//3*N;h=(y1-min(q[1] for q in part))//3*N
    G=np.zeros((h,w),np.float32);at=lambda q:((y1-q[1]-3)//3*N,(q[0]-x0)//3*N)
    for q in part:i,j=at(q);G[i:i+N,j:j+N]=R[q]
    G=convolve(G,np.array([[1,2,1],[2,4,2],[1,2,1]],np.float32)/16,mode='nearest')
    km=np.repeat((1.336**2*np.cos(np.radians(y1-(np.arange(h)+.5)*.012)))[:,None],w,1);V=np.zeros(G.shape,np.uint8)
    for n in range(1,16):
        L,c=label(G>=.2+.05*n,np.ones((3,3)));A=np.bincount(L.ravel(),km.ravel(),c+1);A[0]=0;V[A[L]>=MIN_KM2]=n
        if n==6:print('at 50%:',int((A>=MIN_KM2).sum()),'patches kept of',c,flush=True)
    for q in part:
        f=f'{OUT}/{q[0]}_{q[1]}.png';i,j=at(q)
        if not os.path.exists(f):
            if V[i:i+N,j:j+N].any():print('no tile for',q)
            continue
        a=np.array(Image.open(f).convert('RGB'));a[...,0]=(a[...,0]&240)|V[i:i+N,j:j+N];Image.fromarray(a).save(f,optimize=True)
