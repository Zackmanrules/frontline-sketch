/* ---------- rendering ---------- */
function arrowOn(g,latlngs,c,w,dash){
  const pts=latlngs.map(lp),end=pts[pts.length-1],hl=w*3.3,hw=w*1.85;
  let back=pts[0];
  for(let i=pts.length-1;i>=0;i--){if(end.distanceTo(pts[i])>=hl+2){back=pts[i];break}}
  const d=end.subtract(back),len=Math.hypot(d.x,d.y)||1,u=L.point(d.x/len,d.y/len),n=L.point(-u.y,u.x);
  const baseP=end.subtract(u.multiplyBy(hl));
  const body=latlngs.slice(0,-1).filter((q,i)=>pts[i].distanceTo(end)>hl-4).concat([ll(baseP)]);
  L.polyline(body,{color:halo(),weight:w+4,opacity:.65,interactive:false}).addTo(g);
  L.polyline(body,{color:c,weight:w,dashArray:dash,lineCap:dash?'butt':'round',interactive:false}).addTo(g);
  L.polygon([ll(end),ll(baseP.add(n.multiplyBy(hw))),ll(baseP.subtract(n.multiplyBy(hw)))],{color:halo(),weight:2,opacity:.8,fillColor:c,fillOpacity:1,interactive:false}).addTo(g);
}
/* half-length of a split bar: a fixed distance on the ground (3 km), kept between 6 and 30 px */
const halo=()=>dark?'#0e100d':'#fff';
function barHalf(E){const mpp=map.distance(ll(E),ll(E.add(L.point(100,0))))/100;return Math.max(6,600/mpp)} // 600 m each side of the line: zooms with the map
function build(f){
  const g=L.layerGroup(),c=COL[f.side],sel=f.id===selId,latlngs=f.pts;
  {
    if(f.type==='front'||f.type==='dfront'||f.type==='efront'){
      const pts=latlngs.map(lp),df=f.type==='dfront';
      L.polyline(latlngs,{color:halo(),weight:9,opacity:.65,interactive:false}).addTo(g);
      const ticks=[],dir=f.flip?-1:1;
      walk(pts,14,7,(p,[dx,dy])=>{const n=L.point(-dy*dir*8,dx*dir*8);ticks.push([ll(p),ll(p.add(n))])});
      L.polyline(ticks,{color:c,weight:3,interactive:false,lineCap:'butt'}).addTo(g);
      L.polyline(latlngs,{color:c,weight:4.5,dashArray:df?'12 5':null,lineCap:df?'butt':'round',interactive:false}).addTo(g);
      {const arc=arcs(pts);for(const u of secUnits(f)){const[a,b]=secArcs(u,pts,arc);
        drawSector(g,subPath(pts,arc,a,b),f,u.id===selId?'#ffd84a':dark?TINT[f.side]:DARK[f.side],u.id===selId?4.5:3.5,true)}}
      if(!f.closed&&!df)for(const end of[0,1]){
        const E=end?pts[pts.length-1]:pts[0];
        // the other front that meets this one end-to-end here; only one of the two draws the bar
        let o=null,oEnd=0;
        for(const x of feats){if(x===f||x.type!=='front'||x.side!==f.side||x.closed)continue;
          if(lp(x.pts[0]).distanceTo(E)<1.5){o=x;oEnd=0;break}
          if(lp(x.pts[x.pts.length-1]).distanceTo(E)<1.5){o=x;oEnd=1;break}}
        if(!o||o.id<f.id)continue;
        const away=(P,fromEnd)=>{const Q=fromEnd?P.slice().reverse():P;let d=0;for(let i=1;i<Q.length;i++){d+=Q[i].distanceTo(Q[i-1]);if(d>=20)return Q[i]}return Q[Q.length-1]};
        const a=away(pts,end),b=away(o.pts.map(lp),oEnd);
        const v=E.subtract(a).add(b.subtract(E)),len=Math.hypot(v.x,v.y)||1,h=barHalf(E),n=L.point(-v.y/len*h,v.x/len*h);
        const bar=[ll(E.add(n)),ll(E.subtract(n))];
        L.polyline(bar,{color:dark?'#0e100d':'#fff',weight:Math.min(13,h*.45+3),opacity:.95,interactive:false,lineCap:'round'}).addTo(g);
        L.polyline(bar,{color:dark?'#f3efdc':'#111',weight:Math.min(6.5,h*.2+1.5),interactive:false,lineCap:'round'}).addTo(g);
      }
    }else arrowOn(g,latlngs,c,6);
    if(sel)L.polyline(latlngs,{color:dark?'#f3efdc':'#111',weight:1.5,dashArray:'4 6',interactive:false}).addTo(g);
    L.polyline(latlngs,{color:'#000',opacity:0,weight:18}).addTo(g); // hit area
  }
  g.eachLayer(l=>l.on('click',e=>{L.DomEvent.stopPropagation(e);hit(f.id)}));
  return g;
}
function unitSVG(k,sz,s){
  const d=DARK[s];let inner='';
  if(k!=='arm')inner+=`<path d="M6 13L46 39M46 13L6 39" stroke="${d}" stroke-width="1.7"/>`;
  if(k!=='inf')inner+=`<rect x="13" y="18.5" width="26" height="15" rx="7.5" fill="none" stroke="${d}" stroke-width="2"/>`;
  const ech=`<text x="26" y="10.5" text-anchor="middle" font-size="11.5" font-weight="700" font-family="Inter,sans-serif" fill="${d}" stroke="#fff" stroke-width="2.5" paint-order="stroke">${sz}</text>`;
  return `<svg width="52" height="41" viewBox="0 0 52 41">${ech}<rect x="6" y="13" width="40" height="26" fill="${TINT[s]}" stroke="${d}" stroke-width="2.2"/>${inner}</svg>`;
}
// the symbol turns to the way the unit faces (its box's facing: where it's heading, or across its front), its top
// (the size mark) forward; screen degrees clockwise from up. The label stays level.
function uDeg(u){let a;try{const b=boxOf(u);a=b?b.face:faceOf(u)}catch(e){a=Math.PI/2}return Math.round(90-a*180/Math.PI)}
const uRot=d=>`transform:rotate(${d}deg)`;
// a unit's order; a holding attack's has a zigzag in the middle (the map sign for "fix"), since nobody walks it
function orderArrow(g,u){const P=[u.pos,...u.order.slice(1)];arrowOn(g,isPin(u)?zigzag(P):P,COL[u.side],4,u.exec?null:'9 6')}
function zigzag(lls){
  const P=lls.map(lp),arc=arcs(P),tot=arc[arc.length-1],n=5,w=Math.min(12,tot*.4/n);if(w<5)return lls;
  const s0=(tot-n*w)*.45,out=subPath(P,arc,0,s0);
  for(let i=0;i<n;i++){const[a,b]=(q=>[q[0],q[q.length-1]])(subPath(P,arc,s0+i*w,s0+(i+1)*w)),d=b.subtract(a),l=Math.hypot(d.x,d.y)||1,h=(i%2?-1:1)*w*.8;
    out.push(L.point((a.x+b.x)/2-d.y/l*h,(a.y+b.y)/2+d.x/l*h))}
  return[...out,...subPath(P,arc,s0+n*w,tot)].map(ll);
}
function buildUnit(u){
  const g=L.layerGroup(),ag=L.layerGroup().addTo(g);g._a=ag;
  if(u.order&&u.order.length>1&&!u._oext)orderArrow(ag,u);
  const icon=L.divIcon({className:'unit-icon',iconSize:[62,82],iconAnchor:[31,31],
    html:`<div class="u${u.id===selId||picked.has(u.id)?' sel':''}${u.parent?' sub':''}" data-id="${esc(u.id)}"><i style="${uRot(u._deg=uDeg(u))}">${unitSVG(u.kind,u.size,u.side)}</i><span>${esc(uShort(u))}</span></div>`});
  const m=L.marker(u.pos,{icon,keyboard:false,zIndexOffset:u.id===selId||picked.has(u.id)?1000:0}).addTo(g);g._m=m;
  m.on('click',e=>{
    if(tool==='pan'&&e.originalEvent?.shiftKey)return; // (adding to the selection: done on the way down)
    if(tool==='erase'){commit();removeUnit(u.id);renderAll();save()}
    else if(tool==='pan'||tool==='unit'){selId=u.id;renderAll()}
  });
  return g;
}
const cmdLayer=L.layerGroup().addTo(map);
/* ---------- splitting a division into its brigades, and merging them back ---------- */
const MAX_BRIGS=4;
function detachBrig(d,bid){
  const b=(d.brigs||[]).find(x=>x.id===bid);if(!b)return;
  commit();d.brigs=d.brigs.filter(x=>x!==b);
  const n=units.filter(u=>u.side===d.side&&u.kind===b.kind&&u.size==='X').reduce((m,u)=>Math.max(m,u.num),0)+1;
  // set it down beside the division, on the first spot that isn't on top of another unit
  const c=lp(d.pos),spots=[[52,0],[-52,0],[0,58],[52,58],[-52,58],[0,-58],[104,0],[-104,0]];
  const free=spots.map(([x,y])=>c.add(L.point(x,y))).find(q=>units.every(o=>lp(o.pos).distanceTo(q)>40))||c.add(L.point(52,0));
  const nu={id:newId(),side:d.side,kind:b.kind,size:'X',num:n,parent:d.id,...(d.mtn?{mtn:true}:{}),pos:toLL(free),order:null,brigs:[{...b,i:1}]};
  units.push(nu);selId=nu.id;renderAll();save();
  flash(`${uName(nu)} detached from ${uName(d)}. Rejoin in its panel sends it back, or drag it onto the division.`);
}
function mergeInto(bu,d){
  if((d.brigs||[]).length>=MAX_BRIGS){flash(`${uName(d)} already has ${MAX_BRIGS} brigades.`);return false}
  const b={...bu.brigs[0]},used=new Set(d.brigs.map(x=>x.i));let i=1;while(used.has(i))i++;b.i=i;
  d.brigs=[...d.brigs,b].sort((x,y)=>x.i-y.i);
  removeUnit(bu.id);selId=d.id;
  flash(`${uName(bu)} merged into ${uName(d)}.`);return true;
}
function removeUnit(id){units=units.filter(x=>x.id!==id);for(const c of units)if(c.parent===id)c.parent=null;if(selId===id)selId=null}
function drawUnit(u){ugroups.get(u.id)?.remove();ugroups.set(u.id,buildUnit(u).addTo(map))}
/* while a unit is on the move: shift its existing marker and redraw only its arrow (rebuilding the icon every frame flickers) */
// has u moved at least px screen pixels since this was last true for `tag`? (a sub-pixel move still costs a repaint)
function movedPx(u,tag,px){const q=map.project(u.pos),z=map.getZoom(),o=u['_px'+tag];
  if(o&&o.z===z&&Math.abs(q.x-o.x)<px&&Math.abs(q.y-o.y)<px)return false;u['_px'+tag]={x:q.x,y:q.y,z};return true}
