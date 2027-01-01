/* ---------- supply: depots feed units over the roads ----------
   Each unit links to its nearest road (a thick line); from there supply comes back along the roads to its side's depot,
   by the cheapest way (bigger roads preferred) that never crosses enemy ground. Supply flows out from the depot and each
   class of road can carry only so much (SUPCAP, in supply per combat update): the units nearest the depot (by road) draw
   first, and every road on their way carries less on to the units further out. A unit gets what is left on the
   tightest road of its route, up to its needs (its brigades' use).
   The supply map mode shows each side's network: thickness by road class, green to red by what the road has left. */
const SUP_BRIG=BRIG.inf.use; // road capacity is counted in basic infantry brigades (mechanised use 1.5 times as much, armour twice)
const SUP_BRIGS=[30,18,9,6]; // brigades each class of road can keep supplied: motorway, highway, rural highway, main road
const SUPCAP=SUP_BRIGS.map(n=>n*SUP_BRIG);
const SUP_K=[1,1.1,1.5,2];
const SUP_RANGE=300; // how far from its depot a unit can be supplied, km by road
// ground taken in battle: supply follows a day after the fighting, then pushes into it along the roads about OCC_KMH km
// an hour from where it was held before; units standing on it get only OCC_SHARE of what they draw
const OCC_DELAY=24,OCC_KMH=1,OCC_SHARE=.75;
// resupply, out of battle only, per brigade per game hour: RESUP_NEAR within RESUP_NEAR_MI miles of the road it links to,
// falling to RESUP_FAR at RESUP_MAX_MI (further than that it doesn't link up at all); times the share of its needs the
// roads get to it (so full roads, or taken ground, slow it too)
const RESUP_NEAR=20,RESUP_FAR=10,RESUP_NEAR_MI=1.5,RESUP_MAX_MI=5;
// supply a unit's brigades take in, each, per game hour (0 if it isn't linked up); its support battalions add to that,
// and in battle they are all that comes in
function resupRate(u,b,fighting){
  const R=supRes[u.side],r=R&&R.units.get(u.id);if(!r||!r.ok)return 0;
  const mi=L.latLng(r.conn[0]).distanceTo(r.conn[1])/1609.34;if(mi>RESUP_MAX_MI)return 0;
  // holding a sector: the whole stretch is supplied, so the full rate
  const base=mi<=RESUP_NEAR_MI||(u.sector&&!u.going)?RESUP_NEAR:RESUP_NEAR-(mi-RESUP_NEAR_MI)/(RESUP_MAX_MI-RESUP_NEAR_MI)*(RESUP_NEAR-RESUP_FAR);
  const t=b&&b.bn?bT(b):null;
  return(fighting?(t?t.inBattle*BAL.supRec:0):base+(t?t.rec:0))*(r.need?r.got/r.need:1);
}
// how fast a stopped unit's tanks fill, % an hour (0: not linked to supply); roads that bring only part of its needs slow it
function fuelRate(u){const R=supRes[u.side],r=R&&R.units.get(u.id);if(!r||!r.ok)return 0;
  // from where it is now: links are worked out every so often, and it may have driven far from this one
  const at=u.sector&&!u.going?r.conn[0]:u.pos;if(L.latLng(at).distanceTo(r.conn[1])/1609.34>RESUP_MAX_MI)return 0;
  return 100/REFUEL_H*(r.need?r.got/r.need:1)}
