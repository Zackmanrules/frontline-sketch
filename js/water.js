/* ---------- water: lakes, reservoirs and ponds (anything narrower than ~200 m is left out) ----------
   water/index.json lists 1-degree tiles; each holds that tile's lakes as polygons (lon/lat). Built from Overture Maps
   (OpenStreetMap, ODbL). Units can't stand on water, orders cross it only by a bridge (a road over it), and no part
   of a front over water can be held as a sector. */
let WIDX=null,widxP=null;const wtiles=new Map(),wdata=new Map();
function waterIndex(){return widxP||(widxP=fetch('water/index.json?v='+BUILD).then(r=>{if(!r.ok)throw new Error('no water index');return r.json()}).then(j=>WIDX=j).catch(e=>{widxP=null;throw e}))}
function loadWater(k){
  if(wtiles.has(k))return wtiles.get(k);
  const p=!WIDX.tiles[k]?Promise.resolve(wdata.set(k,[])):fetch(`water/t/${k}.bin.gz`).then(r=>{if(!r.ok)throw new Error('water tile '+k);return gunzip(r)}).then(B=>{
    wdata.set(k,readPolys(B,k))}).catch(e=>{wtiles.delete(k);throw e});
  wtiles.set(k,p);return p;
}
// a tile's polygons, lon/lat
function readPolys(B,k){
    let i=0;const v=()=>{let r=0,s=1,b;do{b=B[i++];r+=(b&127)*s;s*=128}while(b&128);return r},z=()=>{const u=v();return u%2?-(u+1)/2:u/2};
    const[tx,ty]=k.split('_').map(Number);let px=tx*1e5,py=ty*1e5;const polys=[];
    for(let n=v();n--;){const rings=[];let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(let m=v();m--;){const c=v(),R=new Float64Array(2*c);for(let j=0;j<c;j++){px+=z();py+=z();const x=px/1e5,y=py/1e5;R[2*j]=x;R[2*j+1]=y;
          if(!rings.length){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}rings.push(R)}
      polys.push({x0,y0,x1,y1,rings})}
    return polys;
}
// load the lakes in a lon/lat box (skipped when the box is huge)
async function ensureWater(x0,y0,x1,y1){
  const M=[];for(let x=Math.floor(x0/3)*3;x<=x1;x+=3)for(let y=Math.floor(y0/3)*3;y<=y1;y+=3)M.push(tvTile(x,y).p); // the mountains too
  if(M.length<60)await Promise.all(M);
  await waterIndex();const ks=[];
  for(let x=Math.floor(x0);x<=Math.floor(x1);x++)for(let y=Math.floor(y0);y<=Math.floor(y1);y++)ks.push(x+'_'+y);
  if(ks.length>400)return;
  await Promise.all(ks.map(k=>loadWater(k).catch(()=>null)));
}
const ensureWaterLL=(pts,m=.05)=>{const la=pts.map(p=>p[0]),lo=pts.map(p=>p[1]);return ensureWater(Math.min(...lo)-m,Math.min(...la)-m,Math.max(...lo)+m,Math.max(...la)+m)};
// is this spot on a lake? (false where the lakes aren't loaded yet)
function wetAt(lat,lon){
  const P=wdata.get(Math.floor(lon)+'_'+Math.floor(lat));if(!P)return false;
  for(const p of P){if(lon<p.x0||lon>p.x1||lat<p.y0||lat>p.y1)continue;let inside=false;
    for(const R of p.rings)for(let i=0,j=R.length-2;i<R.length;j=i,i+=2){const yi=R[i+1],yj=R[j+1];
      if((yi>lat)!==(yj>lat)&&lon<(R[j]-R[i])*(lat-yi)/(yj-yi)+R[i])inside=!inside}
    if(inside)return true}
  return false;
}
const wetLL=q=>wetAt(q[0],q[1]);
/* mountains (js/terrain.js) are closed ground just as water is: units can't stand there and only roads lead through,
   except for mountain troops (u.mtn), who go anywhere on them. u: the unit asking, if there is one */
const mtLL=(q,u)=>!(u&&u.mtn)&&mountAt(q[0],q[1]),shutLL=(q,u)=>wetLL(q)||mtLL(q,u),shutWhy=(q,u)=>wetLL(q)?'water':mtLL(q,u)?'mountains':null;
// does the straight line from W to `to` (mercator) lead into mountains? One that starts in them may get out
function mountWay(W,to,u){
  if(u&&u.mtn)return false;
  const n=Math.max(1,Math.ceil(len(sub(to,W))/kAt(W)/200));let out=!mtLL(fromW(W));
  for(let i=1;i<=n;i++){const m=mtLL(fromW(add(W,sub(to,W),i/n)));if(!m)out=true;else if(out||i===n)return true}return false}
/* steep ground: slope (%) from the terrain tiles at zoom 11 (about 60 m a pixel), worked out once per tile. Off-road,
   units don't climb ground steeper than MAX_SLOPE; on a road they go anywhere the road does. */
const SLOPE_Z=11,slopeReady=new Map(),slopeWait=new Map();
const slopeKey=(x,y)=>x+'/'+y,lonPx=lon=>(lon+180)/360*2**SLOPE_Z*256,latPx=lat=>{const r=lat*D2R;return(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*2**SLOPE_Z*256};
const pxLat=py=>Math.atan(Math.sinh(Math.PI*(1-2*py/(2**SLOPE_Z*256))))/D2R,pxLon=px=>px/(2**SLOPE_Z*256)*360-180;
function slopeTile(x,y){
  const k=slopeKey(x,y);if(slopeReady.has(k))return Promise.resolve(slopeReady.get(k));if(slopeWait.has(k))return slopeWait.get(k);
  const t=elevTile(SLOPE_Z,x,y).then(d=>{const h=new Float32Array(65536);for(let i=0;i<65536;i++)h[i]=d[i*4]*256+d[i*4+1]+d[i*4+2]/256-32768;
    const m=2*Math.PI*6378137/(256*2**SLOPE_Z)*Math.cos(pxLat(y*256+128)*D2R),S=new Uint8Array(65536); // metres a pixel here
    for(let r=0;r<256;r++)for(let c=0;c<256;c++){const c0=Math.max(0,c-1),c1=Math.min(255,c+1),r0=Math.max(0,r-1),r1=Math.min(255,r+1);
      const gx=(h[r*256+c1]-h[r*256+c0])/((c1-c0)*m),gy=(h[r1*256+c]-h[r0*256+c])/((r1-r0)*m);S[r*256+c]=Math.min(255,Math.round(100*Math.hypot(gx,gy)))}
    return S},()=>null).then(S=>{slopeWait.delete(k);slopeReady.set(k,S);if(slopeReady.size>400)slopeReady.delete(slopeReady.keys().next().value);return S});
  slopeWait.set(k,t);return t;
}
// load the slope tiles over a box, or for the points given (each with its neighbours); gives up on very big areas
function ensureSlope(x0,y0,x1,y1){const a=Math.floor(lonPx(x0)/256),b=Math.floor(lonPx(x1)/256),c=Math.floor(latPx(y1)/256),d=Math.floor(latPx(y0)/256);
  if((b-a+1)*(d-c+1)>300)return Promise.resolve();const P=[];for(let x=a;x<=b;x++)for(let y=c;y<=d;y++)P.push(slopeTile(x,y));return Promise.all(P)}
function ensureSlopePts(pts){const K=new Map();for(const q of pts){const x=Math.floor(lonPx(q[1])/256),y=Math.floor(latPx(q[0])/256);K.set(slopeKey(x,y),[x,y])}
  return K.size>300?Promise.resolve():Promise.all([...K.values()].map(([x,y])=>slopeTile(x,y)))}
// the slope (%) at [lat,lon]; 0 where the tile isn't loaded or has no data
const slopeLL=q=>{const px=lonPx(q[1]),py=latPx(q[0]),S=slopeReady.get(slopeKey(Math.floor(px/256),Math.floor(py/256)));return S?S[(Math.floor(py)&255)*256+(Math.floor(px)&255)]:0};
const steepLL=q=>slopeLL(q)>MAX_SLOPE;
// does the straight line a->b cross water or mountains (out: bar those it starts in)? (checked about every 60 m; skip the first `spare0` metres, e.g. from a
// spot on the shore, and the last `spare`, e.g. a bridge it lands on)
function wetLine(a,b,spare=0,spare0=0,out=false,mtn=false){
  const d=Math.hypot((b[1]-a[1])*MLAT*Math.cos(a[0]*D2M),(b[0]-a[0])*MLAT),n=Math.ceil(d/60);
  for(let i=0;i<=n;i++){const t=i/Math.max(1,n);if(d*(1-t)<spare)break;if(d*t<spare0)continue;const la=a[0]+(b[0]-a[0])*t,lo=a[1]+(b[1]-a[1])*t;if(wetAt(la,lo))return true;if(mtn)continue;if(!mountAt(la,lo))out=false;else if(!out)return true}
  return false;
}
map.on('moveend',()=>{if(map.getZoom()>=7){const b=map.getBounds().pad(.2);ensureWater(b.getWest(),b.getSouth(),b.getEast(),b.getNorth()).catch(()=>{})}});
/* a way over land from A to B ([lat,lon]): a grid over the box round them, water cells blocked except where a road
   crosses (a bridge); A* over it, then pulled straight wherever the line of sight is clear. Null if there's none. */
async function landPath(A,B,side,mtn){
  const lat0=(A[0]+B[0])/2,kx=MLAT*Math.cos(lat0*D2M),dist=Math.hypot((B[1]-A[1])*kx,(B[0]-A[0])*MLAT);
  await roadIndex().catch(()=>{});
  for(let m=Math.max(4000,dist*.4),tries=0;tries<3;tries++,m*=2.5){
    const x0=Math.min(A[1],B[1])-m/kx,x1=Math.max(A[1],B[1])+m/kx,y0=Math.min(A[0],B[0])-m/MLAT,y1=Math.max(A[0],B[0])+m/MLAT;
    const c=Math.max(60,Math.max((x1-x0)*kx,(y1-y0)*MLAT)/600),W=Math.ceil((x1-x0)*kx/c),H=Math.ceil((y1-y0)*MLAT/c);
    await Promise.all([ensureWater(x0,y0,x1,y1),ensureSlope(x0,y0,x1,y1)]);
    if(RIDX)await Promise.all(tilesIn(x1-x0>3?'c':'d',x0,y0,x1,y1).map(k=>loadTile(x1-x0>3?'c':'d',k).catch(()=>null)));
    const G=new Uint8Array(W*H),cx=lon=>(lon-x0)*kx/c,cy=lat=>(lat-y0)*MLAT/c;
    // water: scanline fill of each lake, a cell counting as wet where the lake covers any of its row's middle line
    for(let tx=Math.floor(x0);tx<=Math.floor(x1);tx++)for(let ty=Math.floor(y0);ty<=Math.floor(y1);ty++)for(const p of wdata.get(tx+'_'+ty)||[]){
      if(p.x1<x0||p.x0>x1||p.y1<y0||p.y0>y1)continue;
      const r0=Math.max(0,Math.floor(cy(p.y0)-.5)),r1=Math.min(H-1,Math.ceil(cy(p.y1)));if(r1<r0)continue;
      const rows=Array.from({length:r1-r0+1},()=>[]);
      for(const R of p.rings)for(let i=0,j=R.length-2;i<R.length;j=i,i+=2){
        const ya=cy(R[j+1]),yb=cy(R[i+1]);if(ya===yb)continue;
        const lo=Math.max(r0,Math.ceil(Math.min(ya,yb)-.5)),hi=Math.min(r1,Math.floor(Math.max(ya,yb)-.5-1e-9));
        for(let r=lo;r<=hi;r++){const y=r+.5,t=(y-ya)/(yb-ya);rows[r-r0].push(cx(R[j])+(cx(R[i])-cx(R[j]))*t)}}
      for(let r=r0;r<=r1;r++){const X=rows[r-r0];if(X.length<2)continue;X.sort((a,b)=>a-b);
        for(let k=0;k+1<X.length;k+=2){const a=Math.max(0,Math.floor(X[k])),b=Math.min(W-1,Math.floor(X[k+1]));for(let q=a;q<=b;q++)G[r*W+q]=1}}
    }
    // steep ground (3): a cell where at least a third of the slope pixels in it are too steep
    {const SP=new Uint16Array(W*H),ST=new Uint16Array(W*H),px0=Math.floor(lonPx(x0)),px1=Math.ceil(lonPx(x1)),py0=Math.floor(latPx(y1)),py1=Math.ceil(latPx(y0));
      if(!mtn&&(px1-px0)*(py1-py0)<2.5e7){const colX=new Int32Array(px1-px0+1);for(let i=px0;i<=px1;i++)colX[i-px0]=Math.floor(cx(pxLon(i+.5)));
        for(let py=py0;py<=py1;py++){const Y=Math.floor(cy(pxLat(py+.5)));if(Y<0||Y>=H)continue;
          for(let px=px0;px<=px1;px++){const X=colX[px-px0];if(X<0||X>=W)continue;const S=slopeReady.get(slopeKey(Math.floor(px/256),Math.floor(py/256)));if(!S)continue;
            const q=Y*W+X;SP[q]++;if(S[(py&255)*256+(px&255)]>MAX_SLOPE)ST[q]++}}
        for(let q=0;q<W*H;q++)if(!G[q]&&ST[q]&&ST[q]*3>=SP[q])G[q]=3}}
    // mountains: the same (they come in cells of over 1 km, so a look every 250 m will do)
    if(!mtn){const B=Math.max(1,Math.floor(250/c));for(let y=0;y<H;y+=B)for(let x=0;x<W;x+=B)if(mountAt(y0+(y+B/2)*c/MLAT,x0+(x+B/2)*c/kx))
      for(let j=y;j<Math.min(H,y+B);j++)for(let i=x;i<Math.min(W,x+B);i++)if(!G[j*W+i])G[j*W+i]=3}
    // side: ground not held by that side (5) is closed too, bar the last 1.5 km to B (a front sits on the edge of it)
    // and the first 300 m from A; nothing opens it again
    if(side){const mine=heldTest(side),near=(lat,lon,P,r)=>Math.hypot((lon-P[1])*kx,(lat-P[0])*MLAT)<r;
      for(let y=0;y<H;y++){const lat=y0+(y+.5)*c/MLAT;for(let x=0;x<W;x++){const lon=x0+(x+.5)*c/kx;
        if(!near(lat,lon,B,1500)&&!near(lat,lon,A,300)&&!mine(lon,lat))G[y*W+x]=5}}}
    const blk=v=>v===1||v===3||v===5,onRoad=v=>v===2||v===4;
    // bridges: roads open the water cells they run over (2), and the steep cells (4)
    // open the water cells on a line, stepping only side to side or up and down (so no water corner gets in the way)
    const openLine=(ax,ay,bx,by)=>{const n=Math.ceil(Math.hypot(bx-ax,by-ay)*3);let px=-1,py=-1;
      const mk=(x,y)=>{if(x>=0&&y>=0&&x<W&&y<H){const q=y*W+x;if(G[q]===1)G[q]=2;else if(G[q]===3)G[q]=4}};
      for(let s=0;s<=n;s++){const x=Math.floor(ax+(bx-ax)*s/Math.max(1,n)),y=Math.floor(ay+(by-ay)*s/Math.max(1,n));
        if(px>=0&&x!==px&&y!==py)mk(x,py);mk(x,y);px=x;py=y}};
    const seen=new Set();
    for(let i=Math.floor(x0/RCELL);i<=Math.floor(x1/RCELL);i++)for(let j=Math.floor(y0/RCELL);j<=Math.floor(y1/RCELL);j++)for(const ei of RG.grid.get(i+','+j)||[]){
      if(seen.has(ei))continue;seen.add(ei);const g=RG.E[ei].g;
      for(let k=2;k<g.length;k+=2)openLine(cx(g[k-2]),cy(g[k-1]),cx(g[k]),cy(g[k+1]));
      // a road that stops on the water (it carries on as a smaller road we don't have): the bridge runs on to the
      // nearest shore within 300 m
      for(const nd of[RG.E[ei].a,RG.E[ei].b]){if(RG.adj[nd].length!==1)continue;
        const ex=Math.floor(cx(RG.X[nd])),ey=Math.floor(cy(RG.Y[nd]));if(ex<0||ey<0||ex>=W||ey>=H||!(G[ey*W+ex]===1||G[ey*W+ex]===2))continue;
        const rr=Math.ceil(300/c);let best=null,bd=Infinity;
        for(let dy=-rr;dy<=rr;dy++)for(let dx=-rr;dx<=rr;dx++){const X=ex+dx,Y=ey+dy,d=dx*dx+dy*dy;if(X<0||Y<0||X>=W||Y>=H||d>rr*rr||d>=bd||G[Y*W+X]===1||G[Y*W+X]===2)continue;bd=d;best=[X,Y]}
        if(best)openLine(ex+.5,ey+.5,best[0]+.5,best[1]+.5)}
    }
    const cell=q=>{const x=Math.min(W-1,Math.max(0,Math.floor(cx(q[1])))),y=Math.min(H-1,Math.max(0,Math.floor(cy(q[0]))));return y*W+x};
    // ends on water (a shore point): the nearest open cell
    const open=s=>{if(!blk(G[s]))return s;const Q=[s],v=new Uint8Array(W*H);v[s]=1;
      for(let h=0;h<Q.length&&h<5000;h++){const p=Q[h],x=p%W,y=(p-x)/W;for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const q=Y*W+X;if(v[q])continue;if(!blk(G[q]))return q;v[q]=1;Q.push(q)}}
      return -1};
    const s=open(cell(A)),t=open(cell(B));if(s<0||t<0)continue;
    // A* (8 neighbours; no cutting a water corner unless both cells are on the road)
    const gS=new Float64Array(W*H).fill(Infinity),from=new Int32Array(W*H).fill(-1),done=new Uint8Array(W*H),tx_=t%W,ty_=(t-tx_)/W;
    const hq=[],hf=[],push=(n,f)=>{let i=hq.length;hq.push(n);hf.push(f);while(i){const p=(i-1)>>1;if(hf[p]<=f)break;hq[i]=hq[p];hf[i]=hf[p];i=p}hq[i]=n;hf[i]=f},
      pop=()=>{const top=hq[0],ln=hq.pop(),lf=hf.pop();if(hq.length){let i=0;for(;;){let l=2*i+1;if(l>=hq.length)break;if(l+1<hq.length&&hf[l+1]<hf[l])l++;if(hf[l]>=lf)break;hq[i]=hq[l];hf[i]=hf[l];i=l}hq[i]=ln;hf[i]=lf}return top},
      hh=n=>{const x=n%W,y=(n-x)/W,dx=Math.abs(x-tx_),dy=Math.abs(y-ty_);return Math.max(dx,dy)+.4142*Math.min(dx,dy)};
    gS[s]=0;push(s,hh(s));let found=false;
    while(hq.length){const n=pop();if(done[n])continue;done[n]=1;if(n===t){found=true;break}
      const x=n%W,y=(n-x)/W;
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){if(!dx&&!dy)continue;const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const q=Y*W+X;
        if(blk(G[q])||done[q])continue;
        if(dx&&dy&&(blk(G[y*W+X])||blk(G[Y*W+x]))&&!(onRoad(G[n])&&onRoad(G[q])))continue;
        const ng=gS[n]+(dx&&dy?1.4142:1);if(ng<gS[q]){gS[q]=ng;from[q]=n;push(q,ng+hh(q))}}}
    if(!found)continue;
    const P=[];for(let n=t;n>=0;n=from[n])P.push(n);P.reverse();
    // pull it straight: from each corner to the furthest cell it can see over open ground
    const xy=n=>[n%W+.5,Math.floor(n/W)+.5],sees=(a,b)=>{const[ax,ay]=xy(a),[bx,by]=xy(b),k=Math.ceil(Math.hypot(bx-ax,by-ay)*3);
      for(let i=1;i<k;i++){const x=Math.floor(ax+(bx-ax)*i/k),y=Math.floor(ay+(by-ay)*i/k);if(blk(G[y*W+x]))return false}return true};
    const K=[0];for(let i=0;i<P.length-1;){let j=i+1;while(j+1<P.length&&sees(P[i],P[j+1]))j++;K.push(j);i=j}
    const ll=n=>{const[x,y]=xy(n);return[y0+y*c/MLAT,x0+x*c/kx]};
    const out=K.map(i=>ll(P[i]));out[0]=A.slice();if(!blk(G[t]))out[out.length-1]=B.slice();
    return{pts:out,bridge:P.some(n=>G[n]===2),pass:P.some(n=>G[n]===4)};
  }
  return null;
}
/* an order drawn across water: each crossing is replanned over land, by a bridge or round the end of the lake, whichever
   is shorter, from a little before the water (up to ~12 km back on the drawn line) to a little after; one that can't be
   got round stops at the shore. The unit keeps to land and is pulled straight wherever it can see clear ground. */