function moveUnit(u){
  if(u===orderUnit)orderPreview();
  const g=ugroups.get(u.id);if(!g||!g._m)return drawUnit(u);
  // placed to a fraction of a pixel: Leaflet's own setLatLng snaps to whole ones, which shows as judder at marching speed
  if(!u.exec)g._m.setLatLng(u.pos);
  else if(movedPx(u,'m',.2)){g._m._latlng=L.latLng(u.pos);if(g._m._icon)L.DomUtil.setPosition(g._m._icon,map.project(u.pos).subtract(map.getPixelOrigin()))}
  const d=uDeg(u);if(d!==u._deg){u._deg=d;const el=g._m.getElement()?.querySelector('.u>i');if(el)el.style.transform=`rotate(${d}deg)`}
  if(u._oext)return; // its order's end is being dragged: the preview stands in for the arrow
  // the arrow only once the unit has moved 10 px on screen (or its order changed): its tail is under the symbol, and each
  // change to it repaints the fronts, which share its layer
  const at=map.latLngToLayerPoint(u.pos),z=map.getZoom(),key=u.order&&u.order.length+'|'+u.exec+'|'+z;
  if(g._ap&&g._ak===key&&Math.abs(at.x-g._ap.x)<10&&Math.abs(at.y-g._ap.y)<10)return;
  g._ap=at;g._ak=key;g._a.clearLayers();
  if(u.order&&u.order.length>1)orderArrow(g._a,u);
}
/* the gray zone: wherever a Blue front and a Red front face each other (within ~15 km),
   shade the strip between them. Each pair is clipped to the stretch where they overlap,
   so split fronts on either side still pair up piece by piece. */
