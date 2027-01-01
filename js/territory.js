/* ---------- territory: who holds the ground ---------- */
// Ground is owned, not drawn. Each side holds polygons in Web-Mercator metres (whole numbers), cut into square
// tiles so a change only reworks the few tiles it touches. Fronts are derived: wherever a side's ground ends,
// except along the theater's own edge (coast, borders) and tile seams, a front is drawn, teeth facing out.
// Ground between the two sides is no-man's land: the hatched gray zone.
const PC=window.polygonClipping,R_E=6378137,D2R=Math.PI/180;
const toW=g=>[Math.round(R_E*g[1]*D2R),Math.round(R_E*Math.log(Math.tan(Math.PI/4+Math.max(-85,Math.min(85,g[0]))*D2R/2)))];
const fromW=q=>[+((2*Math.atan(Math.exp(q[1]/R_E))-Math.PI/2)/D2R).toFixed(6),+(q[0]/R_E/D2R).toFixed(6)];
const kAt=q=>Math.cosh(q[1]/R_E); // mercator metres per metre on the ground
const other=s=>s==='blue'?'red':'blue';
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],len=a=>Math.hypot(a[0],a[1]),unit=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l]};
const rnd=q=>[Math.round(q[0]),Math.round(q[1])];
const dedupe=r=>r.filter((q,i)=>!i||q[0]!==r[i-1][0]||q[1]!==r[i-1][1]);
const close=r=>r.length&&(r[0][0]!==r[r.length-1][0]||r[0][1]!==r[r.length-1][1])?[...r,r[0]]:r;
const dSeg=(p,a,b)=>{const d=sub(b,a),l2=d[0]*d[0]+d[1]*d[1]||1,t=Math.max(0,Math.min(1,((p[0]-a[0])*d[0]+(p[1]-a[1])*d[1])/l2));return len(sub(p,add(a,d,t)))};
const ringA=r=>{let a=0;for(let i=1;i<r.length;i++)a+=r[i-1][0]*r[i][1]-r[i][0]*r[i-1][1];return a/2};
const inRing=(p,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
const inMP=(p,mp)=>mp.some(poly=>inRing(p,poly[0])&&!poly.slice(1).some(h=>inRing(p,h)));
/* tidy a clipper result: whole metres, no repeated points, no specks; a polygon whose outline collapses is dropped */
function cleanMP(mp){
  const out=[];
  for(const poly of mp){
    const ok=r=>r.length>=4&&Math.abs(ringA(r))>4,outer=close(dedupe(poly[0].map(rnd)));
    if(!ok(outer))continue;
    out.push([outer,...poly.slice(1).map(r=>close(dedupe(r.map(rnd)))).filter(ok)]);
  }
  return out;
}
/* run a clipper operation; null if it fails on a degenerate input (the caller then skips that change) */
const pcRaw=(op,...g)=>{try{return cleanMP(PC[op](...g))}catch(e){return null}};
// (polygons whose box doesn't reach the other side of the operation come through as they are, or drop out of an
// intersection: a small change to a lot of ground costs only the polygons it touches)
function pc(op,a,...rest){
  rest=rest.filter(x=>x&&x.length);a=a&&a.length?a:null;
  if(op==='intersection'||op==='difference'){
    const cut=op==='difference';if(!a)return[];if(!rest.length)return cut?a:[];
    const B=rest.map(bboxMP),near=[],far=[];
    for(const p of a)((cut?B.some(b=>boxesMeet(polyBox(p),b)):B.every(b=>boxesMeet(polyBox(p),b)))?near:far).push(p);
    if(!near.length)return cut?a:[];
    const nb=bboxMP(near),R=rest.map(m=>m.filter(p=>boxesMeet(polyBox(p),nb))).filter(m=>m.length||!cut);
    if(R.some(m=>!m.length))return[];if(!R.length)return a;
    const x=pcRaw(op,near,...R);return x&&(cut&&far.length?far.concat(x):x);
  }
  if(op==='union'&&a&&rest.length===1){
    const b=bboxMP(rest[0]),near=a.filter(p=>boxesMeet(polyBox(p),b));if(!near.length)return a.concat(rest[0]);
    if(near.length<a.length){const x=pcRaw(op,near,rest[0]);return x&&a.filter(p=>!boxesMeet(polyBox(p),b)).concat(x)}}
  const g=a?[a,...rest]:rest;return!g.length?[]:g.length===1?g[0]:pcRaw(op,...g); // union, xor
}
// a polygon's box, kept with it (polygons are never changed in place)
const boxKept=new WeakMap(),polyBox=p=>{let b=boxKept.get(p);if(!b){b=[Infinity,Infinity,-Infinity,-Infinity];
  for(const q of p[0]){if(q[0]<b[0])b[0]=q[0];if(q[1]<b[1])b[1]=q[1];if(q[0]>b[2])b[2]=q[0];if(q[1]>b[3])b[3]=q[1]}boxKept.set(p,b)}return b};
const boxesMeet=(a,b)=>a[0]<=b[2]+1&&a[2]>=b[0]-1&&a[1]<=b[3]+1&&a[3]>=b[1]-1;
let theaterId=null,TH=null;
let terr={blue:{},red:{}},marks={tags:[],splits:[]},claims={blue:[],red:[]};
// territory tiles changed since the scenario started: saves hold only these, on top of the scenario's own ground
let terrMod={blue:new Set(),red:new Set()};
function terrDiff(){const o={blue:{},red:{}};for(const sd of['blue','red'])for(const k of terrMod[sd])o[sd][k]=terr[sd][k]||0;return o}
function terrFromDiff(id,D){const b=SCENARIO_DATA[id],t={blue:structuredClone(b.blue),red:structuredClone(b.red)};terrMod={blue:new Set(),red:new Set()};
  for(const sd of['blue','red'])for(const[k,v]of Object.entries(D[sd]||{})){terrMod[sd].add(k);if(v)t[sd][k]=v;else delete t[sd][k]}return t}
// a whole territory from elsewhere (an old save, a file): note every tile that differs from the scenario's
function markAllMod(id){terrMod={blue:new Set(),red:new Set()};const b=SCENARIO_DATA[id];if(!b)return;
  for(const sd of['blue','red'])for(const k of new Set([...Object.keys(b[sd]),...Object.keys(terr[sd])]))if(JSON.stringify(b[sd][k]||0)!==JSON.stringify(terr[sd][k]||0))terrMod[sd].add(k)}
const groundDirty=new Set(['blue','red']); // sides whose ground changed since it was last drawn
const dirty=new Set(),edgeCache={blue:new Map(),red:new Map()};
function bboxMP(mp){const b=[Infinity,Infinity,-Infinity,-Infinity];for(const p of mp){const q=polyBox(p);if(q[0]<b[0])b[0]=q[0];if(q[1]<b[1])b[1]=q[1];if(q[2]>b[2])b[2]=q[2];if(q[3]>b[3])b[3]=q[3]}return b}
function keysIn(b){const T=TH.T,out=[];for(let i=Math.floor(b[0]/T);i<=Math.floor(b[2]/T);i++)for(let j=Math.floor(b[1]/T);j<=Math.floor(b[3]/T);j++)out.push(i+','+j);return out}
const keyAt=q=>Math.floor(q[0]/TH.T)+','+Math.floor(q[1]/TH.T);
const holds=(side,q)=>{const t=terr[side][keyAt(q)];return!!t&&inMP(q,t)};
function setTile(side,k,mp){if(mp.length)terr[side][k]=mp;else delete terr[side][k];dirty.add(k);groundDirty.add(side);terrMod[side].add(k);
  const[i,j]=k.split(',').map(Number);for(const n of[k,(i-1)+','+j,(i+1)+','+j,i+','+(j-1),i+','+(j+1)])edgeCache[side].delete(n)}
/* load a theater: its tiles, plus a grid of its edges (coast and borders) so fronts can skip them */
function useTheater(id){
  const d=SCENARIO_DATA[id];theaterId=id;
  const C=2000,grid=new Map(),T=d.T;
  for(const mp of Object.values(d.theater))for(const poly of mp)for(const r of poly)for(let i=1;i<r.length;i++){
    const a=r[i-1],b=r[i];if(seam(a,b,T))continue;
    for(let x=Math.floor(Math.min(a[0],b[0])/C);x<=Math.floor(Math.max(a[0],b[0])/C);x++)
      for(let y=Math.floor(Math.min(a[1],b[1])/C);y<=Math.floor(Math.max(a[1],b[1])/C);y++){const k=x+','+y;(grid.get(k)||grid.set(k,[]).get(k)).push([a,b])}
  }
  TH={T,tiles:d.theater,grid,C};setTV(); // (the urban threshold goes by map)
}
const seam=(a,b,T)=>(a[0]===b[0]&&a[0]%T===0)||(a[1]===b[1]&&a[1]%T===0);
function onCoast(a,b){const m=[(a[0]+b[0])/2,(a[1]+b[1])/2],s=TH.grid.get(Math.floor(m[0]/TH.C)+','+Math.floor(m[1]/TH.C));
  return!!s&&s.some(([c,d])=>dSeg(a,c,d)<2&&dSeg(b,c,d)<2)}
/* add ground to a side (clipped to the theater). take: may it take the other side's ground? */
function addTo(side,mp,take){
  const o=other(side),added=[];
  for(const k of keysIn(bboxMP(mp))){
    const th=TH.tiles[k];if(!th)continue;
    let piece=pc('intersection',mp,th);if(!piece||!piece.length)continue;
    if(!take&&terr[o][k]){piece=pc('difference',piece,terr[o][k]);if(!piece||!piece.length)continue}
    const u=terr[side][k]?pc('union',terr[side][k],piece):piece;if(!u)continue;
    if(take&&terr[o][k]){const d=pc('difference',terr[o][k],piece);if(!d)continue;setTile(o,k,d)}
    setTile(side,k,u);added.push(...piece);
  }
  if(added.length&&gains[o].length)gains[o]=pc('difference',gains[o],added)||gains[o];
  return added;
}
/* take ground away from a side (it becomes no-man's land); returns what it actually held there */
function removeFrom(side,mp){
  const took=[];
  for(const k of keysIn(bboxMP(mp))){
    const t=terr[side][k];if(!t)continue;
    const x=pc('intersection',t,mp);if(!x||!x.length)continue;
    const d=pc('difference',t,mp);if(!d)continue;
    setTile(side,k,d);took.push(...x);
  }
  return took;
}
/* ---------- fronts, derived from the ground ---------- */
function tileEdges(side,k){
  let e=edgeCache[side].get(k);if(e)return e;e=[];
  for(const poly of terr[side][k]||[])for(const r of poly)for(let i=1;i<r.length;i++){
    const a=r[i-1],b=r[i];
    if(seam(a,b,TH.T))e.push(...openSeam(side,a,b));else if(!onCoast(a,b))e.push([a,b]);
  }
  edgeCache[side].set(k,e);return e;
}
/* the parts of an edge along a tile seam that face no-man's land or the enemy (and not more of the
   same side's ground, or ground outside the theater) */
function openSeam(side,a,b){
  const d=sub(b,a),L=len(d);if(L<1)return[];
  const nx=d[1]/L,ny=-d[0]/L,ax=a[0]===b[0]?1:0,T=TH.T; // outward normal (ground is on the left); axis along the edge
  const probe=t=>{const q=[a[0]+d[0]*t+nx,a[1]+d[1]*t+ny],nk=Math.floor(q[0]/T)+','+Math.floor(q[1]/T),th=TH.tiles[nk];
    return!!th&&inMP(q,th)&&!inMP(q,terr[side][nk]||[])};
  // where the neighbour's ground meets the seam, the edge may change from shut to open
  const c=a[1-ax],ts=[0,1],lo=Math.min(a[ax],b[ax]),hi=Math.max(a[ax],b[ax]);
  const q0=[a[0]+nx*2,a[1]+ny*2],nk=Math.floor(q0[0]/T)+','+Math.floor(q0[1]/T);
  for(const poly of terr[side][nk]||[])for(const r of poly)for(const v of r)
    if(Math.abs(v[1-ax]-c)<2&&v[ax]>lo&&v[ax]<hi)ts.push((v[ax]-a[ax])/d[ax]);
  ts.sort((x,y)=>x-y);const out=[];
  for(let i=1;i<ts.length;i++){if(ts[i]-ts[i-1]<1e-9)continue;
    if(probe((ts[i-1]+ts[i])/2)){const p=add(a,d,ts[i-1]),q=add(a,d,ts[i]);const last=out[out.length-1];
      if(last&&len(sub(last[1],p))<.5)last[1]=q;else out.push([p,q])}}
  return out.map(([p,q])=>[rnd(p),rnd(q)]);
}
/* stitch a side's front edges into runs. Edges meet end to start; across a tile seam the shared point
   can differ by a metre after rounding, so ends are matched within 3 m. Interior is always on the left. */
function chains(side){
  // Kept between calls: only the runs through tiles whose edges changed are linked again (a tile's edges are rebuilt,
  // as a new array, when it or a neighbour changes), with the edges they had in unchanged tiles; the rest stay as they were.
  const C=chainCache[side],ref=new Map(),changed=new Set();
  for(const k in terr[side]){const e=tileEdges(side,k);ref.set(k,e);if(!C||C.ref.get(k)!==e)changed.add(k)}
  if(C)for(const k of C.ref.keys())if(!ref.has(k))changed.add(k);
  let runs;const one=(e,k)=>({pts:[e[0],e[1]],edges:[e],ek:[k]});
  if(!C)runs=linkEdges([...ref].flatMap(([k,es])=>es.map(e=>one(e,k))));
  else if(!changed.size)runs=C.runs;
  else{const keep=[],items=[];
    for(const r of C.runs){if(!r.ek.some(k=>changed.has(k))){keep.push(r);continue}
      // an affected run goes back in as its stretches through unchanged tiles, each already linked
      let cur=null;
      for(let i=0;i<r.edges.length;i++){if(changed.has(r.ek[i])){cur=null;continue}
        const e=r.edges[i];if(!cur){cur={pts:[e[0],e[1]],edges:[e],ek:[r.ek[i]]};items.push(cur)}else{cur.pts.push(e[1]);cur.edges.push(e);cur.ek.push(r.ek[i])}}}
    for(const k of changed)for(const e of ref.get(k)||[])items.push(one(e,k));
    runs=keep.concat(linkEdges(items))}
  chainCache[side]={ref,runs};
  return runs.filter(r=>r.pts.length>1).map(r=>({pts:r.pts,closed:r.closed})); // (callers replace pts, never change them)
}
const chainCache={blue:null,red:null};
// pieces ({pts, edges and their tiles}) linked end to start into runs
function linkEdges(E){
  const B=8,bk=q=>Math.floor(q[0]/B)+','+Math.floor(q[1]/B),starts=new Map(),ends=new Map(),S=x=>x.pts[0],T=x=>x.pts[x.pts.length-1];
  const put=(m,q,e)=>{const k=bk(q);(m.get(k)||m.set(k,[]).get(k)).push(e)};
  for(const e of E){put(starts,S(e),e);put(ends,T(e),e)}
  const near=(m,q,end,skip)=>{const x=Math.floor(q[0]/B),y=Math.floor(q[1]/B);let best=null,bd=3.01;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const e of m.get((x+i)+','+(y+j))||[]){if(skip&&skip(e))continue;const d=len(sub(end?T(e):S(e),q));if(d<bd){bd=d;best=e}}return best};
  const used=new Set(),out=[];
  const run=e0=>{const c=[S(e0)],edges=[],ek=[];let e=e0;
    while(e&&!used.has(e)){used.add(e);for(let i=1;i<e.pts.length;i++)c.push(e.pts[i]);edges.push(...e.edges);ek.push(...e.ek);e=near(starts,T(e),false,x=>used.has(x))}
    return{pts:c,edges,ek}};
  for(const e of E)if(!used.has(e)&&!near(ends,S(e),true,x=>x===e))out.push(run(e));
  for(const e of E)if(!used.has(e))out.push(run(e));
  for(const r of out)r.closed=r.pts.length>3&&len(sub(r.pts[0],r.pts[r.pts.length-1]))<3.01;
  return out;
}
/* nearest point on a mercator polyline */
function projW(P,q){let best={d:Infinity,i:1,q:P[0],s:0},s=0;
  for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],d=sub(b,a),l2=d[0]*d[0]+d[1]*d[1],l=Math.sqrt(l2);
    const t=l2?Math.max(0,Math.min(1,((q[0]-a[0])*d[0]+(q[1]-a[1])*d[1])/l2)):0,x=add(a,d,t),dd=len(sub(q,x));
    if(dd<best.d)best={d:dd,i,q:x,s:s+l*t};s+=l}
  best.total=s;return best}
