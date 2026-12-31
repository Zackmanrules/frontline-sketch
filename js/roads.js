/* ---------- major roads: world-grid tiles, overlay and road-following orders ----------
   roads/index.json lists the tiles; roads/d/ holds every major road in 1-degree tiles, roads/c/ the motorways,
   highways and rural highways in 2-degree tiles for long trips. Tiles load as they're needed and join up at
   shared points (coordinates in 1e-5 degrees). Built from Overture Maps (OpenStreetMap, ODbL). */
const RCLS=[ // cost multiplier: bigger roads are preferred
  {n:'Motorway',c:'#4fa3ff',w:3.6,k:1},
  {n:'Highway',c:'#ff7a3d',w:3.2,k:1},
  {n:'Rural highway',c:'#ffd23f',w:2.6,k:1.15},
  {n:'Main road',c:'#b8e07a',w:1.8,k:1.35}];
const OFF_K=3,MLAT=111320,RCELL=.02,D2M=Math.PI/180;
let RIDX=null,ridxP=null,omode='draw',mmode='instant',fmode='draw',roadsOn=false,roadUnit=null;
const RG={key:new Map(),X:[],Y:[],adj:[],E:[],grid:new Map()}; // the joined network, lon/lat degrees
const rtiles={d:new Map(),c:new Map()};
function roadIndex(){
  return ridxP||(ridxP=fetch('roads/index.json?v='+BUILD).then(r=>{if(!r.ok)throw new Error('no road index');return r.json()}).then(j=>RIDX=j).catch(e=>{ridxP=null;throw e}));
}
async function gunzip(r){
  const b=new Uint8Array(await r.arrayBuffer());
  if(b[0]!==0x1f||b[1]!==0x8b)return b; // the server already unzipped it
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
function loadTile(lv,k){
  const m=rtiles[lv];if(m.has(k))return m.get(k);
  const p=!RIDX.levels[lv].tiles[k]?Promise.resolve(null):fetch(`roads/${lv}/${k}.bin.gz`).then(r=>{if(!r.ok)throw new Error('road tile '+k);return gunzip(r)}).then(B=>addTile(lv,k,B)).catch(e=>{m.delete(k);throw e});
  m.set(k,p);return p;
}
function rnode(x,y){
  const k=x+','+y;let i=RG.key.get(k);
  if(i===undefined){i=RG.X.length;RG.key.set(k,i);RG.X.push(x/1e5);RG.Y.push(y/1e5);RG.adj.push([])}
  return i;
}
function addTile(lv,k,B){
  let i=0;
  const v=()=>{let r=0,s=1,b;do{b=B[i++];r+=(b&127)*s;s*=128}while(b&128);return r},z=()=>{const u=v();return u%2?-(u+1)/2:u/2};
  v();const nn=v(),ne=v(),S=RIDX.levels[lv].deg*1e5,[tx,ty]=k.split('_').map(Number);
  let px=tx*S,py=ty*S;const NX=new Array(nn),NY=new Array(nn),id=new Array(nn);
  for(let n=0;n<nn;n++){px+=z();py+=z();NX[n]=px;NY[n]=py;id[n]=rnode(px,py)}
  const mine=[];
  for(let e=0;e<ne;e++){
    const a=v(),b=v(),c=v(),m=v(),g=[NX[a]/1e5,NY[a]/1e5];let x=NX[a],y=NY[a];
    for(let j=0;j<m;j++){x+=z();y+=z();g.push(x/1e5,y/1e5)}
    g.push(NX[b]/1e5,NY[b]/1e5);const ei=redge(id[a],id[b],c,g);RG.E[ei].lv=lv;RG.E[ei].tk=k;mine.push(ei);
  }
  return {lv,k,edges:mine,layer:null};
}
function redge(a,b,c,g){
  const cum=[0];
  for(let i=2;i<g.length;i+=2)cum.push(cum[cum.length-1]+Math.hypot((g[i]-g[i-2])*MLAT*Math.cos(g[i+1]*D2M),(g[i+1]-g[i-1])*MLAT));
  const ei=RG.E.length,e={a,b,c,g,cum,len:cum[cum.length-1]};RG.E.push(e);RG.adj[a].push(ei);RG.adj[b].push(ei);
  const seen=new Set();
  for(let i=2;i<g.length;i+=2){
    const x0=Math.floor(Math.min(g[i-2],g[i])/RCELL),x1=Math.floor(Math.max(g[i-2],g[i])/RCELL),y0=Math.floor(Math.min(g[i-1],g[i+1])/RCELL),y1=Math.floor(Math.max(g[i-1],g[i+1])/RCELL);
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const k=x+','+y;if(seen.has(k))continue;seen.add(k);let l=RG.grid.get(k);if(!l)RG.grid.set(k,l=[]);l.push(ei)}}
  return ei;
}
// tiles of a level covering a lon/lat box
function tilesIn(lv,x0,y0,x1,y1){
  const d=RIDX.levels[lv].deg,out=[];
  for(let x=Math.floor(x0/d);x<=Math.floor(x1/d);x++)for(let y=Math.floor(y0/d);y<=Math.floor(y1/d);y++)if(RIDX.levels[lv].tiles[x+'_'+y])out.push(x+'_'+y);
  return out;
}
// closest points on roads near (lon,lat), within R metres: one per road stretch, nearest first
function nearRoads(lon,lat,R,max=6){ // the nearest `max` roads within R m
  const kx=MLAT*Math.cos(lat*D2M),out=[],seen=new Set(),rx=Math.ceil(R/kx/RCELL),ry=Math.ceil(R/MLAT/RCELL),cx=Math.floor(lon/RCELL),cy=Math.floor(lat/RCELL);
  for(let i=cx-rx;i<=cx+rx;i++)for(let j=cy-ry;j<=cy+ry;j++)for(const ei of RG.grid.get(i+','+j)||[]){
    if(seen.has(ei))continue;seen.add(ei);
    const e=RG.E[ei],g=e.g;let best=null;
    for(let k=2;k<g.length;k+=2){
      const ax=(g[k-2]-lon)*kx,ay=(g[k-1]-lat)*MLAT,dx=(g[k]-g[k-2])*kx,dy=(g[k+1]-g[k-1])*MLAT,l2=dx*dx+dy*dy,
        t=l2?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l2)):0,d=Math.hypot(ax+dx*t,ay+dy*t);
      if(!best||d<best.d)best={e:ei,d,s:e.cum[k/2-1]+t*(e.cum[k/2]-e.cum[k/2-1])}}
    if(best&&best.d<=R)out.push(best)}
  return out.sort((p,q)=>p.d-q.d).slice(0,max);
}
// stretch of road e from distance s0 to s1 (either direction), as flat [lon,lat,...]
function subRoad(e,s0,s1){
  const {g,cum}=e,lo=Math.min(s0,s1),hi=Math.max(s0,s1),at=s=>{let i=1;while(i<cum.length-1&&cum[i]<s)i++;const t=(s-cum[i-1])/((cum[i]-cum[i-1])||1);return[g[2*i-2]+(g[2*i]-g[2*i-2])*t,g[2*i-1]+(g[2*i+1]-g[2*i-1])*t]};
  const o=[...at(lo)];for(let i=0;i<cum.length;i++)if(cum[i]>lo&&cum[i]<hi)o.push(g[2*i],g[2*i+1]);o.push(...at(hi));
  if(s0>s1){const r=[];for(let i=o.length-2;i>=0;i-=2)r.push(o[i],o[i+1]);return r}
  return o;
}
// load what a trip needs: every road near its ends; for the stretch between, all roads on short trips
// and only the bigger ones on long ones
async function loadFor(sx,sy,tx,ty){
  await roadIndex();
  const span=Math.max(Math.abs(tx-sx),Math.abs(ty-sy)),m=Math.max(.4,span*.25),bx=[Math.min(sx,tx)-m,Math.min(sy,ty)-m,Math.max(sx,tx)+m,Math.max(sy,ty)+m];
  const near=(x,y)=>tilesIn('d',x-.3,y-.3,x+.3,y+.3),jobs=[...near(sx,sy),...near(tx,ty)].map(k=>loadTile('d',k));
  if(span<1.2)jobs.push(...tilesIn('d',...bx).map(k=>loadTile('d',k)));
  else jobs.push(...tilesIn('c',...bx).map(k=>loadTile('c',k)));
  await Promise.all(jobs);
}
// dry: the links between the route's ends and the roads may not cross water (roads may: that's a bridge)
// (fast: by the time it takes at the speeds units make, rather than strongly preferring roads)
async function findRoute(from,to,dry,side,fast,mtn){
  const OFF=fast?1.5:OFF_K,KC=c=>fast?1.5/ROAD_F[c]:RCLS[c].k;
  const sx=from[1],sy=from[0],tx=to[1],ty=to[0];
  await loadFor(sx,sy,tx,ty);if(dry)await ensureWaterLL([from,to],.3);
  const {X,Y,adj,E}=RG,kx=MLAT*Math.cos((sy+ty)/2*D2M),direct=Math.hypot((tx-sx)*kx,(ty-sy)*MLAT);
  // side: keep to that side's own ground (no-man's land and the enemy's are out), except the last 1.5 km to the target
  // (a front sector sits on the very edge of it) and the first 300 m (the unit may be standing just off it)
  const mine=side?heldTest(side):null,okE=new Map(),dk2=(x,y,X2,Y2)=>Math.hypot((x-X2)*kx,(y-Y2)*MLAT);
  const ownAt=(x,y)=>!mine||dk2(x,y,tx,ty)<1500||dk2(x,y,sx,sy)<300||mine(x,y);
  const ownLine=(ax,ay,bx,by)=>{if(!mine)return true;const n=Math.ceil(dk2(ax,ay,bx,by)/200);for(let i=0;i<=n;i++){const t=i/Math.max(1,n);if(!ownAt(ax+(bx-ax)*t,ay+(by-ay)*t))return false}return true};
  const ownPath=g=>{if(!mine)return true;for(let i=2;i<g.length;i+=2)if(!ownLine(g[i-2],g[i-1],g[i],g[i+1]))return false;return true};
  const ownEdge=ei=>{if(!mine)return true;let v=okE.get(ei);if(v===undefined){const g=E[ei].g;v=true;for(let i=2;i<g.length&&v;i+=2)v=ownLine(g[i-2],g[i-1],g[i],g[i+1]);okE.set(ei,v)}return v};
  // the road points to join at either end: within 5 km, or 15 km if none of those will do
  const okWet=(x,y)=>c=>{const q=subRoad(E[c.e],c.s,c.s);return!wetLine([y,x],[q[1],q[0]],40,150,true,mtn)};
  const okOwn=(x,y)=>c=>{const q=subRoad(E[c.e],c.s,c.s);return ownAt(q[0],q[1])&&ownLine(x,y,q[0],q[1])};
  const ends=(x,y)=>{for(const r of[5000,15000]){let C=nearRoads(x,y,r);if(dry)C=C.filter(okWet(x,y));if(mine)C=C.filter(okOwn(x,y));if(C.length)return C}return[]};
  const S=ends(sx,sy),T=ends(tx,ty);
  if(!S.length||!T.length)return null;
  let best={cost:dry&&wetLine(from,to,0,0,true,mtn)||!ownLine(sx,sy,tx,ty)?Infinity:direct*OFF,path:[sx,sy,tx,ty],road:0};
  for(const s of S)for(const t of T)if(s.e===t.e){const e=E[s.e],c=(s.d+t.d)*OFF+Math.abs(s.s-t.s)*KC(e.c);
    if(c<best.cost&&ownPath(subRoad(e,s.s,t.s)))best={cost:c,path:[sx,sy,...subRoad(e,s.s,t.s),tx,ty],road:Math.abs(s.s-t.s)}}
  const n=X.length,g=new Float64Array(n).fill(Infinity),via=new Int32Array(n).fill(-1),seed=new Array(n),goal=new Map(),heap=[];
  const hpush=(f,v)=>{heap.push([f,v]);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}};
  const hpop=()=>{const top=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){const a=2*i+1,b=a+1;let m=i;if(a<heap.length&&heap[a][0]<heap[m][0])m=a;if(b<heap.length&&heap[b][0]<heap[m][0])m=b;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m}}return top};
  const h=v=>.98*Math.hypot((X[v]-tx)*kx,(Y[v]-ty)*MLAT);
  for(const s of S){const e=E[s.e],k=KC(e.c);
    for(const[v,dist]of[[e.a,s.s],[e.b,e.len-s.s]]){const c=s.d*OFF+dist*k;if(c<g[v]&&ownPath(subRoad(e,s.s,v===e.a?0:e.len))){g[v]=c;seed[v]={s,end:v===e.a?0:e.len,road:dist};hpush(c+h(v),v)}}}
  for(const t of T){const e=E[t.e],k=KC(e.c);
    for(const[v,dist]of[[e.a,t.s],[e.b,e.len-t.s]]){const c=t.d*OFF+dist*k,o=goal.get(v);if((!o||c<o.c)&&ownPath(subRoad(e,v===e.a?0:e.len,t.s)))goal.set(v,{c,t,from:v===e.a?0:e.len,road:dist})}}
  const done=new Uint8Array(n);let end=-1,endCost=best.cost;
  while(heap.length){
    const[f,v]=hpop();if(done[v])continue;done[v]=1;if(f>=endCost)break;
    const gl=goal.get(v);if(gl&&g[v]+gl.c<endCost){endCost=g[v]+gl.c;end=v}
    for(const ei of adj[v]){const e=E[ei],w=e.a===v?e.b:e.a,c=g[v]+e.len*KC(e.c);
      if(c<g[w]&&ownEdge(ei)){g[w]=c;via[w]=ei;seed[w]=null;hpush(c+h(w),w)}}
  }
  if(end<0)return best.cost<Infinity?best:null;
  const chain=[];let v=end,road=goal.get(end).road;
  while(!seed[v]){const e=E[via[v]];chain.push([via[v],v]);road+=e.len;v=e.a===v?e.b:e.a}
  const sd=seed[v],path=[sx,sy,...subRoad(E[sd.s.e],sd.s.s,sd.end)];road+=sd.road;
  for(let i=chain.length-1;i>=0;i--){const[ei,w]=chain[i],e=E[ei];path.push(...(e.b===w?e.g:subRoad(e,e.len,0)))}
  const gl=goal.get(end);path.push(...subRoad(E[gl.t.e],gl.from,gl.t.s),tx,ty);
  return {cost:endCost,path,road};
}
// lon/lat path to [lat,lng] points, thinned to about 15 m
function thinPath(f){
  const kx=MLAT*Math.cos(f[1]*D2M),P=[];
  for(let i=0;i<f.length;i+=2){const q=L.point(f[i]*kx,f[i+1]*MLAT);if(!P.length||q.distanceTo(P[P.length-1])>.5)P.push(q)}
  return L.LineUtil.simplify(P,15).map(p=>[+(p.y/MLAT).toFixed(5),+(p.x/kx).toFixed(5)]);
}
let routing=0;
function roadOrder(u,to){
  const n=++routing;flash('Finding a road route\u2026');
  if(shutLL(to,u)){flash(wetLL(to)?'That\u2019s water: pick a spot on land.':'Those are mountains: units can go through by road, but not stop there.');return}
  findRoute(u.pos,to,true,undefined,false,u.mtn).then(r=>{
    if(n!==routing)return;
    if(!r){flash('No way there: no major road nearby, or water or mountains in the way with no road across. Road data covers western Europe and the lower 48 US states so far.');return}
    const pts=thinPath(r.path);if(pts.length<2)return;
    commit();u.order=[u.pos.slice(),...pts.slice(1)];u.exec=false;delete u.pin;if(activeOg)u.og=activeOg;selId=u.id;roadUnit=u;quietUntil=Date.now()+300;renderAll();save();
    const km=pathKm(u.order);flash(r.road?`Road route: ${dkm(km)}, ${dkm(Math.min(km,r.road/1000))} of it on major roads.`:`No useful road: going cross-country, ${dkm(km)}.`);riverNote(u,`Road route: ${dkm(km)}.`);
  },()=>{if(n===routing)flash('Could not load the road data.')});
}
// overlay: the tiles in view, one canvas layer each; all major roads close in, the bigger ones further out
map.createPane('roads').style.zIndex=350;map.getPane('roads').style.pointerEvents='none';
const roadRenderer=L.canvas({pane:'roads',padding:.3}),roadsShown=new Map();
/* what the overlay shows at each zoom: zoomed out, only the bigger roads, their shapes simplified ahead of time to about
   a screen pixel (redrawing every bend of every road on each pan is what made it lag) */