function subPath(P,arc,s1,s2){
  const at=s=>{for(let i=1;i<P.length;i++)if(arc[i]>=s){const t=(s-arc[i-1])/((arc[i]-arc[i-1])||1);return[i,L.point(P[i-1].x+(P[i].x-P[i-1].x)*t,P[i-1].y+(P[i].y-P[i-1].y)*t)]}return[P.length-1,P[P.length-1]]};
  const[i1,a]=at(s1),[i2,b]=at(s2);return[a,...P.slice(i1,i2),b];
}
/* ---------- fronts: names and unit sectors ---------- */
function nameFronts(){
  let n=feats.filter(f=>f.type==='front').reduce((m,f)=>Math.max(m,+((f.name||'').match(/^Front (\d+)$/)||[0,0])[1]),0);
  for(const f of feats)if(f.type==='front'&&!f.name)f.name='Front '+(++n);
}
/* drop sectors whose front is gone or belongs to the other side */
function cleanSectors(){
  for(const u of units){const f=u.sector&&feats.find(x=>x.id===u.sector.front);
    if(u.sector&&(!f||f.side!==u.side||!(f.type==='front'||f.type==='efront'||f.type==='dfront'&&f.unit===u.id)))u.sector=null}
  if(feats.some(f=>f.type==='dfront'))feats=feats.filter(f=>f.type!=='dfront'||units.some(u=>u.id===f.unit&&u.sector&&u.sector.front===f.id));
}
const secUnits=f=>units.filter(u=>u.sector&&u.sector.front===f.id);
/* a sector's [start,end] arc positions (px) on front polyline P */
function secArcs(u,P,arc){const a=project(P,arc,lp(u.sector.a)).s,b=project(P,arc,lp(u.sector.b)).s;return a<b?[a,b]:[b,a]}
const mppAt=q=>map.distance(ll(q),ll(q.add(L.point(100,0))))/100;
/* where would unit u's sector go if dropped at arc position s on front f? null if that spot is taken */
function sectorFor(u,f,s){
  const P=f.pts.map(lp),arc=arcs(P),tot=arc[arc.length-1];
  const held=secUnits(f).filter(o=>o!==u).map(o=>{const[a,b]=secArcs(o,P,arc);return{o,a,b}}),taken=held.map(h=>[h.a,h.b]);
  if(s<0||s>tot)return null;
  // dropped on a stretch someone already holds: everyone on that unbroken stretch shares it equally,
  // in the order they stand along the front (the newcomer goes where it was dropped)
  if(held.some(h=>s>=h.a&&s<=h.b)){
    held.sort((x,y)=>x.a-y.a);let A=Infinity,B=-Infinity;const blk=[];
    const i=held.findIndex(h=>s>=h.a&&s<=h.b);let lo=i,hi=i;
    while(lo>0&&held[lo-1].b>=held[lo].a-2)lo--;
    while(hi<held.length-1&&held[hi+1].a<=held[hi].b+2)hi++;
    for(let k=lo;k<=hi;k++){blk.push(held[k]);A=Math.min(A,held[k].a);B=Math.max(B,held[k].b)}
    const order=blk.map(h=>({u:h.o,m:(h.a+h.b)/2}));order.push({u,m:s,me:true});order.sort((x,y)=>x.m-y.m);
    const w=(B-A)/order.length;if(w<3)return null;
    let mine=null;const others=[];
    order.forEach((x,k)=>{const p={u:x.u,s1:A+k*w,s2:A+(k+1)*w};if(x.me)mine=p;else others.push(p)});
    return{f,P,arc,s1:mine.s1,s2:mine.s2,others};
  }
  const want=frontageKm(u)*1000/mppAt(project(P,arc,P[0]).q);
  // water on the front can't be held: dropped on it, go to the land on whichever side of its middle the mouse is
  const mpp=mppAt(P[0]),pad=Math.max(.5,120/mpp)+60/mpp,run=wetRunAt(P,arc,s,u);let dir=0;
  if(run){dir=s<(run[0]+run[1])/2?-1:1;s=dir<0?run[0]-pad:run[1]+pad;if(s<0||s>tot)return null}
  const W=wetStretches(P,arc,s-want*1.6,s+want*1.6,u).map(([a,b])=>[a-pad,b+pad]);
  // still within reach of water: step off it, the same way (or to the nearer side)
  for(let k=0;k<6;k++){const w=W.find(([a,b])=>s>a&&s<b);if(!w)break;const d=dir||(s-w[0]<w[1]-s?-1:1);s=d<0?w[0]-.01:w[1]+.01}
  if(s<0||s>tot||W.some(([a,b])=>s>a&&s<b))return null;
  taken.push(...W);
  let lo=0,hi=tot;
  for(const[a,b]of taken){if(b<=s)lo=Math.max(lo,b);if(a>=s)hi=Math.min(hi,a)}
  let s1=s-want/2,s2=s+want/2;
  if(s1<lo){s2+=lo-s1;s1=lo}if(s2>hi){s1-=s2-hi;s2=hi}s1=Math.max(lo,s1);
  if(s2-s1<3)return null;
  return{f,P,arc,s1,s2,others:[]};
}
/* offset a path toward a front's own side (away from the teeth) by d px */
function behind(Q,f,d){const dir=f.flip?-1:1;return Q.map((q,i)=>{const a=Q[Math.max(0,i-1)],b=Q[Math.min(Q.length-1,i+1)],v=b.subtract(a),l=Math.hypot(v.x,v.y)||1;return q.add(L.point(v.y*dir/l*d,-v.x*dir/l*d))})}
/* where a unit holding a sector stands: FRONT_M metres behind the middle of it (real metres, whatever the zoom), on its
   side's ground and not in water or mountains; where that can't be, a bit nearer or further, or along from the middle */
const FRONT_M=500;
function frontSpot(u){
  const f=u.sector&&feats.find(x=>x.id===u.sector.front);if(!f||f.pts.length<2)return null;
  const P=f.pts.map(toW),cum=[0];for(let i=1;i<P.length;i++)cum.push(cum[i-1]+len(sub(P[i],P[i-1])));
  const at=s=>{s=Math.max(0,Math.min(cum[cum.length-1],s));let i=1;while(i<P.length-1&&cum[i]<s)i++;return add(P[i-1],sub(P[i],P[i-1]),(s-cum[i-1])/((cum[i]-cum[i-1])||1))};
  const a=projW(P,toW(u.sector.a)).s,b=projW(P,toW(u.sector.b)).s,lo=Math.min(a,b),hi=Math.max(a,b),k=kAt(at((a+b)/2)),sg=f.flip?-1:1;
  for(const t of[.5,.4,.6,.3,.7,.2,.8]){const s=lo+(hi-lo)*t,m=at(s);
    for(const d of[FRONT_M,300,800,1200,1800,2500])for(const r of[400,1500,4000]){ // (the way the line runs there: close by, then wider round a bend)
      const v=unit(sub(at(s+r*k),at(s-r*k))),q=add(m,[-v[1],v[0]],sg*d*k);
      if(holds(u.side,q)&&!shutLL(fromW(q),u)&&projW(P,q).d>Math.min(d,300)*.6*k)return fromW(q)}}
  return null;
}
// units holding a sector but standing off it (they used to stop a distance that depended on the zoom) are put in place, orders and all
function tidyFronts(){
  const busy=inBattle();
  for(const u of units){if(!u.sector||u.going||u.retreat||busy.has(u.id)||(u.exec&&!u.pin))continue;
    const q=frontSpot(u);if(!q||map.distance(q,u.pos)<300)continue;
    if(u.order&&u.order.length>1){const P=fromHere(u.order.map(lp),lp(q)).map(toLL);if(P.length>1){P[0]=q.slice();u.order=P}else u.order[0]=q.slice()}
    u.pos=q}
}
function drawSector(g,Q,f,color,w,casing){
  if(Q.length<2)return;
  const B=behind(Q,f,9).map(ll),cap=(i,j)=>{const v=Q[j].subtract(Q[i]),l=Math.hypot(v.x,v.y)||1,dir=f.flip?-1:1,n=L.point(v.y*dir/l,-v.x*dir/l);return[ll(Q[i].add(n.multiplyBy(2))),ll(Q[i].add(n.multiplyBy(16)))]};
  const caps=[cap(0,1),cap(Q.length-1,Q.length-2)];
  if(casing){L.polyline(B,{color:halo(),weight:w+4,opacity:.7,interactive:false}).addTo(g);L.polyline(caps,{color:halo(),weight:6,opacity:.7,interactive:false,lineCap:'butt'}).addTo(g)}
  L.polyline(B,{color,weight:w,interactive:false}).addTo(g);
  L.polyline(caps,{color,weight:2.5,interactive:false,lineCap:'butt'}).addTo(g);
}
const sectorKm=(u,f)=>{const P=f.pts.map(lp),arc=arcs(P),[a,b]=secArcs(u,P,arc);return pathKm(subPath(P,arc,a,b).map(ll))};
/* nearest front of a given side to layer point p, within maxD px */
function frontNear(p,side,maxD){
  let best=null;
  for(const f of feats){if((f.type!=='front'&&f.type!=='efront')||f.side!==side)continue;const P=f.pts.map(lp),arc=arcs(P),pr=project(P,arc,p);if(pr.d<maxD&&(!best||pr.d<best.pr.d))best={f,P,arc,pr}}
  return best;
}
function loadScenario(sc,quiet){
  if(!SCENARIO_DATA[sc.data]){flash(`Loading ${sc.name}\u2026`);ensureData(sc.data).then(()=>loadScenario(sc,quiet),()=>flash('Could not load that scenario.'));return}
  if(!quiet)commit();setFrom(null);
  useTheater(sc.data);const d=SCENARIO_DATA[sc.data];terr={blue:structuredClone(d.blue),red:structuredClone(d.red)};terrMod={blue:new Set(),red:new Set()};marks={tags:[],splits:[]};claims={blue:[],red:[]};ogroups=[];activeOg=null;battles=[];nextCombatH=null;battleSel=null;contacts=[];touching=new Set();
  feats=[];setRunning(false);clockH=0;gains={blue:[],red:[]};epoch=sc.start?Date.parse(sc.start+'Z')-6*3600e3:null;showClock();setTemplates(templates.filter(t=>!isStd(t)));BAL.fuelKm=scenFuel(sc.data);balShow();units=normalize(d.oob?oobUnits(d.oob):sc.units.map(u=>({...u})));selId=null;depots=structuredClone(d.depots||sc.depots||[]);supRes={blue:null,red:null};supSig='';supSeq++;drawDepots();resetGround();if(d.oob)manFronts();if(sc.orders)openingOrders(d.orders);
  map.setView([sc.view[0],sc.view[1]],sc.view[2]);renderAll();save();
  // the lines face each other from the start: those contacts are nothing new
  if(d.oob){checkContacts();contacts=[];battlesUi();save()}
  if(!quiet)flash(`Loaded: ${sc.name}. Ctrl+Z to undo.`);
}
/* a scenario's order of battle: [side, group, headquarters or null, units]; a headquarters is [name, short, kind, number, lat, lon],
   a unit [name, short, kind, size, number, brigades (i, m, a), lat, lon, men %, supply %, organisation %, holds the front?] */