/* split marks cut runs; name tags follow their front as it moves (and are re-homed to its nearest point) */
function applySplits(side,runs){
  const keepM=[];
  for(const m of marks.splits.filter(m=>m.side===side)){
    const k=kAt(m.w);let best=null;
    for(const r of runs){const pr=projW(r.pts,m.w);if(pr.d<3000*k&&(!best||pr.d<best.pr.d))best={r,pr}}
    if(!best)continue; // its front is gone
    m.w=rnd(best.pr.q);keepM.push(m);
    if(!best.r.closed&&(best.pr.s<200*k||best.pr.total-best.pr.s<200*k))continue; // too close to an end to cut
    const r=best.r,P=r.pts,i=best.pr.i,cut=rnd(best.pr.q);
    if(r.closed){r.pts=[cut,...P.slice(i,-1),...P.slice(0,i),cut];r.closed=false;r.wasLoop=true}
    else{runs.splice(runs.indexOf(r),1,{pts:[...P.slice(0,i),cut]},{pts:[cut,...P.slice(i)]})}
  }
  marks.splits=marks.splits.filter(m=>m.side!==side).concat(keepM);
  return runs.filter(r=>r.pts.length>1);
}
function assignTags(side,runs){
  const tags=marks.tags.filter(t=>t.side===side),pairs=[];
  for(const t of tags)for(const r of runs){const pr=projW(r.pts,t.w);if(pr.d<8000*kAt(t.w))pairs.push({t,r,pr})}
  pairs.sort((a,b)=>a.pr.d-b.pr.d);
  const tagged=new Set(),usedT=new Set();
  for(const p of pairs){if(tagged.has(p.r)||usedT.has(p.t))continue;p.r.tag=p.t;p.t.w=rnd(p.pr.q);tagged.add(p.r);usedT.add(p.t)}
  marks.tags=marks.tags.filter(t=>t.side!==side||usedT.has(t));
  let n=marks.tags.reduce((m,t)=>Math.max(m,+((t.name||'').match(/^Front (\d+)$/)||[0,0])[1]),0);
  // the longest runs get the lowest numbers
  for(const r of runs.filter(r=>!r.tag).sort((a,b)=>projW(b.pts,b.pts[0]).total-projW(a.pts,a.pts[0]).total)){
    const P=r.pts,mid=P[Math.floor(P.length/2)];r.tag={id:newId(),side,w:mid.slice(),name:'Front '+(++n)};marks.tags.push(r.tag)}
}
/* rebuild the front features from the ground, and keep unit sectors attached to them */
/* stretches of a front that leave a point and come back within NECK of it after a long way round */
function slivers(P,closed){
  const n=P.length,out=[];if(n<4)return out;
  const s=[0];for(let i=1;i<n;i++)s.push(s[i-1]+len(sub(P[i],P[i-1])));
  const C=400,grid=new Map();
  for(let i=0;i<n;i++){const k=Math.floor(P[i][0]/C)+','+Math.floor(P[i][1]/C);(grid.get(k)||grid.set(k,[]).get(k)).push(i)}
  for(let i=0;i<n;i++){
    const k=kAt(P[i]),neck=200*k;let best=-1;
    const x=Math.floor(P[i][0]/C),y=Math.floor(P[i][1]/C);
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const j of grid.get((x+a)+','+(y+b))||[]){
      if(j<=i)continue;const arc=s[j]-s[i];
      if(arc>12000*k||(closed&&s[n-1]-arc<4*arc))continue; // a closed ring's other way round is shorter: not a sliver
      if(arc>5*neck&&len(sub(P[j],P[i]))<neck&&arc>8*len(sub(P[j],P[i]))&&j>best)best=j;
    }
    if(best>0){out.push(P.slice(i,best+1));i=best}
  }
  return out;
}
const centroid=R=>{let a=0,x=0,y=0;for(let i=0;i<R.length;i++){const p=R[i],q=R[(i+1)%R.length],c=p[0]*q[1]-q[0]*p[1];a+=c;x+=(p[0]+q[0])*c;y+=(p[1]+q[1])*c}
  return a?[x/(3*a),y/(3*a)]:R[0]};