const roadBand=z=>z<=7?{k:'7',maxC:0,tol:700}:z===8?{k:'8',maxC:1,tol:350}:z<=10?{k:'9',maxC:3,tol:80}:{k:'f',maxC:3,tol:0};
function tileLayer(t,band){
  t.layers=t.layers||{};if(t.layers[band.k])return t.layers[band.k];
  // the data has a road as many short pieces, junction to junction (nearly every motorway junction is a ramp): chain
  // pieces of a class end to end into long lines, carrying on through a junction along the straightest piece not yet
  // drawn, so there are far fewer lines to draw and simplifying has room to work
  const by=RCLS.map(()=>[]),{E,adj}=RG;
  for(let c=0;c<=band.maxC;c++){
    const mine=t.edges.filter(ei=>E[ei].c===c),inT=new Set(mine),used=new Set();
    const pts=(ei,from)=>{const g=E[ei].g,o=[];for(let i=0;i<g.length;i+=2)o.push([g[i+1],g[i]]);return E[ei].a===from?o:o.reverse()};
    const free=nd=>{let n=0;for(const ej of adj[nd])if(inT.has(ej)&&!used.has(ej))n++;return n};
    const walk=(ei,from)=>{let l=pts(ei,from),nd=E[ei].a===from?E[ei].b:E[ei].a;used.add(ei);
      for(;;){const p0=l[l.length-2],p1=l[l.length-1],dx=p1[1]-p0[1],dy=p1[0]-p0[0];let nx=-1,bd=-2;
        for(const ej of adj[nd]){if(!inT.has(ej)||used.has(ej))continue;const q=pts(ej,nd),ex=q[1][1]-q[0][1],ey=q[1][0]-q[0][0],
          cs=(dx*ex+dy*ey)/((Math.hypot(dx,dy)*Math.hypot(ex,ey))||1);if(cs>bd){bd=cs;nx=ej}}
        if(nx<0)break;used.add(nx);const q=pts(nx,nd);for(let i=1;i<q.length;i++)l.push(q[i]);nd=E[nx].a===nd?E[nx].b:E[nx].a}
      return l};
    const lines=[];
    // start at loose ends first (odd numbers of pieces left), so lines run end to end
    for(const ei of mine)if(!used.has(ei)){const e=E[ei];if(free(e.a)%2)lines.push(walk(ei,e.a));else if(free(e.b)%2)lines.push(walk(ei,e.b))}
    for(const ei of mine)if(!used.has(ei))lines.push(walk(ei,E[ei].a));
    for(let l of lines){
      // zoomed out, a short line on its own (a ramp, a stub) is under a few pixels: leave it out
      if(band.tol){let d=0;for(let i=1;i<l.length&&d<4*band.tol;i++)d+=Math.hypot((l[i][1]-l[i-1][1])*111320*Math.cos(l[i][0]*D2R),(l[i][0]-l[i-1][0])*111320);if(d<4*band.tol)continue}
      if(band.tol&&l.length>2){const k=Math.cos(l[0][0]*D2R);l=L.LineUtil.simplify(l.map(q=>L.point(q[1]*k,q[0])),band.tol/111320).map(q=>[q.y,q.x/k])}
      by[c].push(l)}
  }
  return t.layers[band.k]=L.layerGroup(by.map((ls,c)=>ls.length&&L.polyline(ls,{renderer:roadRenderer,pane:'roads',color:RCLS[c].c,weight:RCLS[c].w*(t.lv==='c'?.5:1),opacity:.9,interactive:false,smoothFactor:1.2})).filter(Boolean).reverse());
}
let roadsSeq=0;
async function drawRoads(){
  const n=++roadsSeq,z=map.getZoom(),want=new Set();
  if(roadsOn&&z>=6){
    try{await roadIndex()}catch(e){flash('Could not load the road data.');return}
    // the tiles over the view, nearest the middle first, up to 160 (a wide screen at zoom 6 needs about that many)
    const lv=z>=9?'d':'c',b=map.getBounds().pad(.1),c=map.getCenter(),dg=RIDX.levels[lv].deg,
      dc=k=>{const[x,y]=k.split('_').map(Number);return Math.hypot((x+.5)*dg-c.lng,(y+.5)*dg-c.lat)},
      ks=tilesIn(lv,b.getWest(),b.getSouth(),b.getEast(),b.getNorth()).sort((p,q)=>dc(p)-dc(q)).slice(0,160);
    const ts=await Promise.all(ks.map(k=>loadTile(lv,k).catch(()=>null)));
    if(n!==roadsSeq)return;
    const band=roadBand(z);
    for(const t of ts)if(t){want.add(t);const l=tileLayer(t,band),o=roadsShown.get(t);if(o!==l){o?.remove();roadsShown.set(t,l.addTo(map))}}
  }
  for(const[t,l]of roadsShown)if(!want.has(t)){l.remove();roadsShown.delete(t)}
}
map.on('moveend',()=>{if(roadsOn||roadsShown.size)drawRoads()});
function setRoadsOn(on){
  roadsOn=on;$('roadsTog').textContent='Major roads: '+(on?'on':'off');$('roadsTog').setAttribute('aria-pressed',on);$('roadsTog').classList.toggle('on',on);
  $('roadLegend').hidden=!on;drawRoads();
}
$('roadLegend').innerHTML=RCLS.map(c=>`<span><i style="background:${c.c};height:${Math.max(2,c.w)}px"></i>${c.n}</span>`).join('')+'<small>Zoom in to see main roads. Western Europe and the US so far · Overture Maps / © OpenStreetMap</small>';
$('roadsTog').onclick=()=>{setRoadsOn(!roadsOn);save()};
// territory shading on or off (just the sides' ground: the zones of advance are drawn separately and stay)
function setShade(on){shadeOn=on;$('shadeTog').textContent='Territory shading: '+(on?'on':'off');$('shadeTog').setAttribute('aria-pressed',on);$('shadeTog').classList.toggle('on',on);map.getPane('ground').style.display=on?'':'none'}
$('shadeTog').onclick=()=>{setShade(!shadeOn);save()};
function setOmode(m){
  omode=m;roadUnit=null;
  document.querySelectorAll('[data-omode]').forEach(b=>b.classList.toggle('on',b.dataset.omode===m));
  if(tool==='order'){m==='roads'?map.dragging.enable():map.dragging.disable();el.classList.toggle('draw',m!=='roads');$('hint').textContent=toolHint()}
  if(m==='roads')roadIndex().catch(()=>flash('Could not load the road data.'));
}
document.querySelectorAll('[data-omode]').forEach(b=>b.onclick=()=>{setOmode(b.dataset.omode);save()});
// the Move tool: instant (drag a unit to set it down elsewhere) or order (draw its path, as the Order tool does, and it sets off at once)
function setMmode(m){mmode=m==='order'?'order':'instant';document.querySelectorAll('[data-mmode]').forEach(b=>b.classList.toggle('on',b.dataset.mmode===mmode));if(tool==='pan')$('hint').textContent=toolHint()}
document.querySelectorAll('[data-mmode]').forEach(b=>b.onclick=()=>{setMmode(b.dataset.mmode);save()});
// the Frontline tool: draw (outline ground, bend fronts) or trace (right-drag along the edge of taken ground to put a front there)
function setFmode(m){fmode=m==='trace'?'trace':'draw';document.querySelectorAll('[data-fmode]').forEach(b=>b.classList.toggle('on',b.dataset.fmode===fmode));
  if(tool==='front'){fmode==='trace'?map.dragging.enable():map.dragging.disable();el.classList.toggle('draw',fmode!=='trace');$('hint').textContent=toolHint()}}