function oobUnits(oob){
  const out=[],BK={i:'inf',m:'mech',a:'arm'};
  for(const[side,grp,hq,us]of oob){let parent=null;
    if(hq){const[nm,sh,kind,num,la,lo]=hq;parent=newId();out.push({id:parent,side,kind,size:'XXX',num,nm,sh,grp,parent:null,pos:[la,lo],order:null,brigs:[]})}
    for(const[nm,sh,kind,size,num,b,la,lo,mp,sup,org,front]of us)
      out.push({id:newId(),side,kind,size,num,nm,sh,...(parent?{}:{grp}),parent,pos:[la,lo],order:null,...(front?{toFront:true}:{}),
        brigs:[...b].map((c,i)=>{const x=newBrig(BK[c],i+1);x.mp=Math.round(x.mp*mp/100);x.sup=Math.round(x.sup*sup/100);x.org=org;return x})})}
  return out;
}
// units that start on the front: each takes the stretch nearest it, up to its front width, sharing where they stand close
function manFronts(){
  const by=new Map();
  for(const u of units){if(!u.toFront)continue;delete u.toFront;const W=toW(u.pos);let best=null;
    for(const f of feats){if(f.type!=='front'||f.side!==u.side)continue;const P=f._mp||(f._mp=f.pts.map(toW)),r=projW(P,W);if(!best||r.d<best.d)best={f,d:r.d,s:r.s,k:kAt(W)}}
    if(!best)continue;let l=by.get(best.f);if(!l)by.set(best.f,l=[]);l.push({u,s:best.s,k:best.k})}
  for(const[f,l]of by){
    const P=f._mp,cum=[0];for(let i=1;i<P.length;i++)cum.push(cum[i-1]+len(sub(P[i],P[i-1])));const tot=cum[cum.length-1];
    const at=s=>{let i=1;while(i<P.length-1&&cum[i]<s)i++;const t=(s-cum[i-1])/((cum[i]-cum[i-1])||1);return add(P[i-1],sub(P[i],P[i-1]),Math.max(0,Math.min(1,t)))};
    l.sort((a,b)=>a.s-b.s);
    l.forEach((x,i)=>{const h=frontageKm(x.u)*500*x.k,a=Math.max(0,x.s-h,i?(l[i-1].s+x.s)/2:0),b=Math.min(tot,x.s+h,i<l.length-1?(x.s+l[i+1].s)/2:tot);
      if(b-a<1500*x.k)return;
      x.u.sector={front:f.id,a:fromW(at(a)),b:fromW(at(b))};
      x.u.pos=frontSpot(x.u)||x.u.pos});
    }
  for(const f of feats)delete f._mp;
}
/* a scenario's opening orders, drawn but not started: [order group, [[unit's short name, [[lat, lon], ...] or 0]]]; 0 is a
   holding attack on the nearest enemy sector in reach (none if there isn't one) */
function openingOrders(list){
  for(const[name,l]of list||[]){const g={id:newId(),name};ogroups.push(g);
    for(const[sh,way]of l){const u=units.find(x=>x.side==='blue'&&x.sh===sh&&x.size!=='XXX');if(!u)continue;
      if(way)u.order=[u.pos.slice(),...way.map(p=>p.slice())];
      else{let best=null;
        for(const D of units){if(D.side===u.side||pinWhy(u,D))continue;const S=secLine(D),r=projW(S,toW(u.pos));if(!best||r.d<best.d)best={d:r.d,D,q:r.q}}
        if(!best)continue;u.order=[u.pos.slice(),fromW(best.q)];u.pin=best.D.id}
      u.og=g.id}}
}
// with a lot of units on the map, symbols shrink as it zooms out: headquarters less than the divisions under them
const CROWD=80;
function crowd(){const z=map.getZoom(),c=map.getContainer().classList,on=units.length>CROWD;
  c.toggle('far',on&&z<6.5);c.toggle('mid',on&&z>=6.5&&z<7.5);c.toggle('near',on&&z>=7.5&&z<8.5)}