/* drop needle-sharp turns on short steps (out-and-back jitter a few metres long) */
function despike(P,closed){
  let Q=P.slice();
  for(let pass=0;pass<5;pass++){let ch=false;const R=[Q[0]];
    for(let i=1;i<Q.length-1;i++){const a=R[R.length-1],b=Q[i],c=Q[i+1],d1=sub(b,a),d2=sub(c,b),l1=len(d1),l2=len(d2);
      if(!l1||!l2||(d1[0]*d2[0]+d1[1]*d2[1])/(l1*l2)<-.3&&Math.min(l1,l2)<300*kAt(b)){ch=true;continue}
      R.push(b)}
    R.push(Q[Q.length-1]);Q=R;if(!ch)break}
  return Q.length>1?Q:P;
}
/* holes in a side's taken ground under 2 km² (specks of enemy ground or no-man's land its sweeps missed) are filled:
   it takes them. Left, each is a ragged little edge of its own. */
function fillGainHoles(){
  for(const side of['blue','red']){const G=gains[side];if(!G||!G.length)continue;let took=[],ch=false;
    const out=G.map(poly=>{if(poly.length<2)return poly;const k=kAt(poly[0][0]),keep=[poly[0]];
      for(const h of poly.slice(1)){if(Math.abs(ringA(h))<2e6*k*k){ch=true;took.push(...removeFrom(other(side),[[h]]))}else keep.push(h)}return keep});
    if(!ch)continue;gains[side]=out;if(took.length)noteTaken(side,took)}
}
function refreshFronts(){for(const _ of frontSteps());}
function*frontSteps(){ // in steps, so it can be spread over frames; the fronts are swapped in at the end
  fillGainHoles();
  const fronts=[];
  for(const side of['blue','red']){
    yield;let runs=chains(side);yield;
    // specks of ground left behind (under 2 km²) are tidied away
    const small=r=>r.closed&&Math.abs(ringA(r.pts))<2e6*kAt(r.pts[0])**2;
    const specks=runs.filter(r=>small(r)&&ringA(r.pts)>0),holes=runs.filter(r=>small(r)&&ringA(r.pts)<0);
    // holes of no-man's land that small (often hairline cracks) are filled in; enemy ground in one stays
    for(const r of specks)removeFrom(side,[[close(r.pts.map(rnd))]]);
    for(const r of holes)addTo(side,[[close(r.pts.map(rnd).reverse())]],false);
    if(specks.length||holes.length)runs=chains(side);
    // slivers: thin tongues of ground (or cracks into it) the front would trace out and back. Cut them off.
    let fixed=false;
    for(const r of runs)for(const ring of slivers(r.pts,r.closed)){
      fixed=true;const t=ring.map(rnd),c=centroid(t);
      if(holds(side,c)){const lost=removeFrom(side,[[close(t)]]);if(lost.length)gains[other(side)]=pc('union',gains[other(side)],lost)||gains[other(side)]}
      else addTo(side,[[close(t)]],false);
    }
    if(fixed)runs=chains(side);
    yield;
    for(const r of runs)r.pts=despike(r.pts,r.closed);
    runs=cutBreaches(side,runs);yield;
    // scraps a few hundred metres long (where ground just touches a seam or the coast) aren't fronts
    runs=runs.filter(r=>{let l=0;for(let i=1;i<r.pts.length;i++)l+=len(sub(r.pts[i],r.pts[i-1]));return l>400*kAt(r.pts[0])});
    runs=applySplits(side,runs);assignTags(side,runs);
    for(const r of runs)fronts.push({id:r.tag.id,type:'front',side,flip:false,closed:!!r.closed,w:r.pts,pts:r.pts.map(fromW),name:r.tag.name});
  }
  yield;
  feats=fronts.concat(feats.filter(f=>f.type!=='front'));
  // sectors stay with the nearest front of their side; anchors re-home onto it
  for(const u of units){if(!u.sector||['dfront','efront'].includes(feats.find(f=>f.id===u.sector.front)?.type))continue;
    const a=toW(u.sector.a),b=toW(u.sector.b),m=[(a[0]+b[0])/2,(a[1]+b[1])/2];let best=null;
    for(const f of fronts){if(f.side!==u.side)continue;const pr=projW(f.w,m);if(pr.d<8000*kAt(m)&&(!best||pr.d<best.pr.d))best={f,pr}}
    if(!best){u.sector=null;continue}
    u.sector.front=best.f.id;u.sector.a=fromW(projW(best.f.w,a).q);u.sector.b=fromW(projW(best.f.w,b).q);
  }
}
/* where an attack broke through, a side's front is cut open: the stretches inside the hole are not front */
const FRAG_KM=10;
function cutBreaches(side,runs){
  const B=(marks.breaches||[]).filter(b=>b.side===side);if(!B.length)return runs;
  const inB=q=>B.some(b=>b.mp?inMP(q,b.mp):inRing(q,b.ring)),out=[];
  const cross=(a,b)=>{let lo=0,hi=1;const ia=inB(a);for(let i=0;i<14;i++){const m=(lo+hi)/2;inB([a[0]+(b[0]-a[0])*m,a[1]+(b[1]-a[1])*m])===ia?lo=m:hi=m}const m=(lo+hi)/2;return[a[0]+(b[0]-a[0])*m,a[1]+(b[1]-a[1])*m]};
  for(const r of runs){
    if(!r.pts.some(inB)){out.push(r);continue}
    let P=r.pts;
    if(r.closed){const Q=len(sub(P[0],P[P.length-1]))<1?P.slice(0,-1):P.slice(),i=Q.findIndex(inB);P=[...Q.slice(i),...Q.slice(0,i),Q[i]]}
    let cur=[],was=inB(P[0]),sc=was;if(!was)cur.push(P[0]);
    for(let j=1;j<P.length;j++){
      const q=P[j],is=inB(q);
      if(is!==was){cur.push(cross(P[j-1],q));if(is){out.push({...r,pts:cur,closed:false,frag:sc});cur=[]}else sc=true}
      if(!is)cur.push(q);was=is;
    }
    if(cur.length>1)out.push({...r,pts:cur,closed:false});
  }
  // a short scrap of front left between two stretches of a hole (where the edge of the gap wanders out of it) isn't a front
  const km=P=>{let l=0;for(let i=1;i<P.length;i++)l+=len(sub(P[i],P[i-1]));return l/kAt(P[0])/1000};
  return out.filter(r=>r.pts.length>1&&!(r.frag&&km(r.pts)<FRAG_KM));
}
/* ---------- no-man's land: theater minus both sides, drawn per tile (even-odd fill) ---------- */
const gzTiles=new Map();
const mpRingsLL=mp=>mp.flatMap(p=>p.map(r=>r.map(fromW)));
// the same for a whole tile, kept while the tile is unchanged (a changed tile gets a new array)
const ringsLLOf=new WeakMap(),tileRingsLL=mp=>{let r=ringsLLOf.get(mp);if(!r)ringsLLOf.set(mp,r=mpRingsLL(mp));return r};
function drawGray(all){
  if(all){for(const l of gzTiles.values())l.remove();gzTiles.clear()}
  const keys=all?Object.keys(TH.tiles):[...dirty];dirty.clear();
  for(const k of keys){
    gzTiles.get(k)?.remove();gzTiles.delete(k);
    const th=TH.tiles[k];if(!th)continue;
    const b=terr.blue[k]||[],r=terr.red[k]||[];
    const area=x=>x.reduce((t,p)=>t+p.reduce((s,q)=>s+ringA(q),0),0);
    if(area(th)-area(b)-area(r)<1e4)continue; // all of it is held by someone
    // the real difference, so shared edges along tile seams don't leave hairlines; even-odd rings if it fails
    const g=pc('difference',th,b,r),rings=g?mpRingsLL(g):[...mpRingsLL(th),...mpRingsLL(b),...mpRingsLL(r)];
    if(!rings.length)continue;
    gzTiles.set(k,L.polygon(rings,{renderer:gzRenderer,stroke:false,fillOpacity:1,fillRule:'evenodd',className:'gz',interactive:false}).addTo(gzLayer));
  }
}
function redrawFronts(){
  const ids=new Set(feats.map(f=>f.id));for(const[id,g]of groups)if(!ids.has(id)){g.remove();groups.delete(id)}
  const z=map.getZoom(),cutUp=marks.splits.length; // (a split front's end bar also depends on the front it meets)
  for(const f of feats){if(f.type!=='front')continue;
    // one that looks just as it did stays as it is
    const key=[z,dark,f.id===selId,f.closed,f.flip,...secUnits(f).map(u=>[u.id,u.id===selId,u.sector.a,u.sector.b]),'|',f.pts].join(),was=groups.get(f.id);
    if(was&&was._key===key&&!cutUp)continue;
    was?.remove();const g=build(f).addTo(map);g._key=key;groups.set(f.id,g)}
}
/* round off corners that turn more than 35 degrees with a short curve (up to 800 m each side), except near
   keep(q) (a spearhead). Once rounded, a corner's steps are gentle enough not to be rounded again; one that could
   only be cut SOFT_MIN metres back is left alone (cutting those left ever smaller corners to cut next time). */