// on the move: does it have to stay put to fill up? It halts when a tank runs dry, until all are full or supply is cut
function refueling(u){
  const F=fuelBs(u);if(!F.length||u.retreat||!u.refuel&&!F.some(dry)){delete u.refuel;return false}
  if(!fuelRate(u)||u.refuel&&F.every(b=>b.fuel>99.9)){delete u.refuel;return false}
  return u.refuel=true;
}
// has its own troops, and nothing reaches them (false while its route is still being worked out)
function cutOff(u){const R=supRes[u.side];return!!(u.brigs||[]).length&&!!R&&R.units.has(u.id)&&!resupRate(u)}
function resupply(dh,busy){
  for(const u of units){const F=fuelBs(u);if(!F.length)continue;if(!u.exec)delete u.refuel;
    if(busy.has(u.id)||u.exec&&u.order&&!u.pin&&!u.refuel||F.every(b=>b.fuel>=100))continue;
    const k=fuelRate(u)*dh;if(k)for(const b of F)b.fuel=Math.min(100,b.fuel+k)}
  for(const u of units){const f=busy.has(u.id);
    if(!f&&cutOff(u)){const mv=u.exec&&u.order&&!u.pin&&!u.refuel?speedNow(u)*BAL.supMove/1e4:0,gi=groundUse(u,'Idle'); // what moving already took this hour, as a share
      for(const b of u.brigs){const t=bT(b),k=Math.max(0,t.use*BAL.supIdle/100+gi-mv*t.sup)*dh;b.sup=Math.max(0,b.sup-k)}continue}
    if(f&&!(u.brigs||[]).some(b=>b.bn&&b.bn.sup))continue;const gi=f?0:groundUse(u,'Idle')*dh,k0=f?0:resupRate(u)*dh;if(!f&&!k0)continue;
    for(const b of brigsOf(u)){const m=bT(b).sup,k=(b.bn||f?resupRate(u,b,f)*dh:k0)-gi;if(b.sup<m||k<0)b.sup=Math.max(0,Math.min(m,b.sup+k))}}
} // supply keeps to the big roads more than orders do: per km, by class
const SUP_W=[7,6,4.5,3.5];
const supCache={blue:null,red:null},SUP_STALE_MS=6000;
let depots=[],supplyOn=false,supRes={blue:null,red:null},supSig='',supSeq=0,supTimer=null,supLast=0,terrVer=0;
const supNeed=u=>{const g=groundUse(u,'Use');return(u.brigs||[]).reduce((t,b)=>t+bT(b).use+g,0)}; // (marsh takes more)
const supCol=left=>`hsl(${Math.round(120*Math.max(0,Math.min(1,left)))},80%,${dark?50:42}%)`;
// ground a side holds: its territory plus what it has taken in attacks (kept as gains, not yet folded into territory)
function heldTest(side){
  const G=(gains[side]||[]).map(poly=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const[x,y]of poly[0]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}return{mp:[poly],x0,y0,x1,y1}});
  return(lon,lat)=>{const q=toW([lat,lon]);if(holds(side,q))return true;for(const g of G)if(q[0]>=g.x0&&q[0]<=g.x1&&q[1]>=g.y0&&q[1]<=g.y1&&inMP(q,g.mp))return true;return false};
}
// the points a unit can link to the roads from: where it stands, and for one holding a sector, all along that stretch
// of front (every 2 km or so)
function linkPts(u){
  if(!u.sector||u.going)return[u.pos];const a=u.sector.a,b=u.sector.b,n=Math.max(1,Math.ceil(map.distance(a,b)/2000)),o=[u.pos];
  for(let i=0;i<=n;i++)o.push([a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);return o;
}
// the supply search gives the page a frame now and then (every ~8 ms of work) rather than freezing it while it runs
let supBudget=0,supBusy=false,supTook=0; // supBusy: a recompute is under way; supTook: how long the last one took (ms)
const supYield=()=>{if(performance.now()<supBudget)return;return new Promise(r=>running&&!document.hidden?requestAnimationFrame(()=>setTimeout(r)):setTimeout(r)).then(()=>{supBudget=performance.now()+8})};
async function computeSupply(side){
  supBudget=performance.now()+8;
  const us=units.filter(u=>u.side===side),mine=depots.filter(d=>d.side===side);
  if(!mine.length||!us.length)return null;
  // a side can have several depots: those with a unit anywhere near their range (or, if none, the nearest) supply it
  const reachM=SUP_RANGE*1000+RESUP_MAX_MI*1609.34,far=d=>us.reduce((m,u)=>Math.min(m,map.distance(d.pos,u.pos)),Infinity),dd0=mine.map(d=>[far(d),d]).sort((a,b)=>a[0]-b[0]);
  const Ds=dd0.filter(([m],i)=>!i||m<reachM).map(x=>x[1]),depKey=Ds.map(d=>d.pos.join()).sort().join(';');
  await roadIndex();
  const pts=[...Ds.map(d=>d.pos),...us.map(u=>u.pos)],lons=pts.map(p=>p[1]),lats=pts.map(p=>p[0]);
  // the area searched, rounded out to whole degrees so it stays put while units move about inside it
  let bx=[Math.floor(Math.min(...lons))-1,Math.floor(Math.min(...lats))-1,Math.ceil(Math.max(...lons))+1,Math.ceil(Math.max(...lats))+1];
  // ...and it only grows (a unit crossing a degree line inside it doesn't start the search over)
  const thId=theaterId,pb=supCache[side]&&supCache[side].th===thId&&supCache[side].bx; // (on the same map)
  if(pb)bx=bx[0]>=pb[0]&&bx[1]>=pb[1]&&bx[2]<=pb[2]&&bx[3]<=pb[3]?pb:[Math.min(bx[0],pb[0]),Math.min(bx[1],pb[1]),Math.max(bx[2],pb[2]),Math.max(bx[3],pb[3])];
  // the coarse level (big roads only) over the whole box; near the depot and units, the detailed level for every coarse
  // tile there, all of it, so the detailed roads can stand in for the coarse ones (the same roads, drawn twice)
  const dd=RIDX.levels.d.deg,cd=RIDX.levels.c.deg,dIn=ck=>{const[x,y]=ck.split('_').map(Number);return tilesIn('d',x*cd,y*cd,(x+1)*cd-1e-9,(y+1)*cd-1e-9)};
  const near=p=>tilesIn('c',p[1]-.3,p[0]-.3,p[1]+.3,p[0]+.3).flatMap(dIn).map(k=>loadTile('d',k));
  await Promise.all([...tilesIn('c',...bx).map(k=>loadTile('c',k)),...pts.flatMap(near)].map(p=>p.catch(()=>null)));
  // what doesn't depend on where the units are (which roads are in enemy hands, duplicates, twins, the tree out from the
  // depot) is kept between recomputes until the ground, the roads loaded, the depot or the area changes
  const tkN=((marks.taken&&marks.taken[side])||[]).length,ckey=[terrVer,RG.X.length,RG.E.length,rtiles.d.size,bx.join(),depKey,tkN?Math.floor(clockH):0].join('|');
  // While the clock runs it is rebuilt at most every SUP_STALE_MS: in between, a change (ground taken in a push, road
  // tiles loaded as units travel) waits for the next rebuild, though each unit's own link to the roads is still checked
  // against the ground as it is (units keep a degree of the area around them, so none outruns it meanwhile). Paused, or
  // when the depot moved, it is rebuilt at once.
  let SC=supCache[side];
  const fresh=()=>supCache[side]={key:ckey,th:thId,bx,dep:depKey,built:performance.now(),covered:new Map(),edgeBad:new Map(),twinsOf:new Map(),nodeBad:new Int8Array(RG.X.length),nodeReach:new Float64Array(RG.X.length).fill(NaN),T0:null,Tfree:null};
  if(!SC||SC.key!==ckey&&(!running||SC.dep!==depKey||performance.now()-SC.built>Math.max(SUP_STALE_MS,4*supTook)))SC=fresh();
  else if(SC.nodeBad.length<RG.X.length){ // roads loaded since: room for them in the per-junction caches (the trees stay as built)
    const nb=new Int8Array(RG.X.length);nb.set(SC.nodeBad);SC.nodeBad=nb;
    const nr=new Float64Array(RG.X.length).fill(NaN);nr.set(SC.nodeReach);SC.nodeReach=nr;
    if(SC.yard){const y=new Int8Array(RG.X.length);y.set(SC.yard);SC.yard=y}}
  const covered=SC.covered,dupe=ei=>{const e=RG.E[ei];if(e.lv!=='c')return false;let v=covered.get(e.tk);
    if(v===undefined)covered.set(e.tk,v=dIn(e.tk).every(k=>rtiles.d.has(k)));return v};
  const {X,Y,adj,E}=RG,n=X.length,nodeBad=SC.nodeBad,edgeBad=SC.edgeBad,foe=heldTest(other(side)),own=(lon,lat)=>!foe(lon,lat),enemyAt=(sd,lon,lat)=>foe(lon,lat);
  // supply never runs through ground the enemy holds, including what it has taken in attacks (no-man's land is open)
  const badNode=v=>{if(!nodeBad[v])nodeBad[v]=own(X[v],Y[v])?1:2;return nodeBad[v]===2};
  // a stretch of road touches enemy ground: checked at every bend and every 500 m between
  // (quick out: a stretch whose box touches no tile the enemy holds anything in, and none of its taken ground)
  const foeSide=other(side),foeG=(gains[foeSide]||[]).map(poly=>bboxMP([poly])),TT=TH&&TH.T;
  const clear=f=>{if(!TT)return false;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let i=0;i<f.length;i+=2){if(f[i]<x0)x0=f[i];if(f[i]>x1)x1=f[i];if(f[i+1]<y0)y0=f[i+1];if(f[i+1]>y1)y1=f[i+1]}
    const a=toW([y0,x0]),c=toW([y1,x1]);if(foeG.some(g=>g[0]<=c[0]&&g[2]>=a[0]&&g[1]<=c[1]&&g[3]>=a[1]))return false;
    for(let i=Math.floor(a[0]/TT);i<=Math.floor(c[0]/TT);i++)for(let j=Math.floor(a[1]/TT);j<=Math.floor(c[1]/TT);j++)if(terr[foeSide][i+','+j])return false;return true};
  const lineFoe=f=>{if(clear(f))return false;for(let i=0;i<f.length;i+=2){if(foe(f[i],f[i+1]))return true;if(i+2>=f.length)break;
      const dx=f[i+2]-f[i],dy=f[i+3]-f[i+1],m=Math.hypot(dx*MLAT*Math.cos(f[i+1]*D2M),dy*MLAT)/500;
      for(let j=1;j<m;j++)if(foe(f[i]+dx*j/m,f[i+1]+dy*j/m))return true}return false};
  const badEdge=ei=>{let b=edgeBad.get(ei);if(b===undefined)edgeBad.set(ei,b=dupe(ei)||lineFoe(E[ei].g));return b};
  const inBox=v=>X[v]>=bx[0]&&X[v]<=bx[2]&&Y[v]>=bx[1]&&Y[v]<=bx[3];
  // ground this side took in battle: how far (m by road) supply has pushed into it by now (-1: not taken ground)
  const bb=mp=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const poly of mp)for(const[x,y]of poly[0]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}return{mp,x0,y0,x1,y1}};
  const mineG=(gains[side]||[]).map(poly=>bb([poly])),tk=((marks.taken&&marks.taken[side])||[]).map(e=>({t:e.t,...bb(e.mp)}));
  const inB=(q,g)=>q[0]>=g.x0&&q[0]<=g.x1&&q[1]>=g.y0&&q[1]<=g.y1&&inMP(q,g.mp);
  const takenAt=(lon,lat)=>{const q=toW([lat,lon]);if(!mineG.some(g=>inB(q,g)))return null;let t=-Infinity;for(const e of tk)if(e.t>t&&inB(q,e))t=e.t;return t};
  const reachOf=t=>t===null?-1:t===-Infinity?Infinity:Math.max(0,clockH-t-OCC_DELAY)*OCC_KMH*1000;
  const nodeReach=SC.nodeReach,reachAt=v=>{if(Number.isNaN(nodeReach[v]))nodeReach[v]=reachOf(takenAt(X[v],Y[v]));return nodeReach[v]};
  const S=Ds.flatMap(d=>{let s=nearRoads(d.pos[1],d.pos[0],5000);if(!s.length)s=nearRoads(d.pos[1],d.pos[0],15000);return s.map(x=>({...x,dp:d}))});
  if(!S.length)return{side,units:new Map(us.map(u=>[u.id,{ok:false,why:'Its depot is not near a road.'}])),load:new Map()};
  // roads within 5 km of the depot are its own yard (the city it stands in): they don't run short
  const YD=SC.yard||(SC.yard=new Int8Array(n)),yard=v=>{if(!YD[v])YD[v]=Ds.some(d=>Math.hypot((X[v]-d.pos[1])*MLAT*Math.cos(d.pos[0]*D2M),(Y[v]-d.pos[0])*MLAT)<5000)?1:2;return YD[v]===1},inYard=ei=>yard(E[ei].a)&&yard(E[ei].b);
  // what a road carries: by its class, except that a short link (under 400 m: a ramp, a junction stub) is never the
  // bottleneck: it carries what the best road at either end does (the roads either side of it still limit the flow)
  const capOf=SC.capOf||(SC.capOf=new Map()),cap=ei=>{let v=capOf.get(ei);if(v!==undefined)return v;const e=E[ei];let c=e.c;
    // (a ramp can come in several short pieces: the best road met within 600 m along short pieces counts)
    if(e.len<400){const seen=new Map([[ei,0]]),Q=[ei];
      for(let h=0;h<Q.length&&h<40;h++){const x=Q[h],d=seen.get(x);for(const nd of[E[x].a,E[x].b])for(const ej of adj[nd]){if(seen.has(ej)||dupe(ej))continue;const f=E[ej];
        if(f.c<c)c=f.c;if(f.len<400&&d+f.len<=600){seen.set(ej,d+f.len);Q.push(ej)}}}}
    capOf.set(ei,v=SUPCAP[c]);return v};
  const load=new Map(),left=ei=>inYard(ei)?Infinity:cap(ei)-(load.get(ei)||0);
  // a divided highway is two one-way roads side by side: what goes up one counts against the other too
  const twinsOf=SC.twinsOf,distTo=(lon,lat,g)=>{const kx=MLAT*Math.cos(lat*D2M);let m=Infinity;
    for(let k=2;k<g.length;k+=2){const ax=(g[k-2]-lon)*kx,ay=(g[k-1]-lat)*MLAT,dx=(g[k]-g[k-2])*kx,dy=(g[k+1]-g[k-1])*MLAT,l2=dx*dx+dy*dy,
      t=l2?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l2)):0;m=Math.min(m,Math.hypot(ax+dx*t,ay+dy*t))}return m};
  const along=e=>{const P=[];for(const t of[.25,.5,.75]){const q=subRoad(e,e.len*t,e.len*t);P.push(q)}return P};
  const twins=ei=>{let T=twinsOf.get(ei);if(T)return T;T=[];const e=E[ei];
    if(e.len>30){const g=e.g,cand=new Set();
      for(let k=0;k<g.length;k+=2)for(const ej of RG.grid.get(Math.floor(g[k]/RCELL)+','+Math.floor(g[k+1]/RCELL))||[])cand.add(ej);
      for(const ej of cand){if(ej===ei)continue;const f=E[ej];if(f.c!==e.c||f.len<30||dupe(ej)||f.a===e.a&&f.b===e.b||f.a===e.b&&f.b===e.a)continue;
        // side by side: most of the shorter one runs within 80 m of the other
        const[sh,lo]=f.len<e.len?[f,e]:[e,f];if(along(sh).filter(q=>distTo(q[0],q[1],lo.g)<80).length>=2)T.push(ej)}}
    twinsOf.set(ei,T);return T};
  // from the depot out along the roads `open` allows: the cheapest way to every junction
  async function grow(open,free,want,flat){ // flat: the shortest ways within SUP_RANGE, whatever the road
    const K=flat?[1,1,1,1]:SUP_K; // free: as if all taken ground were already open to supply; want: stop once these junctions are reached
    const g=new Float64Array(n).fill(Infinity),via=new Int32Array(n).fill(-1),heap=[],dSeed=new Map(),occ=new Float64Array(n); // occ: metres of taken ground on the way // dSeed: node -> the stretch of road from the depot to it
    const hpush=(f,v)=>{heap.push([f,v]);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}};
    const hpop=()=>{const top=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){const a=2*i+1,b=a+1;let m=i;if(a<heap.length&&heap[a][0]<heap[m][0])m=a;if(b<heap.length&&heap[b][0]<heap[m][0])m=b;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m}}return top};
    for(const s of S){if(!open(s.e)||dupe(s.e))continue;const e=E[s.e];for(const[v,dist]of[[e.a,s.s],[e.b,e.len-s.s]]){const c=dist*K[e.c];if(c<g[v]&&!badNode(v)&&!lineFoe(subRoad(e,s.s,v===e.a?0:e.len))){g[v]=c;dSeed.set(v,{s,end:v===e.a?0:e.len});hpush(c,v)}}}
    const done=new Uint8Array(n);let togo=want?want.size:-1,ops=0;
    while(heap.length&&togo){const[c,v]=hpop();if(done[v])continue;done[v]=1;if(want&&want.has(v))togo--;
      if(!(++ops&511))await supYield();
      for(const ei of adj[v]){const e=E[ei],w=e.a===v?e.b:e.a;if(w>=n||!inBox(w)||badNode(w)||badEdge(ei)||!open(ei))continue;const cw=c+e.len*K[e.c];if(flat&&cw>SUP_RANGE*1000)continue;
        if(cw>=g[w])continue;const rw=reachAt(w),ow=rw<0?0:occ[v]+e.len;if(ow>rw&&rw>=0&&!free)continue;
        g[w]=cw;via[w]=ei;occ[w]=ow;dSeed.delete(w);hpush(cw,w)}}
    return{g,via,dSeed,occ};
  }
  // a unit's way home on such a network, from the nearest of its roads that leads there
  function wayHome(C,T,open,free){
    let best=null;
    for(const c of C){if(!open(c.e))continue;const e=E[c.e],at=subRoad(e,c.s,c.s),ra=reachOf(takenAt(at[0],at[1]));
      for(const[v,dist]of[[e.a,c.s],[e.b,e.len-c.s]]){if(!(T.g[v]<Infinity)||lineFoe(subRoad(e,c.s,v===e.a?0:e.len)))continue;
        if(ra>=0&&T.occ[v]+dist>ra&&!free)continue;
      const tot=T.g[v]+dist*SUP_K[e.c];if(!best||c.d<best.c.d-1||(Math.abs(c.d-best.c.d)<=1&&tot<best.tot))best={c,v,tot,end:v===e.a?0:e.len}}}
    // a depot on the very same stretch of road: straight along it (within the depot's own yard, 5 km, nothing limits it)
    let dir=null;for(const c of C)for(const s of S){if(s.e!==c.e||!open(c.e))continue;const m=Math.abs(c.s-s.s),tot=m*SUP_K[E[c.e].c];
      if((!best||c.d<best.c.d-1||Math.abs(c.d-best.c.d)<=1&&tot<best.tot)&&(!dir||tot<dir.tot)&&!lineFoe(subRoad(E[c.e],c.s,s.s)))dir={c,s,tot,m}}
    if(dir){const{c,s,tot,m}=dir,ra=reachOf(takenAt(...subRoad(E[c.e],c.s,c.s).slice(0,2)));
      if(free||ra<0||m<=ra)return{root:E[c.e].a,depot:s.dp,c,tot,chain:[],first:{e:c.e,g:subRoad(E[c.e],c.s,s.s)},km:m/1000,path:m<5000?[]:[c.e]}}
    if(!best)return null;
    const chain=[];let v=best.v,km=0;
    while(T.via[v]>=0){chain.push(T.via[v]);const e=E[T.via[v]];km+=e.len;v=e.a===v?e.b:e.a}
    const ds=T.dSeed.get(v),first=subRoad(E[best.c.e],best.c.s,best.end);
    km+=Math.abs(best.c.s-best.end)+(ds?Math.abs(ds.s.s-ds.end):0);
    return{root:v,depot:ds?ds.s.dp:Ds[0],c:best.c,tot:best.tot,chain,first:{e:best.c.e,g:first},dep:ds&&{e:ds.s.e,g:subRoad(E[ds.s.e],ds.end,ds.s.s)},km:km/1000,
      path:[...new Set([best.c.e,...chain,...(ds?[ds.s.e]:[])])]};
  }
  const all=()=>true,T0=SC.T0||(SC.T0=await grow(all)),res=new Map(),W=[];
  // a unit waiting on taken ground: its way home as if the ground were open, split where supply has got to so far
  async function waiting(C){
    const w=wayHome(C,SC.Tfree||(SC.Tfree=await grow(all,true)),all,true);if(!w)return null;
    const live=[],rest=[];if(w.dep)live.push(w.dep);let cur=w.root,d=0,stop=false;
    for(const ei of[...w.chain].reverse()){const e=E[ei],nx=e.a===cur?e.b:e.a,from=e.a===cur?0:e.len,to=e.len-from;
      if(stop){rest.push({g:e.g});cur=nx;continue}
      const r=reachAt(nx);d=r<0?0:d+e.len;
      if(r<0||d<=r)live.push({e:ei,g:e.g});
      else{const ok=Math.max(0,r-(d-e.len)),cut=from+(to>from?ok:-ok);if(ok>0)live.push({e:ei,g:subRoad(e,from,cut)});rest.push({g:subRoad(e,cut,to)});stop=true}
      cur=nx}
    rest.push({g:w.first.g});return{live,rest,km:w.km,depot:w.depot};
  }
  const tooFar=(km,D)=>`Out of supply range: ${dkm(km,0)} by road from ${esc(D.name)} (depots reach ${dkm(SUP_RANGE,0)}).`;
  for(const u of us){
    // where it links to the roads from: itself, or, holding a sector, the point of its stretch of front nearest a road
    const Q=linkPts(u),friendly=c=>{const t=subRoad(E[c.e],c.s,c.s);return!enemyAt(side,t[0],t[1])};
    // (every road in reach, not just the nearest few: in a strip of taken ground the nearest may all be cut off at both ends)
    const near=(R,ok)=>{let best=null;for(const q of Q){const c=nearRoads(q[1],q[0],R,60).filter(c=>!dupe(c.e)&&ok(c));if(c.length&&(!best||c[0].d<best.C[0].d))best={q,C:c}}return best};
    const any=()=>true,lk=near(5000,friendly)||near(RESUP_MAX_MI*1609.34,friendly)||near(5000,any)||near(RESUP_MAX_MI*1609.34,any);
    if(!lk){res.set(u.id,{ok:false,why:`No road within ${dkm(RESUP_MAX_MI*KM_MI,0)}.`});continue}
    let C=lk.C;const from=lk.q;
    const C0=C[0];C=C.filter(c=>{const t=subRoad(E[c.e],c.s,c.s);return!enemyAt(side,t[0],t[1])});
    if(!C.length){const t=subRoad(E[C0.e],C0.s,C0.s);res.set(u.id,{ok:false,why:'Cut off: every road nearby is in enemy hands.',conn:[from,[t[1],t[0]]]});continue}
    let w=wayHome(C,T0,all);const at=subRoad(E[C[0].e],C[0].s,C[0].s);
    // the cheapest way home is out of range: is there a shorter one, by lesser roads?
    if(w&&w.km>SUP_RANGE){const far=w.km,fd=w.depot;w=null;
      if(Ds.some(d=>map.distance(u.pos,d.pos)<reachM)){w=wayHome(C,SC.Tshort||(SC.Tshort=await grow(all,false,null,true)),all);if(w&&w.km>SUP_RANGE)w=null}
      if(!w){res.set(u.id,{ok:false,why:tooFar(far,fd),conn:[from,[at[1],at[0]]]});continue}}
    if(!w){const tu=takenAt(u.pos[1],u.pos[0]);
      const wt=tu!==null&&tu>-Infinity?await waiting(C):null;
      if(wt&&wt.km>SUP_RANGE){res.set(u.id,{ok:false,why:tooFar(wt.km,wt.depot),conn:[from,[at[1],at[0]]]});continue}
      res.set(u.id,{ok:false,wait:wt,why:tu!==null&&tu>-Infinity&&!wt?'Cut off: no road leads back to the depot without crossing enemy ground.':tu!==null&&tu>-Infinity?(clockH-tu<OCC_DELAY?`In ground taken ${Math.round(clockH-tu)} h ago: supply follows a day after the fighting.`:`In taken ground: supply lines are still pushing in (about ${dkm(OCC_KMH*24,0)} a day along the roads).`):'Cut off: no road back to the depot.',conn:[from,[at[1],at[0]]]});continue}
    const r={ok:true,depot:w.depot,conn:[from,[w.first.g[1],w.first.g[0]]],first:w.first,chain:w.chain,dep:w.dep,km:w.km,need:supNeed(u),got:0,extra:[],occ:takenAt(u.pos[1],u.pos[0])!==null};
    res.set(u.id,r);W.push({r,C,w});
  }
  // supply flows out from the depot, nearest units first: each takes what's left on the tightest road of its way, and
  // that much less goes on past it. One that's still short looks for more ways home over roads with room left.
  const take=(path,want)=>{let room=want,tight=null;for(const ei of path){const l=left(ei);if(l<room){room=Math.max(0,l);tight=ei}}
    if(room>0){const hit=new Set();for(const ei of path)if(!inYard(ei)){hit.add(ei);for(const ej of twins(ei))hit.add(ej)}
      for(const ei of hit)load.set(ei,(load.get(ei)||0)+room)}return{room,tight}};
  W.sort((a,b)=>a.w.tot-b.w.tot);
  for(const x of W){const t=take(x.w.path,x.r.need);x.want=x.r.need-t.room;x.r.tight=t.tight}
  // the roads with room left, worked out once a round for all the units still short (nearest first again)
  const open=ei=>left(ei)>1e-6;
  // (worked out again only when a road on it fills up, and at most 16 times)
  let T=null,grows=0;
  for(let k=0;k<3;k++){const short=W.filter(x=>x.want>1e-6);if(!short.length)break;
    // the junctions their roads lead to: the search can stop once it has reached all of them
    const want=new Set();for(const x of short)for(const c of x.C){want.add(E[c.e].a);want.add(E[c.e].b)}
    for(const x of short){if(!T){if(grows++>=16)break;T=await grow(open,false,want)}
      const w2=wayHome(x.C,T,open);if(!w2||w2.km>SUP_RANGE)continue;const t2=take(w2.path,x.want);
      if(t2.room>0){x.want-=t2.room;x.r.extra.push(w2)}if(t2.tight!=null||t2.room<=0)T=null}}
  for(const x of W){x.r.drawn=x.r.need-x.want;x.r.got=x.r.drawn*(x.r.occ?OCC_SHARE:1);if(x.want<=1e-6)x.r.tight=null}
  // what more could still get through to each road along the routes drawn: the room on the tightest road between it and
  // the depot (supply has to come through everything upstream, so this never grows going outward)
  const avail=new Map();
  for(const{r}of W)for(const w of[r,...r.extra]){let m=Infinity;
    for(const ei of[...(w.dep?[w.dep.e]:[]),...[...w.chain].reverse(),w.first.e]){m=Math.min(m,inYard(ei)?1:Math.max(0,left(ei))/cap(ei));avail.set(ei,Math.max(avail.get(ei)??-1,m))}}
  return{side,units:res,load,avail,cap};
}
// recompute when something that matters changed (units moved, ground changed, depots), at most about once a second
function supplySig(){
  if(!depots.length)return'';
  const pushing=['blue','red'].some(sd=>((marks.taken&&marks.taken[sd])||[]).length);
  return JSON.stringify([terrVer,pushing?Math.floor(clockH):0,depots,units.map(u=>[u.id,u.side,Math.round(u.pos[0]*500),Math.round(u.pos[1]*500),supNeed(u)])]);
}
function supplyTick(){
  const sig=supplySig();drawSupply();
  if(!sig||sig===supSig||supBusy)return; // (one at a time: if something changed meanwhile, it goes again when done)
  // while the clock runs, a big map's recomputes are spaced out: at least as long between them as one takes
  clearTimeout(supTimer);supTimer=setTimeout(async()=>{
    supSig=sig;const n=++supSeq,t0=performance.now();supBusy=true;
    try{const b=await computeSupply('blue'),r=await computeSupply('red');if(n===supSeq){supRes={blue:b,red:r};supDrawn='';drawSupply();if(selId)panel()}}
    catch(e){if(n===supSeq)flash('Could not load the road data for supply.')}
    supTook=performance.now()-t0;supLast=Date.now();supBusy=false;supplyTick();
  },Math.max(0,(running?Math.max(1500,supTook):600)-(Date.now()-supLast)));
}
map.createPane('supply').style.zIndex=360;map.getPane('supply').style.pointerEvents='none';
const supRenderer=L.canvas({pane:'supply',padding:.3}),supLayer=L.layerGroup().addTo(map),depLayer=L.layerGroup().addTo(map);
const llOf=f=>{const o=[];for(let i=0;i<f.length;i+=2)o.push([f[i+1],f[i]]);return o};
let supDrawn='';
// a unit's line to its road starts where the unit is now (unless it links from along its sector), so between
// recomputes it follows the unit as it moves
const supConns=new Map(),connFrom=(u,r)=>linkPts(u).length===1?[u.pos,r.conn[1]]:r.conn;
function supFollow(us){for(const u of us){const c=supConns.get(u.id);if(!c)continue;const ln=connFrom(u,c[0]);c[1].setLatLngs(ln);c[2].setLatLngs(ln)}}
function drawSupply(){
  const su=byId(selId),only=!supplyOn&&su&&!su.type?su:null,key=[supSeq,supRes.blue&&1,supRes.red&&1,supplyOn,only&&only.id,dark].join();
  if(key===supDrawn)return;supDrawn=key;supLayer.clearLayers();supConns.clear();supHit=[];supHover(null);
  if(!supplyOn&&!only)return;
  const halo=dark?'#0b0d0a':'#ffffff';
  for(const side of['blue','red']){
    const R=supRes[side];if(!R)continue;
    if(only&&only.side!==side)continue;
    // each road by its own load: the bottleneck shows red, roads past it show what they themselves carry
    const left=ei=>Math.max(0,1-(R.load.get(ei)||0)/R.cap(ei));
    const road=(f,ei)=>{const c=RG.E[ei].c;supHit.push({side,ei,g:f,bb:gBox(f)});L.polyline(llOf(f),{renderer:supRenderer,color:supCol(left(ei)),weight:SUP_W[c],opacity:.95,lineCap:'round',interactive:false}).addTo(supLayer)};
    const shown=new Set(),uu=only?[only]:units.filter(u=>u.side===side);
    for(const u of uu){const r=R.units.get(u.id);if(!r)continue;
      if(r.ok)for(const w of[r,...(r.extra||[])]){for(const ei of w.chain)if(!shown.has(ei)){shown.add(ei);road(RG.E[ei].g,ei)}road(w.first.g,w.first.e);if(w.dep)road(w.dep.g,w.dep.e)}}
    // waiting to push into taken ground: supply's way so far, then dashed on to the unit
    for(const u of uu){const r=R.units.get(u.id);if(!r||r.ok||!r.wait)continue;
      for(const x of r.wait.live)if(!shown.has(x.e)||x.g!==RG.E[x.e].g){shown.add(x.e);road(x.g,x.e)}
      for(const x of r.wait.rest)L.polyline(llOf(x.g),{renderer:supRenderer,color:'#9a9a9a',weight:3,dashArray:'6 7',opacity:.9,lineCap:'round',interactive:false}).addTo(supLayer)}
    for(const u of uu){const r=R.units.get(u.id);if(!r||!r.conn)continue;const ln=connFrom(u,r);
      supConns.set(u.id,[r,L.polyline(ln,{renderer:supRenderer,color:halo,weight:9,opacity:.8,lineCap:'round',interactive:false}).addTo(supLayer),
        L.polyline(ln,{renderer:supRenderer,color:r.ok?COL[side]:'#9a9a9a',weight:5.5,dashArray:r.ok?null:'6 7',lineCap:'round',interactive:false}).addTo(supLayer)])}
  }
}
/* ---------- testing: hover a road in the supply map mode for what it carries ---------- */
let supHit=[],supHovAt=null,supHovRaf=0,supHovLine=null;
const gBox=g=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let i=0;i<g.length;i+=2){if(g[i]<x0)x0=g[i];if(g[i]>x1)x1=g[i];if(g[i+1]<y0)y0=g[i+1];if(g[i+1]>y1)y1=g[i+1]}return[x0,y0,x1,y1]};
const supTip=document.createElement('div');supTip.className='suptip';supTip.hidden=true;map.getContainer().appendChild(supTip);
// an amount of supply (per combat update), with what it is in infantry brigades if that option is on
const supAmt=(x,w='')=>{const n=+(x/SUP_BRIG).toFixed(1);return`${+x.toFixed(1)}${w}${optSupBr?` (${n} inf. brigade${n===1?'':'s'})`:''}`};
function supHover(pt){
  if(!pt||!supplyOn||!optSupHov||!supHit.length){supTip.hidden=true;if(supHovLine){supHovLine.remove();supHovLine=null}return}
  // the nearest drawn road within 10 px
  const tol=10,ll=map.containerPointToLatLng(pt),d0=map.containerPointToLatLng([pt.x+tol,pt.y+tol]),dx=Math.abs(d0.lng-ll.lng),dy=Math.abs(d0.lat-ll.lat);
  let best=null;
  for(const h of supHit){const b=h.bb;if(ll.lng<b[0]-dx||ll.lng>b[2]+dx||ll.lat<b[1]-dy||ll.lat>b[3]+dy)continue;
    let prev=null;for(let i=0;i<h.g.length;i+=2){const q=map.latLngToContainerPoint([h.g[i+1],h.g[i]]);
      if(prev){const ex=q.x-prev.x,ey=q.y-prev.y,l2=ex*ex+ey*ey||1,t=Math.max(0,Math.min(1,((pt.x-prev.x)*ex+(pt.y-prev.y)*ey)/l2)),d=Math.hypot(pt.x-prev.x-ex*t,pt.y-prev.y-ey*t);
        if(d<=tol&&(!best||d<best.d))best={d,h}}prev=q}}
  if(!best){supTip.hidden=true;if(supHovLine){supHovLine.remove();supHovLine=null}return}
  const{side,ei}=best.h,R=supRes[side],e=RG.E[ei],cap=R.cap(ei),load=R.load.get(ei)||0,av=R.avail&&R.avail.get(ei);
  const users=units.filter(u=>{const r=u.side===side&&R.units.get(u.id);return r&&r.ok&&[r,...(r.extra||[])].some(w=>w.chain.includes(ei)||w.first.e===ei||w.dep&&w.dep.e===ei)});
  supTip.innerHTML=`<b>${RCLS[e.c].n}</b> · <span style="color:${COL[side]}">${side}</span> supply<br>`+
    `Carries up to ${supAmt(cap,' supply')} per combat update<br>In use: ${supAmt(load)} · ${Math.round(100*load/cap)}%<br>`+
    `Room left here: ${supAmt(Math.max(0,cap-load))}`+(av!==undefined?`<br>Tightest stretch from the depot to here: ${Math.round(100*Math.min(1,av))}% free`:'')+
    `<br>Drawn on by ${users.length} unit${users.length===1?'':'s'}`+(users.length?': '+users.slice(0,6).map(u=>esc(uName(u))).join(', ')+(users.length>6?', …':''):'')+
    `<br><span class="dim">road #${ei} · ${dkm(e.len/1000,1)} long</span>`;
  supTip.hidden=false;const W=map.getSize();supTip.style.left=Math.min(pt.x+16,W.x-supTip.offsetWidth-8)+'px';supTip.style.top=Math.min(pt.y+16,W.y-supTip.offsetHeight-8)+'px';
  if(!supHovLine||supHovLine._ei!==ei){if(supHovLine)supHovLine.remove();supHovLine=L.polyline(llOf(e.g),{renderer:supRenderer,color:dark?'#ffffff':'#111',weight:SUP_W[e.c]+5,opacity:.55,interactive:false}).addTo(supLayer);supHovLine._ei=ei;supHovLine.bringToBack()}
}
map.on('mousemove',e=>{supHovAt=e.containerPoint;if(!supHovRaf)supHovRaf=requestAnimationFrame(()=>{supHovRaf=0;supHover(supHovAt)})});
map.on('mouseout',()=>supHover(null));
function drawDepots(){
  depLayer.clearLayers();
  for(const d of depots){
    const mv=ddrag&&ddrag.d===d&&ddrag.moved,at=mv?ddrag.at:d.pos;
    if(mv)L.circle(at,{radius:SUP_RANGE*1000,color:COL[d.side],weight:2,dashArray:'8 7',fillOpacity:.04,interactive:false}).addTo(depLayer);
    const svg=`<svg width="34" height="24" viewBox="0 0 34 24"><rect x="1.5" y="1.5" width="31" height="21" rx="2" fill="${TINT[d.side]}" stroke="${DARK[d.side]}" stroke-width="2"/><line x1="1.5" y1="16" x2="32.5" y2="16" stroke="${DARK[d.side]}" stroke-width="2"/></svg>`;
    L.marker(at,{icon:L.divIcon({className:'depot',html:svg+`<span>${esc(d.name)} depot</span>`,iconSize:[34,24],iconAnchor:[17,12]}),keyboard:false,interactive:false,zIndexOffset:-500}).addTo(depLayer);
  }
}
/* ---------- drag a depot somewhere else (Move tool, instant mode): anywhere on land its side holds ---------- */
let ddrag=null;
function depotAt(e){if(tool!=='pan'||mmode!=='instant')return null;const p=map.mouseEventToLayerPoint(e);
  return depots.find(d=>{const q=lp(d.pos);return Math.abs(p.x-q.x)<=19&&Math.abs(p.y-q.y)<=14})||null}