function renderAll(){
  syncPicked();
  // a unit that stopped on its way to a sector (order cancelled or cut short) doesn't hold it
  for(const u of units)if(u.going&&!(u.exec&&u.order)){delete u.going;u.sector=null}
  nameFronts();cleanSectors();cleanPins();showClock();ordersPanel();multiBar();
  drawGains();
  for(const g of groups.values())g.remove();groups.clear();
  for(const g of ugroups.values())g.remove();ugroups.clear();
  for(const f of feats)groups.set(f.id,build(f).addTo(map));
  crowd();for(const u of units)drawUnit(u);
  cmdLayer.clearLayers();
  const su=byId(selId);
  if(su){
    for(const c of kids(su))L.polyline([su.pos,c.pos],{color:DARK[su.side],weight:2,dashArray:'2 6',opacity:.9,interactive:false}).addTo(cmdLayer);
    const p=byId(su.parent);if(p)L.polyline([p.pos,su.pos],{color:DARK[su.side],weight:1.5,dashArray:'2 6',opacity:.5,interactive:false}).addTo(cmdLayer);
  }
  panel();tally();roster();supplyTick();drawBoxes();brigEdUi();battleMarks();
}
function panel(){
  const o=getSel(),isUnit=o&&!o.type;
  $('sel').classList.toggle('show',!!o&&!isUnit);
  $('unitPanel').classList.toggle('show',!!isUnit);
  if(!o)return;
  const who=`<b style="color:${COL[o.side]}">${sideName(o.side)}</b>`;
  if(isUnit){unitPanel(o);return}
  $('flip').style.display='none';$('swap').style.display=$('del').style.display=o.type==='front'?'none':'';if(o.type==='dfront'||o.type==='efront')$('swap').style.display='none';
  $('fname').style.display=o.type==='front'?'':'none';$('fsecs').innerHTML='';
  if(o.type==='front'||o.type==='efront'){frontPanel(o,who);return}
  if(o.type==='dfront'){const u=byId(o.unit);$('selInfo').innerHTML=`${who} defensive line · ${dkm(lengthKm(o))} long`+(u?`<br>Held by ${goUnit(u)}${u.going?' (on its way)':''}. Delete it to release the unit.`:'');return}
  const kindTxt={front:'frontline',arrow:'arrow'}[o.type];
  const sz=`${dkm(lengthKm(o))} long`;
  $('selInfo').innerHTML=`${who} ${kindTxt} · ${sz}`;
}
function frontPanel(f,who){
  if(document.activeElement!==$('fname'))$('fname').value=f.name||'';
  const len=lengthKm(f),us=secUnits(f),P=f.pts.map(lp),arc=arcs(P);
  const rows=us.map(u=>({u,a:secArcs(u,P,arc)[0],km:sectorKm(u,f)})).sort((x,y)=>x.a-y.a);
  const held=rows.reduce((t,r)=>t+r.km,0),pct=len?Math.min(100,held/len*100):0;
  $('selInfo').innerHTML=`${who} ${f.type==='efront'?'front on the edge of taken ground':'front'} · ${dkm(len)} long`;
  $('fsecs').innerHTML=`<div class="up-sec" style="margin-top:0"><div class="lbl">Sectors · ${dk(held)} of ${dkm(len)} held (${pct.toFixed(0)}%)</div>
    <div class="cov"><i style="width:${pct}%"></i></div>`+
    (rows.length?rows.map(r=>`<div class="secrow">${unitSVG(r.u.kind,r.u.size,r.u.side)}<span>${goUnit(r.u)}<small>${dkm(r.km)} of ${dkm(frontageKm(r.u))} frontage</small></span><button data-unsector="${esc(r.u.id)}" title="Release this sector">Remove</button></div>`).join('')
      :`<p class="note">No units hold this front yet. Drag a ${sideName(f.side)} unit onto the line to give it a sector.</p>`)+'</div>';
}
const goUnit=u=>`<button class="go-unit" data-goto="${esc(u.id)}">${esc(uName(u))}</button>`;
/* unit stats, shown in the unit panel: totals over the unit's brigades. Hover a tile with an (i) for its breakdown. */
const kmh=v=>{const x=Math.round((imperial?v/KM_MI:v)*10)/10;return`${x%1?x.toFixed(1):x}<small>${imperial?'mph':'km/h'}</small>`};
const pct=(a,b)=>b?Math.round(a/b*100):0,num=v=>Math.round(v).toLocaleString();
const hrow=(l,v,cls)=>`<div${cls?` class="${cls}"`:''}><span>${l}</span><b>${v}</b></div>`;
const tile=(l,v,hov)=>hov?`<div class="stat hov" tabindex="0" aria-label="${l} breakdown"><span>${l}</span><b>${v}</b><div class="hovp" role="tooltip"><h3>${l}</h3>${hov}</div></div>`:`<div class="stat"><span>${l}</span><b>${v}</b></div>`;
function speedHover(u){
  const rv=inRiver(u),rvK=rv?rv[2]:-1;
  const here=friendlyAt(u),B=u.brigs||[],k=B.length?B.reduce((m,b)=>brigSpeed(u,b,here)<brigSpeed(u,m,here)?b:m).kind:u.kind,f=SPEED[k],e=f*ENEMY_F[k],gs=groundSpeed(u),
    slow=B.length?speedNow(u)/roadF(u)/(u.retreat?1.15:1)/(here?f:e)/gs:1;
  return hrow(`Friendly territory${here?' · here':''}`,kmh(f))+hrow(`Enemy territory${here?'':' · here'}`,`${kmh(e)}<small>×${ENEMY_F[k]}</small>`)+
    hrow(`Crossing a river by a bridge${rvK===2?' · here':''}`,`×${rvSlow([0,0,2]).toFixed(2)}`)+hrow(`Crossing one without${rvK===0||rvK===1?' · here':''}`,`×${rvSlow([0,0,1]).toFixed(2)}`)+
    hrow(`Motorway or highway${roadF(u)===1.5?' · here':''}`,`×1.5`)+hrow(`Rural highway or main road${roadF(u)===1.25?' · here':''}`,`×1.25`)+
    (gs<.995?hrow(groundTxt(groundOf(u))+(roadF(u)>1?', on a main road':''),`×${gs.toFixed(2)}`):'')+
    (slow<.995?hrow(FUELED[k]?`Fuel at ${Math.ceil(Math.min(...fuelBs(u).map(b=>b.fuel)))}%`:'Short of supply',`×${slow.toFixed(2)}`):'')+
    `<p>Enemy territory covers no-man\u2019s land too. A bridge counts if it\u2019s within 1 km of the way over. Without one a unit also waits on each bank: ${BAL.riverWait} h at a river 100 m wide or more, ${BAL.riverWait2} h at one of 50 to 100 m.</p>`;
}
// its template, where that isn't the plain standard one
const tplNote=b=>{const t=tplBy(b.tp);return t&&(!isStd(t)||t.bn)?`<small>${esc(t.name)}${b.bn?' · '+battTxt(b.bn):''}</small>`:''};
const brigName=(u,b)=>RANK[u.size]===1?uName(u):`${ord(b.i)} ${KIND_SHORT[b.kind]} Brigade`;
/* put new content in a panel by changing only what differs, so whatever is hovered, focused or open in it stays as it is
   (rebuilding it makes an open hover flicker). Another unit (`id`) gets a fresh one. */