const SOFT_MIN=50;
function soften(P,closed,keep,pieces){
  const n=P.length,out=[],lim=Math.cos(35*D2R);
  for(let i=0;i<n;i++){
    const b=P[i];
    if(!closed&&(i===0||i===n-1)||keep(b)){out.push(b);continue}
    const a=P[(i-1+n)%n],c=P[(i+1)%n],d1=sub(b,a),d2=sub(c,b),l1=len(d1),l2=len(d2);
    if(!l1||!l2||(d1[0]*d2[0]+d1[1]*d2[1])/(l1*l2)>lim){out.push(b);continue}
    const r=Math.min(800*kAt(b),l1*.45,l2*.45);if(r<SOFT_MIN*kAt(b)){out.push(b);continue}
    const p1=add(b,d1,-r/l1),p2=add(b,d2,r/l2);
    const arc=[];for(let k=0;k<=4;k++){const t=k/4,w0=(1-t)*(1-t),w1=2*t*(1-t),w2=t*t;arc.push([w0*p1[0]+w1*b[0]+w2*p2[0],w0*p1[1]+w1*b[1]+w2*p2[1]])}
    out.push(...arc);pieces.push({inside:[(b[0]+arc[2][0])/2,(b[1]+arc[2][1])/2],ring:close([...arc,b].map(rnd))});
  }
  return out;
}
/* soften a side's sharp corners away from units on the move: a corner of its ground is trimmed off,
   a notch in it filled in (never taking the other side's ground). Trimmed ground counts as the other side's gain. */