document.querySelectorAll('[data-fmode]').forEach(b=>b.onclick=()=>{setFmode(b.dataset.fmode);save()});
// Roads mode: left-click picks the unit, right-click sends it; runs before the drawing handlers
el.addEventListener('pointerdown',e=>{
  if(tool!=='order'||omode!=='roads'||(e.button!==0&&e.button!==2)||space||e.target.closest('.leaflet-control'))return;
  const u=unitAt(e);
  if(e.button===0){if(!u)return;e.stopImmediatePropagation();roadUnit=u;selId=u.id;renderAll();flash(`${uName(u)} selected. Right-click where it should go.`);return}
  e.preventDefault();e.stopImmediatePropagation();
  if(!roadUnit||!units.includes(roadUnit)){if(u){roadUnit=u;selId=u.id;renderAll();flash(`${uName(u)} selected. Right-click where it should go.`)}else flash('Left-click a unit first.');return}
  if(u===roadUnit){if(u.order){commit();u.order=null;renderAll();save();flash('Order cancelled.')}return}
  const q=map.mouseEventToLatLng(e);roadOrder(roadUnit,[+q.lat.toFixed(5),+q.lng.toFixed(5)]);
},true);
const toolHint=()=>tool==='order'&&omode==='roads'?'Roads: left-click a unit, then right-click where it should go; it follows the major roads. Drag to pan.':tool==='front'&&fmode==='trace'?'Trace edge: right-drag along the edge of ground your side has taken to put a front on it (any length, no unit). Drag to pan.':tool==='pan'&&mmode==='order'?'Order move: drag from a unit to draw its path; it sets off at once. Drag an order\u2019s end to move or extend it. Right-drag on the map to draw the selected unit\u2019s defensive line. Drag empty ground to pan.':TOOLS.find(x=>x.id===tool).hint;