el.addEventListener('pointerdown',e=>{
  if(e.button!==0||space||e.target.closest('.leaflet-control'))return;const d=depotAt(e);if(!d||unitAt(e))return;
  e.preventDefault();e.stopImmediatePropagation();el.setPointerCapture(e.pointerId);
  const p=map.mouseEventToLayerPoint(e);ddrag={d,p0:p,off:lp(d.pos).subtract(p),at:d.pos,moved:false};
},true);
el.addEventListener('pointermove',e=>{
  if(!ddrag){el.classList.toggle('ondepot',!e.buttons&&!!depotAt(e)&&!unitAt(e));return}
  const p=map.mouseEventToLayerPoint(e);if(!ddrag.moved&&p.distanceTo(ddrag.p0)<4)return;
  if(!ddrag.moved){ddrag.moved=true;el.classList.add('bending')}
  ddrag.at=toLL(p.add(ddrag.off));drawDepots();
  $('hint').textContent=`${ddrag.d.name} depot: it supplies units up to ${dkm(SUP_RANGE,0)} away by road (the circle is that in a straight line).`;
});
const endDdrag=ok=>{
  if(!ddrag)return;const{d,at:to,moved}=ddrag,was=d.pos;ddrag=null;el.classList.remove('bending');if(!moved)return;
  quietUntil=Date.now()+300;
  const no=why=>{drawDepots();if(why)flash(why)};
  if(!ok)return no();
  const T=toW(to),own=holds(d.side,T)||heldTest(d.side)(to[1],to[0]);
  if(!own)return no(`A depot has to stand on ground ${sideName(d.side)} holds.`);
  const go=()=>{if(!depots.includes(d))return;if(shutLL(to))return no(wetLL(to)?'That\u2019s water: put the depot on land.':'Those are mountains: put the depot on lower ground.');
    commit();d.pos=to;drawDepots();supplyTick();save();flash(`${d.name} depot moved ${dkm(map.distance(was,to)/1000,0)}. Supply routes are being worked out again.`)};
  ensureWaterLL([to],0).then(go,go);
};
el.addEventListener('pointerup',()=>endDdrag(true));
el.addEventListener('pointercancel',()=>endDdrag(false));
/* what a unit (or those a headquarters commands) uses an hour out of battle: {idle: standing still, move: marching at its
   speed here}. Linked to a depot, standing still is covered; cut off, a marching unit uses whichever is more (see resupply) */