// a corner whose cut changed nothing is skipped until the ground in its tiles changes (softSeen).
const softSeen={blue:new Map(),red:new Map()};
function*softenSteps(side){ // in steps, a tile's corners at a time, so it can be spread over frames
  const movers=units.filter(u=>u.exec).map(u=>toW(u.pos)),keep=q=>movers.some(m=>len(sub(q,m))<6000*kAt(q));
  const pieces=[],o=other(side),seen=softSeen[side],now=new Map(),todo=new Map();
  for(const r of chains(side))soften(r.closed?r.pts.slice(0,-1):r.pts,r.closed,keep,pieces);
  const state=p=>keysIn(bboxMP([[p.ring]])).flatMap(k=>[terr[side][k],terr[o][k]]);
  for(const p of pieces){p.key=p.ring.join();const was=seen.get(p.key);
    if(was){const st=state(p);if(st.length===was.length&&st.every((x,i)=>x===was[i])){now.set(p.key,was);continue}}
    const k=(holds(side,p.inside)?'-':'+')+keyAt(p.inside);(todo.get(k)||todo.set(k,[]).get(k)).push(p)}
  yield;
  for(const[k,ps]of todo){const mp=ps.map(p=>[p.ring]);
    if(k[0]==='-'){const t=removeFrom(side,mp);if(t.length)gains[o]=pc('union',gains[o],t)||gains[o]}
    else addTo(side,mp,false);
    yield}
  for(const ps of todo.values())for(const p of ps)now.set(p.key,state(p));
  softSeen[side]=now;
}
function softenSide(side){for(const _ of softenSteps(side));}
/* ---------- attacks ---------- */
// No combat yet. A moving unit sweeps a corridor BREACH_KM wide reaching LEAD_KM ahead of it: whatever enemy
// ground it covers becomes no-man's land at once, and counts as captured. Behind the spearhead the unit stakes a
// claim, which becomes its side's ground CATCHUP_H hours later, stopping STANDOFF_KM short of the enemy.
const BREACH_KM=5,LEAD_KM=1.5;
let CATCHUP_H=2,STANDOFF_KM=3,CATCHUP_ON=false,BREAK_MI=2; // catching up is off unless switched on in Testing options
/* convex hull (monotone chain), counter-clockwise */
function hull(pts){
  const P=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],up=[];
  for(const p of P){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p)}
  for(const p of P.reverse()){while(up.length>1&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p)}
  return lo.slice(0,-1).concat(up.slice(0,-1));
}
function claim(side,mp){
  const t=Math.floor(clockH*4)/4,c=claims[side],lastC=c[c.length-1];
  if(lastC&&lastC.t===t)lastC.mp=pc('union',lastC.mp,mp)||lastC.mp;else c.push({t,mp});
}
/* one step of a unit's advance; returns true if it cut into enemy ground */
function push(u,prev){
  if(!u.pos||!prev)return false;
  const P0=toW(prev),U=toW(u.pos),mv=sub(U,P0);if(len(mv)<1)return false;
  const k=kAt(U),v=unit(mv),n=[-v[1],v[0]],h=BREACH_KM*500*k,lead=LEAD_KM*1000*k;
  // already through the line, or setting off from inside a hole in it (a new order inside a corridor): exploit at once
  if(!u.broke&&(marks.breaches||[]).some(b=>b.side===other(u.side)&&b.mp&&inMP(P0,b.mp))){u.broke=true;u.cutAt=prev.slice()}
  if(u.broke)return exploit(u,U,h,k);
  // the spearhead's sweep: a half-ellipse ahead of the old and new spot, flat at the back, so a unit takes ground
  // only at its sides and ahead (a round back bit into enemy ground behind a unit moving away from it)
  const egg=c=>{const out=[];for(let i=0;i<32;i++){const t=i/32*2*Math.PI,ca=Math.cos(t),sa=Math.sin(t);out.push(add(add(c,v,ca>0?ca*lead:0),n,sa*h))}return out};
  const C=[[close(hull([...egg(P0),...egg(U)]).map(rnd))]];
  // the claim behind it: a narrower round-ended strip, held back so a standoff remains at the tip
  const hc=h*.6,s=STANDOFF_KM*1000*k-lead+hc,circ=c=>{const out=[];for(let i=0;i<20;i++){const t=i/20*2*Math.PI;out.push([c[0]+Math.cos(t)*hc,c[1]+Math.sin(t)*hc])}return out};
  if(CATCHUP_ON)claim(u.side,[[close(hull([...circ(add(P0,v,-s)),...circ(add(U,v,-s))]).map(rnd))]]);
  const took=removeFrom(other(u.side),C),rec=recapture(u.side,C);
  if(!took.length)return rec;
  // the enemy front bends back ahead of the attack until it has gone BREAK_MI deep, then breaks open
  if(!u.pen){u.pen=0;u.penAt=prev.slice()}
  u.pen+=len(mv)/k;
  if(u.pen>=BREAK_MI*1609.34){
    u.broke=true;
    const A=toW(u.penAt);u.cutAt=u.pos.slice();
    // a hole as wide as the attack, all the way along it; the enemy front is cut where it runs through the hole
    took.push(...removeFrom(other(u.side),[[capsule(A,U,h)]]));
    (marks.breaches||(marks.breaches=[])).push({side:other(u.side),unit:u.id,mp:[[capsule(A,U,h+700*k)]]});
    flash(`${uName(u)} broke through the enemy line.`);
  }
  noteTaken(u.side,took);
  gains[u.side]=pc('union',gains[u.side],took)||gains[u.side];
  if(gains[other(u.side)].length)gains[other(u.side)]=pc('difference',gains[other(u.side)],took)||gains[other(u.side)];
  return true;
}
// a capsule flat at A's end: takes ground beside A and ahead of it, not behind
const sweepFrom=(A,B,r)=>{const v=unit(sub(B,A)),n=[-v[1],v[0]],out=[add(A,n,r),add(A,n,-r)];for(let i=0;i<24;i++){const t=i/24*2*Math.PI;out.push([B[0]+Math.cos(t)*r,B[1]+Math.sin(t)*r])}return close(hull(out).map(rnd))};
/* recapture: ground of side's that the enemy had taken (the enemy's gains) and side's sweep mp now covers goes back to
   side, as its own ground straight away (no waiting for supply). Returns true if any did. */