function patch(el,id,html){
  if(el.dataset.u!==id){el.dataset.u=id;el.innerHTML=html;return}
  const t=document.createElement('div');t.innerHTML=html;patchKids(el,t);
}
function patchKids(a,b){
  const B=[...b.childNodes];
  while(a.childNodes.length>B.length)a.lastChild.remove();
  B.forEach((n,i)=>{const o=a.childNodes[i];
    if(!o){a.appendChild(n);return}
    if(o.nodeName!==n.nodeName){o.replaceWith(n);return}
    if(n.nodeType!==1){if(o.data!==n.data)o.data=n.data;return}
    for(const x of [...o.attributes])if(!n.hasAttribute(x.name))o.removeAttribute(x.name);
    for(const x of n.attributes)if(o.getAttribute(x.name)!==x.value)o.setAttribute(x.name,x.value);
    patchKids(o,n)});
}
function statsPanel(u){
  const box=$('upStats'),a=agg(u),gN=groundTxt(groundOf(u)),gU=(u.brigs||[]).length?groundUse(u,'Use'):0,gr=f=>f!==1&&f?hrow(gN,`×${+f.toFixed(3)}`):'',sf=u.sector&&feats.find(x=>x.id===u.sector.front);
  const sl=supUse(u),hr='<small>an hour</small>',sr=supRes[u.side]&&supRes[u.side].units.get(u.id),supMi=sr&&sr.conn?L.latLng(sr.conn[0]).distanceTo(sr.conn[1])/1609.34:null,
    fighting=inBattle().has(u.id),rates=sr&&sr.ok?(u.brigs||[]).map(b=>+resupRate(u,b,fighting).toFixed(1)):[],r0=Math.min(...rates),r1_=Math.max(...rates),
    resup=!rates.length||!r1_?(fighting?'none in battle':'none'):`${r0<r1_?r0+' to ':''}${r1_}<small>a brigade an hour</small>`,
    bn=f=>{const v=a.ws.reduce((t,[b])=>t+(b.bn?f(bT(b),BRIG[b.kind]):0)*bT(b).mp,0)/(a.mpM||1);return v?hrow('of which battalions',`+${+v.toFixed(1)}`):''};
  const key=[sl.idle,sl.move,gN,gU,speedNow(u),rvF(u),u.exec&&fording(u)].map(v=>typeof v==='number'?v.toFixed(1):v).join()+'|'+resup+'|'+(supMi==null?'':supMi.toFixed(1))+'|'+u.id+'|'+u.kind+'|'+friendlyAt(u)+'|'+a.onFront+'|'+(sf?sectorKm(u,sf).toFixed(1):'')+'|'+brigsOf(u).map(b=>[b.mp,Math.round(b.sup),b.org,Math.ceil(b.fuel||0),battTxt(b.bn)].join()).join(';');
  if(box.dataset.k===key)return; // unchanged: keep the DOM (and any open hover) as it is
  box.dataset.k=key;
  if(!a.n){box.innerHTML=`<p class="note">Headquarters: no troops of its own, and nothing under its command yet.</p>`;return}
  const per=f=>a.ws.map(([b,wb,st])=>hrow(brigName(u,b),f(b,wb,st))).join('');
  const P=v=>`<small class="pc">${v}%</small>`,str=Math.round(a.str*100);
  const dryRow=a.atk<a.atkB?hrow('Out of fuel',`×${(a.atk/a.atkB).toFixed(2)}`):'',fr=a.fuel==null||!u.brigs?.length?0:fuelRate(u);
  const lowW=a.ws.some(x=>x[2]<.65),held=sf?sectorKm(u,sf):0,r1=v=>Math.round(v*10)/10;
  patch(box,u.id,(RANK[u.size]===3?`<p class="note" style="margin:0 0 6px">Totals of everything this headquarters commands.</p>`:RANK[u.size]===2&&!(u.brigs||[]).length?`<p class="note" style="margin:0 0 6px">Every brigade is detached: totals of the brigades it commands.</p>`:'')+`<div class="stats${a.fuel==null?'':' ten'}">`+[
    tile('Manpower',`${num(a.mp)}${P(pct(a.mp,a.mpM))}`,per(b=>`${num(b.mp)}<small>of ${num(bT(b).mp)}</small>`)+`<p>Losses come out of the brigades in the fight.</p>`),
    tile('Supply',`${num(a.sup)}${P(pct(a.sup,a.supM))}`,per(b=>`${num(b.sup)}<small>of ${num(bT(b).sup)}</small>`)+hrow('Used in battle',`${r1(a.use+a.n*gU)}`)+(gU?hrow(`${gN}, included`,`+${a.n*gU}`):'')+hrow('Used out of battle',`${r1(sl.idle)}${hr}`)+hrow('Used on the move',`${r1(sl.move)}${hr}`)+hrow('Resupply',resup)+hrow('Distance to supply road',supMi==null?'none':`${dk(supMi*KM_MI)}<small>${DU()}</small>`)+(sl.linked?'<p>Linked to a depot, it only draws on its own stock in battle and on the move.</p>':'')),
    ...(a.fuel==null?[]:[tile('Fuel',`${Math.ceil(a.fuel)}<small>%</small>`,a.ws.filter(([b])=>FUELED[b.kind]).map(([b])=>hrow(brigName(u,b),`${Math.ceil(b.fuel)}%`)).join('')+hrow('Range left',dkm(a.fuel/100*BAL.fuelKm,0))+hrow('Refueling, when stopped',fr?`${+fr.toFixed(1)}%<small>an hour</small>`:'none')+
      `<p>Driving and attacking use it, defending doesn\u2019t. The emptier the tank the slower: half speed at 50%, a quarter when dry. A unit that runs dry stops to fill up if supply reaches it. Empty: attack and breakthrough halved, defense unchanged.</p>`)]),
    tile('Strength',`${str}<small>%</small>`,hrow('Manpower',`${pct(a.mp,a.mpM)}%<small>× ${STR_MP}</small>`)+hrow('Supply',`${pct(a.sup,a.supM)}%<small>× ${STR_SUP}</small>`)+`<p>Scales attack, breakthrough and defense. Below 65% it also narrows the front a brigade can hold.</p>`),
    tile('Organisation',`${Math.round(a.org)}`,per(b=>`${b.org}`)+`<p>Drains in combat and refills out of it. At 0 the unit retreats.</p>`),
    tile('Attack',`${Math.round(a.atkE)}`,hrow('Base',Math.round(a.atkB))+bn((t,B)=>t.atk-B.atk)+dryRow+hrow('Strength',`×${a.str.toFixed(2)}`)+gr(a.gA)+hrow('Attack width',`${dk(attackKm(u))}<small>${DU()}</small>`)+`<p>Against a unit in the open, the brigades across this width are in the fight at once; the rest join by the hour.</p>`),
    tile('Breakthrough',`${Math.round(a.brkE)}`,hrow('Base',Math.round(a.brkB))+bn((t,B)=>t.brk-B.brk)+dryRow+hrow('Strength',`×${a.str.toFixed(2)}`)+gr(a.gB)+`<p>Counts when attacking a held stretch of front.</p>`),
    tile('Defense',`${Math.round(a.defE)}`,hrow('Base',Math.round(a.def))+bn((t,B)=>t.def-B.def+(a.onFront?t.front:0))+hrow('Strength',`×${a.str.toFixed(2)}`)+hrow(`Holding a front${a.onFront?'':' · no'}`,a.onFront?`+${BAL.frontDef}%`:'—',a.onFront?'':'ph')+gr(a.gD)),
    tile('Front width',`${+dk(a.w)}<small>${DU()}</small>`,per((b,wb,st)=>`${+dk(wb)}<small>${DU()}${st<.65?` · ${Math.round(st*100)}%`:''}</small>`)+
      (sf?hrow('Sector held',`${dk(held)}<small>${DU()}${held>a.w+.05?' · overstretched':''}</small>`):'')+`<p>${dkm(BRIG.inf.w)} per brigade${lowW?'; brigades under 65% strength cover less':''}. A longer sector will be penalised once combat is in.</p>`),
    tile('Speed',kmh(u.exec&&fording(u)?0:speedNow(u)*rvF(u)),speedHover(u))
  ].join('')+'</div>');
}
function unitPanel(u){
  statsPanel(u);
  $('upSym').innerHTML=unitSVG(u.kind,u.size,u.side);
  $('upName').textContent=uName(u);
  $('upMeta').innerHTML=`<b style="color:${COL[u.side]}">${sideName(u.side)}</b> · ${u.mtn?'mountain troops · ':''}`+(isPin(u)?pinText(u):u.order?`${u.exec?moveWord(u):'ordered'} ${dkm(pathKm([u.pos,...u.order.slice(1)]))} · ${eta(u)}`:'holding position');
  $('upOrder').style.display=u.order?'':'none';
  let h='';
  const sf=u.sector&&feats.find(x=>x.id===u.sector.front);
  h+=`<div class="up-sec"><p class="note">Frontage: <b style="color:var(--ink)">${dkm(frontageKm(u))}</b><br>`+
    (sf?`${u.going?'Heading for':'Holds'} <b style="color:var(--ink)">${dkm(sectorKm(u,sf))}</b> of <button class="go-unit" data-gofront="${esc(sf.id)}">${esc(frontName(sf))}</button> <button class="det" data-unsector="${esc(u.id)}" style="margin-left:4px">Release</button>`
       :'No sector. Drag it onto a front to assign one.')+'<br>'+groundInfo(u)+'<br>'+supplyLine(u)+'</p></div>';
  if(RANK[u.size]===2){const B=u.brigs||[];
    h+=`<div class="up-sec wide"><div class="lbl">Brigades · ${B.length}${B.length?' <button class="det" data-brigedit>Templates</button>':''}</div>`+(B.length?B.map(b=>{const t=bT(b);
      return `<div class="brow"><b>${brigName(u,b)}${tplNote(b)}</b><span>${num(b.mp)} men · ${pct(b.mp,t.mp)}%</span><span>Org ${b.org} · Sup ${pct(b.sup,t.sup)}%${FUELED[b.kind]?` · Fuel ${Math.ceil(b.fuel)}%`:''}</span><button class="det" data-detbrig="${esc(b.id)}" title="Put this brigade on the map as its own unit, still under this division">Detach</button></div>`}).join(''):'<p class="note">All detached. Drag a brigade onto the division to merge it back.</p>')+'</div>'}
  const p=byId(u.parent);
  h+=`<div class="up-sec"><p class="note">${p?`Commanded by ${goUnit(p)}`:'Independent: not under any higher command.'}${RANK[u.size]===1&&(u.brigs||[]).length?`<br>${esc(tplBy(u.brigs[0].tp)?.name||'')}${u.brigs[0].bn?` (${battTxt(u.brigs[0].bn)})`:''} <button class="det" data-brigedit>Templates</button>`:''}${RANK[u.size]===1?`${p&&RANK[p.size]===2?`<br><button class="det" data-rejoin${divFull(p)||joinOf(u)?' disabled':''} title="March back by the fastest way and merge (at once if within ${dkm(3,0)})">${joinOf(u)?'On its way back':divFull(p)?'Division is full':`Rejoin ${esc(uShort(p))}`}</button>`:''}<br><small>Drag it onto ${p&&RANK[p.size]===2?'its':'a'} division to ${p&&RANK[p.size]===2?'do the same':'send it there and merge'}.</small>`:''}</p></div>`;
  if(RANK[u.size]>1){
    const ks=kids(u).sort(uSort);
    const elig=units.filter(c=>c.side===u.side&&RANK[c.size]<RANK[u.size]&&c.parent!==u.id).sort(uSort);
    h+=`<div class="up-sec"><div class="lbl">Subordinate units · ${ks.length}</div>`;
    h+=ks.length?ks.map(c=>`<div class="subu">${unitSVG(c.kind,c.size,c.side)}${goUnit(c)}<button class="det" data-detach="${esc(c.id)}" title="Remove from this command">Detach</button></div>`).join('')
      :`<p class="note">No units assigned yet.</p>`;
    h+=elig.length?`<div class="attach"><select id="upPick" aria-label="Unit to attach">${elig.map(c=>{const cp=byId(c.parent);return `<option value="${esc(c.id)}">${esc(uName(c))}${cp?` (now under ${esc(uShort(cp))})`:''}</option>`}).join('')}</select><button id="upAttach">Attach</button></div>`
      :`<p class="note" style="margin-top:6px">No ${u.size==='XXX'?'divisions or brigades':'brigades'} on this side to attach. Place some with the Unit tool.</p>`;
    h+='</div>';
  }
  patch($('upBody'),u.id,h);
}
/* ---------- orders panel: order groups execute together ---------- */
const ogName=id=>ogroups.find(g=>g.id===id)?.name||'';
function ordersPanel(){
  for(const u of units)if(u.og&&(!u.order||!ogroups.some(g=>g.id===u.og)))delete u.og; // finished or cancelled orders leave their group
  ogroups=ogroups.filter(g=>!g.auto||g.id===activeOg||units.some(u=>u.og===g.id));
  if(odrag)return; // don't rebuild under a drag
  const ord=units.filter(u=>u.order).sort(uSort);
  const row=u=>`<div class="orow${u.id===selId?' on':''}" draggable="true" data-ou="${esc(u.id)}" title="Drag into a group">${unitSVG(u.kind,u.size,u.side)}<span>${esc(uName(u))}<i${u.exec?' class="go"':''}>${isPin(u)?esc(pinText(u)):`${u.exec?moveWord(u).replace(/,$/,''):'ready'} · ${dkm(pathKm([u.pos,...u.order.slice(1)]),0)} · ${eta(u)}`}</i></span></div>`;
  let h='';
  for(const g of ogroups){const us=ord.filter(u=>u.og===g.id),ready=us.filter(u=>!u.exec).length;
    h+=`<section class="og${g.id===activeOg?' act':''}" data-og="${esc(g.id)}"><div class="oghead" data-ogsel="${esc(g.id)}" title="${g.id===activeOg?'Orders you draw join this group. Click to stop.':'Click, then draw orders with the Order tool to add them here'}"><b>${esc(g.name)}</b><div class="ogbar"><small>${us.length} order${us.length===1?'':'s'}${g.id===activeOg?' · drawing into':''}</small>`+
      `<button data-ogexec="${esc(g.id)}" title="Start all of this group's orders at once"${ready?'':' disabled'}>Execute</button><button data-ogren="${esc(g.id)}" title="Rename">✎</button><button data-ogdel="${esc(g.id)}" title="Delete the group (its orders stay, ungrouped)">×</button></div></div>`+
      (us.length?us.map(row).join(''):`<p class="ogempty">${g.id===activeOg?'Draw orders now: they join this group.':'Empty. Drag orders here, or click the group and draw orders.'}</p>`)+'</section>'}
  const loose=ord.filter(u=>!u.og);
  if(loose.length||ogroups.length)h+=`<section class="og loose" data-og=""><div class="oghead"><b>${ogroups.length?'Ungrouped':'All orders'}<small>${loose.length}</small></b></div>${loose.map(row).join('')||'<p class="ogempty">Drag orders here to take them out of a group.</p>'}</section>`;
  $('olist').innerHTML=h||'<p class="ogempty">No orders yet. Draw one from a unit with the Order tool (O). Make a group to execute several at once.</p>';
}
function setOg(uid,og){
  const u=byId(uid);if(!u)return;
  if(!u.order){flash(`${uName(u)} has no order yet. Draw one with the Order tool first.`);return}
  if((u.og||'')===og)return;
  commit();if(og)u.og=og;else delete u.og;
  renderAll();save();flash(og?`${uName(u)}\u2019s order is in ${ogName(og)}.`:`${uName(u)}\u2019s order is ungrouped.`);
}
$('ogNew').onclick=()=>{
  commit();let n=1;while(ogroups.some(g=>g.name==='Group '+n))n++;
  const g={id:newId(),name:'Group '+n};ogroups.push(g);activeOg=g.id;setTool('order');renderAll();save();
  flash(`${g.name} made. Orders you draw now join it.`);
};
$('clogTog').onclick=()=>{const c=$('clog').classList.toggle('closed');$('clogTog').textContent=c?'Show':'Hide';$('clogTog').setAttribute('aria-expanded',!c)};
$('ordersTog').onclick=()=>{const c=$('orders').classList.toggle('closed');$('ordersTog').textContent=c?'Show':'Hide';$('ordersTog').setAttribute('aria-expanded',!c)};
$('olist').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(b?.dataset.ogexec){const g=b.dataset.ogexec;execute(units.filter(u=>u.order&&!u.exec&&u.og===g),ogName(g));return}
  if(b?.dataset.ogren){const g=ogroups.find(x=>x.id===b.dataset.ogren),n=g&&prompt('Name this order group',g.name);if(n&&n.trim()){commit();g.name=n.trim().slice(0,40);ordersPanel();save()}return}
  if(b?.dataset.ogdel){commit();ogroups=ogroups.filter(x=>x.id!==b.dataset.ogdel);if(activeOg===b.dataset.ogdel)activeOg=null;renderAll();save();return}
  const hd=e.target.closest('[data-ogsel]');
  if(hd){const g=hd.dataset.ogsel;
    if(activeOg===g){activeOg=null;ordersPanel();flash('Orders you draw are no longer added to a group.');return}
    activeOg=g;if(tool!=='order')setTool('order');ordersPanel();flash(`Orders you draw now join ${ogName(g)}.`);return}
  const r=e.target.closest('[data-ou]');
  if(r){const u=byId(r.dataset.ou);if(u){selId=u.id;renderAll();map.panInside(u.pos,{paddingTopLeft:[560,60],paddingBottomRight:[300,60]})}}
});
// drag an order (from this panel, or a unit from In the field) onto a group
document.addEventListener('dragstart',e=>{
  const r=e.target.closest?.('[data-ou],.rrow[data-unit]');if(!r)return;
  odrag=r.dataset.ou||r.dataset.unit;e.dataTransfer.setData('text/plain',odrag);e.dataTransfer.effectAllowed='move';
});
document.addEventListener('dragend',()=>{odrag=null;document.querySelectorAll('.og.over').forEach(x=>x.classList.remove('over'));ordersPanel()});
$('olist').addEventListener('dragover',e=>{const sec=e.target.closest('[data-og]');if(!odrag||!sec)return;e.preventDefault();e.dataTransfer.dropEffect='move';
  document.querySelectorAll('.og.over').forEach(x=>x!==sec&&x.classList.remove('over'));sec.classList.add('over')});