async function routeOrderOverWater(ptsLL,u){
  const mtn=!!(u&&u.mtn);
  await ensureWaterLL(ptsLL);
  // sample the drawn line about every 80 m, marking where it's over water
  const S=[];
  for(let i=0;i<ptsLL.length;i++){const a=ptsLL[i];if(!i){S.push(a);continue}const p=ptsLL[i-1],d=Math.hypot((a[1]-p[1])*MLAT*Math.cos(a[0]*D2M),(a[0]-p[0])*MLAT),n=Math.max(1,Math.ceil(d/80));
    for(let j=1;j<=n;j++)S.push([p[0]+(a[0]-p[0])*j/n,p[1]+(a[1]-p[1])*j/n])}
  await ensureSlopePts(S).catch(()=>{});
  // in the way: water (1), mountains (4), or steep ground (3) at two samples running or more (a lone steep pixel is a bank or a cutting)
  const kind=S.map(q=>wetLL(q)?1:mtn?0:mtLL(q)?4:steepLL(q)?3:0);
  for(let i=0;i<kind.length;i++)if(kind[i]===3&&kind[i-1]!==3&&kind[i+1]!==3)kind[i]=0;
  const wet=kind.map(Boolean);
  if(!wet.some(Boolean))return{pts:ptsLL,bridges:0};
  // the crossings: runs of water, those under ~2.4 km apart (a cove, then the lake) taken as one; [first wet, first dry after]
  const X=[];for(let i=0;i<S.length;){if(!wet[i]){i++;continue}let j=i;
    for(;;){while(j<S.length&&wet[j])j++;let g=j;while(g<S.length&&g-j<30&&!wet[g])g++;if(g<S.length&&wet[g]&&g-j<30)j=g;else break}
    X.push([i,j]);i=j}
  const out=[S[0]],take=(from,to)=>{for(let k=from;k<=to;k++)out.push(S[k])};
  let a=0,bridges=0,round=0,steep=0,water=0,mount=0,pass=0;const what=()=>({steep,water,mount,pass}),note=c=>{const K=new Set(kind.slice(X[c][0],Math.min(X[c][1],S.length)));if(K.has(1))water++;if(K.has(3))steep++;if(K.has(4))mount++};
  for(let c=0;c<X.length;c++){
    const[i,j]=X[c];
    note(c);
    if(j>=S.length){take(a+1,i-1);return{pts:out,stopped:'ends',end:['','on water','','on steep ground','in the mountains'][kind[S.length-1]],bridges,round,...what()}}
    // a stretch of the drawn line round this crossing; later crossings close behind it are taken in too
    let e=c;while(e+1<X.length&&X[e+1][0]-X[e][1]<150&&X[e+1][1]<S.length)note(++e);
    let q=Math.min(e+1<X.length?X[e+1][0]-1:S.length-1,X[e][1]+150);while(q>X[e][1]&&wet[q])q--;
    const p=Math.max(a,i-1-150);
    const r=await landPath(S[p],S[q],undefined,mtn);
    if(!r){take(a+1,i-1);return{pts:out,stopped:'nobridge',bridges,round,...what()}}
    take(a+1,p);out.push(...r.pts.slice(1));a=q;c=e;
    if(r.bridge)bridges++;else round++;if(r.pass&&mount)pass++;
  }
  take(a+1,S.length-1);
  return{pts:out,bridges,round,...what()};
}
// what an order had to get round: 'water', 'mountains', 'steep ground', or more than one
const inWay=r=>[r.water&&'water',r.mount&&'mountains',r.steep&&!r.mount&&'steep ground'].filter(Boolean).join(' and ')||'water',noWay=r=>r.water?'bridge':'road';
// how it got past them
const wayMsg=r=>r.bridges||r.pass?`Order ${[r.bridges&&`crosses the water by ${r.bridges>1?r.bridges+' bridges':'a bridge'}`,r.pass&&'takes a road through the mountains'].filter(Boolean).join(' and ')}.`:`Order goes round the ${inWay(r)}.`;
// the point at arc position s along P (binary search: fronts can be thousands of points long)
function arcPoint(P,arc,s){let lo=1,hi=P.length-1;while(lo<hi){const m=(lo+hi)>>1;if(arc[m]<s)lo=m+1;else hi=m}
  const t=Math.max(0,Math.min(1,(s-arc[lo-1])/((arc[lo]-arc[lo-1])||1)));return L.point(P[lo-1].x+(P[lo].x-P[lo-1].x)*t,P[lo-1].y+(P[lo].y-P[lo-1].y)*t)}