function recapture(side,mp){
  const o=other(side),G=gains[o];if(!G||!G.length)return false;
  const b=bboxMP(mp),over=poly=>{const g=bboxMP([poly]);return!(g[0]>b[2]||g[2]<b[0]||g[1]>b[3]||g[3]<b[1])};
  const near=G.filter(over);if(!near.length)return false;
  const x=pc('intersection',near,mp);if(!x||!x.length)return false;
  const left=pc('difference',near,mp);if(!left)return false;
  gains[o]=G.filter(p=>!over(p)).concat(left);
  const T=marks.taken&&marks.taken[o];if(T)for(const e of T)e.mp=pc('difference',e.mp,mp)||e.mp;
  addTo(side,x,false);
  // the hole cut in side's front closes over ground it has back (grown a little, to take in the front on its edge)
  const B=marks.breaches;if(B&&B.some(b=>b.side===side)){
    const r=400*kAt(x[0][0][0]),g=x.map(poly=>{const P=[];for(const q of poly[0])for(let i=0;i<8;i++){const t=i*Math.PI/4;P.push([q[0]+Math.cos(t)*r,q[1]+Math.sin(t)*r])}return[close(hull(P).map(rnd))]});
    for(const b of B)if(b.side===side&&b.mp)b.mp=pc('difference',b.mp,g)||b.mp;
    marks.breaches=B.filter(b=>!b.mp||b.mp.length)}
  return true;
}
const capsule=(A,B,r)=>{const out=[];for(const c of[A,B])for(let i=0;i<24;i++){const t=i/24*2*Math.PI;out.push([c[0]+Math.cos(t)*r,c[1]+Math.sin(t)*r])}return close(hull(out).map(rnd))};
/* through the line: the unit keeps cutting its corridor, a kilometre at a time (and at the end of its move),
   and the hole in the enemy front grows with it, so the enemy front doesn't wrap around the corridor */
function exploit(u,U,h,k){
  const A=toW(u.cutAt||u.pos);if(u.order&&len(sub(U,A))<1000*k)return false;
  u.cutAt=u.pos.slice();
  const S=[[len(sub(U,A))>1?sweepFrom(A,U,h):capsule(A,U,h)]],took=removeFrom(other(u.side),S),rec=recapture(u.side,S),B=marks.breaches||(marks.breaches=[]);
  let b=B.findLast(x=>x.unit===u.id);if(!b)B.push(b={side:other(u.side),unit:u.id,mp:[]});
  b.mp=pc('union',b.mp,[[capsule(A,U,h+700*k)]])||b.mp;
  if(!took.length)return rec;
  noteTaken(u.side,took);
  gains[u.side]=pc('union',gains[u.side],took)||gains[u.side];
  if(gains[other(u.side)].length)gains[other(u.side)]=pc('difference',gains[other(u.side)],took)||gains[other(u.side)];
  return true;
}
/* two attacks advancing side by side, their corridors GAP_KM or less apart, move as one front:
   the enemy ground between them goes too (the hull of both units' sweeps this step) */
const GAP_KM=2;
function fillGaps(movers){
  const out=new Set();
  for(let i=0;i<movers.length;i++)for(let j=i+1;j<movers.length;j++){
    const a=movers[i],b=movers[j];if(a.u.side!==b.u.side)continue;
    const A=toW(a.u.pos),B=toW(b.u.pos),k=kAt(A),h=BREACH_KM*500*k;
    if(len(sub(A,B))-2*h>GAP_KM*1000*k)continue;
    const ring=r=>{const pts=[];for(const c of[toW(a.prev),A,toW(b.prev),B])for(let t=0;t<16;t++){const q=t/16*2*Math.PI;pts.push([c[0]+Math.cos(q)*r,c[1]+Math.sin(q)*r])}return[[close(hull(pts).map(rnd))]]};
    const en=other(a.u.side),took=removeFrom(en,ring(h));if(recapture(a.u.side,ring(h)))out.add(en);
    // if either is already through the line, the enemy front stays cut across the joined stretch too
    for(const u of[a.u,b.u])if(u.broke){const br=(marks.breaches||[]).findLast(x=>x.unit===u.id);if(br)br.mp=pc('union',br.mp,ring(h+700*k))||br.mp}
    if(!took.length)continue;
    noteTaken(a.u.side,took);
    gains[a.u.side]=pc('union',gains[a.u.side],took)||gains[a.u.side];
    if(gains[en].length)gains[en]=pc('difference',gains[en],took)||gains[en];
    out.add(en);
  }
  return out;
}
/* pockets: enemy ground near an attack that is cut off from the rest of the enemy's ground (surrounded by ours,
   no-man's land, coast or border), smaller than POCKET_KM2 and with no enemy unit in it, is taken. Checked around the
   points in pocketDue (where units pushed) at most every quarter hour, and hourly around every unit on taken ground.
   A bigger one falls after a wait of an hour per POCKET_RATE km², counted from when it was first seen cut off
   (marks.pockets: {side, c: its middle, t}); one not seen again for a few hours is forgotten. */