$('olist').addEventListener('dragleave',e=>{const sec=e.target.closest('[data-og]');if(sec&&!sec.contains(e.relatedTarget))sec.classList.remove('over')});
$('olist').addEventListener('drop',e=>{const sec=e.target.closest('[data-og]');if(!sec||!odrag)return;e.preventDefault();const id=odrag;odrag=null;sec.classList.remove('over');setOg(id,sec.dataset.og)});
const rOpen=new Set();let rShown=null;
function roster(){
  $('rcount').textContent=units.length?`${units.length} unit${units.length===1?'':'s'}`:'';
  const row=(u,depth)=>{const n=kids(u).length;
    return `<button class="rrow${u.id===selId?' on':''}"${u.order?' draggable="true"':''} data-unit="${esc(u.id)}" style="padding-left:${6+depth*16}px">${unitSVG(u.kind,u.size,u.side)}<span><b>${esc(uName(u))}</b><i${u.order?' class="go"':''}>${isPin(u)?esc(pinText(u)):u.order?`${u.exec?moveWord(u):'ordered'} ${dkm(pathKm([u.pos,...u.order.slice(1)]),0)}`:u.sector&&feats.find(x=>x.id===u.sector.front)?`holding ${esc(frontName(feats.find(x=>x.id===u.sector.front)))}`:'holding'}${n?` · ${n} subordinate${n===1?'':'s'}`:''}</i></span></button>`+
      kids(u).sort(uSort).map(c=>row(c,depth+1)).join('')};
  // units in named groups (a scenario's armies) fold away under a heading; the selected unit's opens by itself
  const top=u=>{let p;while((p=byId(u.parent)))u=p;return u},su=byId(selId),sg=su&&su.id!==rShown?top(su):null;
  if(sg&&sg.grp)rOpen.add(sg.side+sg.grp);rShown=selId;
  const grp=s=>{const us=units.filter(u=>u.side===s),tops=us.filter(u=>!byId(u.parent)).sort(uSort),G=new Map();
    for(const u of units)if(u.side===s&&!byId(u.parent)&&u.grp)G.set(u.grp,[]);for(const u of tops)if(u.grp)G.get(u.grp).push(u);
    const n=u=>1+kids(u).reduce((t,c)=>t+n(c),0);
    return us.length?`<div class="rside"><span class="dot" style="background:${COL[s]}"></span>${sideName(s)} · ${us.length}</div>`+
      [...G].map(([g,l])=>{const o=rOpen.has(s+g);return`<button class="rgrp" data-rgrp="${esc(s+g)}" aria-expanded="${o}"><span>${o?'▾':'▸'} ${esc(g)}</span><small>${l.reduce((t,u)=>t+n(u),0)}</small></button>`+(o?l.map(u=>row(u,0)).join(''):'')}).join('')+
      tops.filter(u=>!u.grp).map(u=>row(u,0)).join(''):''};
  $('rlist').innerHTML=units.length?grp('blue')+grp('red'):'<div class="rempty">No units yet. Pick the Unit tool (U) and click the map.</div>';
  $('rlist').querySelector('.rrow.on')?.scrollIntoView({block:'nearest'});
}
function tally(){
  const t=s=>{const fr=feats.filter(f=>f.side===s&&f.type==='front').reduce((a,f)=>a+lengthKm(f),0);
    const us=units.filter(u=>u.side===s),ord=us.filter(u=>u.order).length;
    return `<div><b style="color:${COL[s]}">${sideName(s)}</b> · ${us.length} unit${us.length===1?'':'s'} (${ord} ordered) · ${dkm(fr,0)} front</div>`};
  $('tally').innerHTML=feats.length||units.length?t('blue')+t('red'):'<div>Nothing on the map yet.</div>';
}
function hit(id){
  if(tool==='erase'&&feats.find(f=>f.id===id)?.type==='front'){flash('A front is the edge of the ground a side holds: bend it, or outline ground with the Frontline tool.');return}
  if(tool==='erase'){commit();feats=feats.filter(f=>f.id!==id);if(selId===id)selId=null;renderAll();save();return}
  if(tool==='pan'){selId=id;renderAll()}
}
let quietUntil=0,eatClickUntil=0;
map.on('click',e=>{
  if(Date.now()<eatClickUntil){eatClickUntil=0;return}
  if(Date.now()<quietUntil)return;
  if(tool==='measure'){if(mDone){mPts=[];mDone=false}mPts.push(e.latlng);drawMeasure();return}
  if(tool==='unit'){placeUnit(e.latlng);return}
  if(tool==='pan'&&(selId||picked.size)){selId=null;unpick();renderAll()}
});
map.on('zoomend',renderAll);