function supUse(u){
  const o={idle:0,move:0,linked:true},one=x=>{
    if(!(x.brigs||[]).length){if(RANK[x.size]>1)kids(x).forEach(one);return}
    const cut=cutOff(x),gi=groundUse(x,'Idle'),v=speedNow(x)*BAL.supMove/1e4;if(cut||!supRes[x.side]?.units.get(x.id)?.ok)o.linked=false;
    for(const b of x.brigs){const t=bT(b),i=t.use*BAL.supIdle/100+gi;o.idle+=i;o.move+=cut?Math.max(i,v*t.sup):v*t.sup+gi}};
  one(u);return o;
}
// what a unit cut off from supply lives on, and how long it lasts
function idleText(u){
  if(!cutOff(u)||inBattle().has(u.id))return'';const a=agg(u),use=a.use*BAL.supIdle/100+a.n*groundUse(u,'Idle');if(!use)return'';
  return a.sup<=0?' It has no supply left.':` It uses up ${+use.toFixed(1)} supply an hour: ${a.sup/use<48?Math.round(a.sup/use)+' h':(a.sup/use/24).toFixed(1)+' days'} left.`;
}
function supplyLine(u){
  const R=supRes[u.side],r=R&&R.units.get(u.id);
  if(!depots.some(d=>d.side===u.side))return'No supply depot on this side.';
  if(!r)return'Working out its supply route\u2026';
  if(!r.ok)return`<b style="color:#e06a5a">${r.why}</b>`+idleText(u);
  const f=r.need?r.got/r.need:1,amt=`<b style="color:${supCol(f)}">${Math.round(f*100)}%</b> of its needs (${+r.got.toFixed(1)} of ${r.need} a combat update)`;
  return`Supplied from <b style="color:var(--ink)">${esc(r.depot.name)}</b>, ${dkm(r.km,0)} by road: gets ${amt}`+
    (r.extra&&r.extra.length?`, over ${r.extra.length+1} routes`:'')+
    (r.occ?`. It stands on taken ground, so only ${Math.round(OCC_SHARE*100)}% of what it draws (${+r.drawn.toFixed(1)}) reaches it`:'')+
    (r.tight!=null?`. A ${RCLS[RG.E[r.tight].c].n.toLowerCase()} on the way, which carries ${supAmt(R.cap(r.tight),' supply')}, is used up by units nearer the depot, and no other road has room.`:'.');
}
function setSupplyOn(on){
  supplyOn=on;$('supplyTog').textContent='Supply: '+(on?'on':'off');$('supplyTog').setAttribute('aria-pressed',on);$('supplyTog').classList.toggle('on',on);
  supLegend();$('supLegend').hidden=!on;supplyTick();
}
function supLegend(){$('supLegend').innerHTML=`<div class="sup-grad"></div><div class="sup-ends"><span>Plenty left</span><span>None left</span></div><small>What each road carries, in supply per combat update:</small>`+
  RCLS.map((c,i)=>`<span class="sup-w"><i style="height:${SUP_W[i]-1}px"></i>${c.n} · ${supAmt(SUPCAP[i])}</span>`).join('')+
  `<small>A depot supplies units up to ${dkm(SUP_RANGE,0)} away by road. Drag it with the Move tool (instant) to move it. </small>`+
  '<small>Supply flows out from the depot without crossing enemy ground. Units nearest the depot draw first; a road carries less on past them. Colour: the share of each road\'s own capacity still free (red: full, though the units it feeds may still get all they need).</small>'}
supLegend();
$('supplyTog').onclick=()=>{setSupplyOn(!supplyOn);save()};