const POCKET_KM2=100,POCKET_RATE=20;
const pocketDue={blue:[],red:[]},pocketAt={blue:-1,red:-1};
function takePockets(side,pts){
  const en=other(side),seen=[];let took=false;
  for(const P of pts){const k=kAt(P),m=25000*k;
    if(seen.some(q=>Math.abs(q[0]-P[0])<m/3&&Math.abs(q[1]-P[1])<m/3))continue;seen.push(P);
    const B=[P[0]-m,P[1]-m,P[0]+m,P[1]+m],box=[[close([[B[0],B[1]],[B[2],B[1]],[B[2],B[3]],[B[0],B[3]]])]];
    const over=b=>b[0]<B[2]&&b[2]>B[0]&&b[1]<B[3]&&b[3]>B[1];
    const parts=keysIn(B).map(kk=>terr[en][kk]).filter(Boolean),gE=(gains[en]||[]).filter(poly=>over(bboxMP([poly])));
    if(gE.length)parts.push(gE);if(!parts.length)continue;
    const E=pc('intersection',pc('union',...parts),box);if(!E)continue;
    for(const poly of E){const b=bboxMP([poly]);
      if(b[0]<=B[0]+1||b[1]<=B[1]+1||b[2]>=B[2]-1||b[3]>=B[3]-1)continue; // runs out of the box: joined to the rest
      const km2=(Math.abs(ringA(poly[0]))-poly.slice(1).reduce((t,h)=>t+Math.abs(ringA(h)),0))/(k*k*1e6);
      if(units.some(u=>u.side===en&&u.pos&&inMP(toW(u.pos),[poly])))continue;
      if(km2>=POCKET_KM2){const W=marks.pockets||(marks.pockets=[]),c=[(b[0]+b[2])/2,(b[1]+b[3])/2];
        let w=W.find(x=>x.side===side&&len(sub(x.c,c))<5000*k);if(!w)W.push(w={side,c,t:clockH});w.c=c;w.seen=clockH;
        if(clockH-w.t<km2/POCKET_RATE)continue;W.splice(W.indexOf(w),1)}
      // the enemy's own ground in it is taken; ground of ours it had taken comes straight back (recapture)
      const mp=[poly],t=removeFrom(en,mp);recapture(side,mp);
      if(t.length){noteTaken(side,t);gains[side]=pc('union',gains[side],t)||gains[side]}
      took=true}}
  return took;
}
// run the pocket checks that are due; returns the sides whose ground changed
function pocketTick(){
  const out=[];
  for(const side of['blue','red']){
    if(Math.floor(clockH)!==Math.floor(pocketAt[side]))for(const u of units)if(u.side===side&&u.pos&&gains[side].length&&inMP(toW(u.pos),gains[side]))pocketDue[side].push(toW(u.pos));
    if(!pocketDue[side].length||clockH-pocketAt[side]<.25)continue;
    const pts=pocketDue[side];pocketDue[side]=[];pocketAt[side]=clockH;
    if(takePockets(side,pts)){out.push(other(side));flash(`${sideName(side)} took cut-off enemy ground.`)}}
  if(marks.pockets)marks.pockets=marks.pockets.filter(w=>clockH-(w.seen??w.t)<3);
  return out;
}
/* claims old enough become ground (never the enemy's) */
function consolidate(){
  const changed=[];
  for(const side of['blue','red']){const c=claims[side];
    while(c.length&&c[0].t<=clockH-CATCHUP_H){const x=c.shift();if(addTo(side,x.mp,false).length&&!changed.includes(side))changed.push(side)}}
  return changed;
}
/* ---------- edge fronts: fronts put on the edge of ground a side has taken ----------
   The edge is where its taken ground (gains) meets ground it doesn't hold: the enemy's or no-man's land (not its own
   ground, the coast or the theater's border). An edge front is a fixed line on it, held like a front, with nothing
   opposite. gainEdges: those edges near box B (mercator), as runs {pts (mercator), closed}. */
function gainEdges(sd,B){
  const own=heldTest(sd),ownW=q=>{const g=fromW(q);return own(g[1],g[0])},out=[];
  const land=q=>{const t=TH&&TH.tiles[keyAt(q)];return!!t&&inMP(q,t)};
  const inB=q=>q[0]>=B[0]&&q[0]<=B[2]&&q[1]>=B[1]&&q[1]<=B[3];
  const open=(a,b)=>{if(!inB(a)&&!inB(b))return false;const d=sub(b,a),L=len(d);if(L<1)return false;
    // probed 40 m and 150 m out each way (a ring left a little inside the real edge by its jitter still counts)
    const m=[(a[0]+b[0])/2,(a[1]+b[1])/2],n=[-d[1]/L,d[0]/L];
    for(const dm of[40,150,400]){const k=dm*kAt(m),p1=add(m,n,k),p2=add(m,n,-k),o1=ownW(p1),o2=ownW(p2);if(o1!==o2&&land(o1?p2:p1))return true}
    return false};
  for(const poly of gains[sd]||[]){const b=bboxMP([poly]);if(b[0]>B[2]||b[2]<B[0]||b[1]>B[3]||b[3]<B[1])continue;
    for(const r0 of poly){const r=simpRing(unspike(r0)),n=r.length-1;if(n<2)continue;const ok=[];for(let i=0;i<n;i++)ok.push(open(r[i],r[i+1]));
      // a jog of a few metres between two open stretches (a seam or a corner) doesn't break the edge
      for(let i=0;i<n;i++)if(!ok[i]&&ok[(i+n-1)%n]&&ok[(i+1)%n]&&len(sub(r[i+1],r[i]))<100*kAt(r[i]))ok[i]=true;
      if(ok.every(Boolean)){out.push({pts:r.slice(),closed:true});continue}
      let st=ok.indexOf(false); // start just after a closed segment, so a run doesn't wrap
      let cur=null;for(let j=1;j<=n;j++){const i=(st+j)%n;if(ok[i]){if(!cur){cur=[r[i]];out.push({pts:cur,closed:false})}cur.push(r[i+1])}else cur=null}}}
  // pieces that nearly meet (split by a notch or a sharp corner) are one edge
  const runs=out.filter(x=>x.pts.length>1),gap=q=>300*kAt(q);
  for(let again=true;again;){again=false;
    for(const a of runs){if(a.closed)continue;const e=a.pts[a.pts.length-1];
      const b=runs.find(x=>x!==a&&!x.closed&&len(sub(x.pts[0],e))<gap(e));
      if(b){a.pts.push(...b.pts);runs.splice(runs.indexOf(b),1);again=true;break}}}
  for(const a of runs)if(!a.closed&&a.pts.length>3&&len(sub(a.pts[0],a.pts[a.pts.length-1]))<gap(a.pts[0])){a.pts.push(a.pts[0]);a.closed=true}
  return runs;
}
// a closed ring simplified (to about 30 m), for finding edges: jitter smaller than that doesn't matter there
function simpRing(r){const k=kAt(r[0]),Q=L.LineUtil.simplify(r.map(q=>L.point(q[0],q[1])),30*k).map(p=>[p.x,p.y]);
  if(len(sub(Q[0],Q[Q.length-1]))>1)Q.push(Q[0].slice());return Q.length>3?Q:r}