/* sectors: where the front runs over water, as stretches of its arc [a,b] (layer px), near arc position s */
function wetStretches(P,arc,s0,s1,u){
  const tot=arc[arc.length-1],mpp=mppAt(P[0]),step=Math.max(.5,120/mpp),out=[];let run=null;
  for(let s=Math.max(0,s0);s<=Math.min(tot,s1);s+=step){const w=shutLL(toLL(arcPoint(P,arc,s)),u);
    if(w&&!run)run=[s,s];else if(w)run[1]=s;else if(run){out.push(run);run=null}}
  if(run)out.push(run);return out.filter(([a,b])=>(b-a+step)*mpp>=WET_MIN);
}
const WET_MIN=500; // metres of water along a front before it splits the front for sectors
// the whole stretch of water the front crosses at s (up to 150 km each way), or null on land
function wetRunAt(P,arc,s,u){
  const mpp=mppAt(P[0]),step=Math.max(.5,120/mpp),tot=arc[arc.length-1],w=x=>shutLL(toLL(arcPoint(P,arc,x)),u);
  if(!w(s))return null;let a=s,b=s;const lim=150000/mpp;
  while(a-step>=0&&s-a<lim&&w(a-step))a-=step;while(b+step<=tot&&b-s<lim&&w(b+step))b+=step;
  return(b-a+step)*mpp<WET_MIN?null:[a,b]; // a front over less than WET_MIN of water can be held across it
}