// a closed ring without out-and-back spikes (taken ground, a union of sweeps, has thin ones: there it is ours on both sides)
function unspike(r){
  let Q=r.slice(0,-1);
  for(let pass=0;pass<8&&Q.length>3;pass++){let ch=false;const R=[];
    for(let i=0;i<Q.length;i++){const a=R.length?R[R.length-1]:Q[(i+Q.length-1)%Q.length],b=Q[i],c=Q[(i+1)%Q.length],d1=sub(b,a),d2=sub(c,b),l1=len(d1),l2=len(d2);
      if(!l1||!l2||(d1[0]*d2[0]+d1[1]*d2[1])/(l1*l2)<-.97){ch=true;continue}R.push(b)}
    if(R.length<3)break;Q=R;if(!ch)break}
  return[...Q,Q[0]];
}
// drop edge fronts the ground has moved away from (most of the line no longer has its side's ground behind and
// other ground ahead); their units are released
function pruneEdgeFronts(){
  const E=feats.filter(f=>f.type==='efront');if(!E.length)return;
  const own={},gone=new Set();
  for(const f of E){const t=own[f.side]||(own[f.side]=heldTest(f.side)),W=f.pts.map(toW),dir=f.flip?-1:1;let ok=0,n=0;
    for(let i=1;i<W.length;i++){const a=W[i-1],b=W[i],d=sub(b,a),L=len(d);if(L<1)continue;const tt=[d[0]/L,d[1]/L],k=kAt(a);
      for(let s=0;s<L;s+=1000*k){const q=add(a,tt,s),nn=[tt[1]*dir,-tt[0]*dir],e=fromW(add(q,nn,400*k)),o=fromW(add(q,nn,-400*k));n++;if(t(o[1],o[0])&&!t(e[1],e[0]))ok++}}
    if(n&&ok/n<.4)gone.add(f.id)}
  if(!gone.size)return;
  const lost=units.filter(u=>u.sector&&gone.has(u.sector.front));for(const u of lost)u.sector=null;
  feats=feats.filter(f=>!gone.has(f.id));
  flash(`${gone.size>1?gone.size+' fronts':'A front'} on the edge of taken ground ${gone.size>1?'are':'is'} gone: the ground moved on.`+(lost.length?` ${lost.map(uName).join(', ')} released.`:''));
}
/* after any change to the ground: tidy corners, rebuild fronts, redraw */
function groundChanged(sides){
  terrVer++;groundGen++;
  for(const s of sides)softenSide(s);
  refreshFronts();pruneEdgeFronts();redrawFronts();drawGray(false);drawGround();drawGains();tally();
}
// the same spread over a few frames (while the clock runs), so it isn't one long stall; done() when finished
// (dropped if the ground is replaced or redrawn at once meanwhile: an undo, a scenario loaded, an edit)
const STAGE_MS=6;let groundGen=0;
function groundChangedStaged(sides,done){
  const soft=[...sides.map(softenSteps),frontSteps()],gen=groundGen;
  const steps=[()=>{terrVer++;pruneEdgeFronts()},()=>redrawFronts(),()=>drawGray(false),()=>drawGround(1),()=>{drawGround();drawGains()},()=>tally()];
  const next=()=>{
    if(gen!==groundGen)return done&&done();
    if(soft.length){const t=performance.now();while(soft.length&&performance.now()-t<STAGE_MS)if(soft[0].next().done)soft.shift()}
    else{const f=steps.shift();if(!f)return done&&done();f()}
    requestAnimationFrame(next)};next();
}
const gainLayer=L.layerGroup().addTo(map),gainRenderer=L.svg({pane:'gains',padding:1.5});
// when each piece of ground was taken in battle (marks.taken[side]: {t: clock hours, mp}), for supply into it; pieces
// taken in the same hour go together (timed by the latest), and ones supply has long since reached everywhere are dropped
function noteTaken(side,took){
  if(!took||!took.length)return;const T=(marks.taken||(marks.taken={blue:[],red:[]}))[side];
  const last=T[T.length-1];if(last&&Math.floor(last.t)===Math.floor(clockH)){last.mp=pc('union',last.mp,took)||last.mp;last.t=clockH}else T.push({t:clockH,mp:took});
  for(const sd of['blue','red'])marks.taken[sd]=marks.taken[sd].filter(e=>(clockH-e.t-OCC_DELAY)*OCC_KMH<500);
}
const normGains=g=>g&&!Array.isArray(g)&&Array.isArray(g.blue)&&Array.isArray(g.red)?{blue:g.blue,red:g.red}:{blue:[],red:[]};
function drawGains(){
  gainLayer.clearLayers();
  for(const side of['blue','red'])for(const poly of gains[side])
    L.polygon(poly.map(r=>r.map(fromW)),{renderer:gainRenderer,stroke:false,fillColor:COL[side],fillOpacity:.35,fillRule:'nonzero',interactive:false}).addTo(gainLayer);
}
/* reshape a side's ground by the area between an old and a new outline (used by bending a front) */
function reshape(side,oldPts,newPts,closed){
  const A=closed?pc('xor',[[close(oldPts)]],[[close(newPts)]]):[[close([...newPts,...oldPts.slice().reverse()])]];
  if(!A||!A.length)return;
  const lost=removeFrom(side,A),rest=lost.length?pc('difference',A,lost):A;
  if(rest&&rest.length)addTo(side,rest,true);
}
/* a freehand outline with the Frontline tool: drawn mostly outside your ground adds to it, inside cuts it away */
function outline(side,ptsW){
  const ring=[[close(ptsW.map(rnd))]],inside=ptsW.filter(q=>holds(side,q)).length/ptsW.length;
  if(inside<.5){addTo(side,ring,true);flash(`Added to ${sideName(side)}'s ground.`)}
  else{removeFrom(side,ring);flash(`Cut out of ${sideName(side)}'s ground: it is no-man's land now.`)}
}
/* each side's ground, lightly tinted: one path per side, so tile seams don't show */
const groundRenderer=L.svg({pane:'ground',padding:1.5}),groundLayers={};
// territory fill: red a lighter, brighter shade than its unit colour, which comes out a dark muddy maroon on the dark map
const GROUND_FILL={blue:COL.blue,red:'#ff7566'},GROUND_OP={blue:.16,red:.22};
function drawGround(max=2){ // only sides whose ground changed since, up to `max` of them
  for(const side of[...groundDirty].slice(0,max)){
    groundDirty.delete(side);groundLayers[side]?.remove();
    const rings=Object.values(terr[side]).flatMap(tileRingsLL);
    groundLayers[side]=rings.length?L.polygon(rings,{renderer:groundRenderer,stroke:false,fillColor:GROUND_FILL[side],fillOpacity:GROUND_OP[side],fillRule:'nonzero',interactive:false}).addTo(map):null;
  }
}
function resetGround(){
  edgeCache.blue.clear();edgeCache.red.clear();chainCache.blue=chainCache.red=null;dirty.clear();groundDirty.add('blue').add('red');terrVer++;groundGen++;
  refreshFronts();drawGray(true);drawGround();drawGains();
}
$('optCatchOn').onchange=e=>{CATCHUP_ON=e.target.checked;$('catchOpts').style.opacity=CATCHUP_ON?'':.45;save()};
$('optCatch').onchange=e=>{CATCHUP_H=Math.max(0,+e.target.value||0);save()};
$('optStand').onchange=e=>{STANDOFF_KM=Math.max(0,(+e.target.value||0)*(imperial?KM_MI:1));save()};
$('optSlope').onchange=e=>{MAX_SLOPE=Math.max(5,Math.min(100,+e.target.value||30));e.target.value=MAX_SLOPE;save()};
$('optBreak').onchange=e=>{BREAK_MI=Math.max(.5/KM_MI,(+e.target.value||2)*(imperial?1:1/KM_MI));unitsUi();save()};
// the testing inputs in the units shown (kept underneath as before: stand-off in km, breakthrough in miles)
function unitsUi(){
  $('optUnits').value=imperial?'imp':'met';document.querySelectorAll('#debug .du').forEach(x=>x.textContent=DU());
  const r=v=>Math.round(v*10)/10;$('optStand').value=r(imperial?STANDOFF_KM/KM_MI:STANDOFF_KM);$('optBreak').value=r(imperial?BREAK_MI:BREAK_MI*KM_MI);
}
$('optUnits').onchange=e=>{imperial=e.target.value!=='met';unitsUi();$('upStats').dataset.k='';renderAll();battlesUi();save()};

