/* ---------- measuring tool ---------- */
const mLayer=L.layerGroup().addTo(map);let mPts=[],mDone=false,mHover=null;
const fmtDist=m=>imperial?(m<160.9?`${Math.round(m*3.28084)} ft`:`${(m/1609.344).toFixed(m<16093?2:1)} mi`):m<1000?`${Math.round(m)} m`:`${(m/1000).toFixed(m<10000?2:1)} km`;
const fmtDur=h=>h<1?`${Math.max(1,Math.round(h*60))} min`:`${Math.floor(h)} h ${pad(Math.round(h%1*60))} min`;
const mLabel=(q,html,cls)=>L.marker(q,{icon:L.divIcon({className:'mlbl '+cls,html,iconSize:null}),interactive:false,keyboard:false,zIndexOffset:3000}).addTo(mLayer);
function drawMeasure(){
  mLayer.clearLayers();if(!mPts.length)return;
  const P=mDone||!mHover?mPts:[...mPts,mHover];
  if(P.length>1){
    L.polyline(P,{color:'#111',weight:6,opacity:.55,interactive:false}).addTo(mLayer);
    L.polyline(P,{color:'#ffd84a',weight:3,dashArray:'9 6',interactive:false}).addTo(mLayer);
  }
  let d=0;
  P.forEach((q,i)=>{
    if(i)d+=map.distance(P[i-1],q);
    if(i<mPts.length)L.circleMarker(q,{radius:4.5,color:'#111',weight:2,fillColor:'#ffd84a',fillOpacity:1,interactive:false}).addTo(mLayer);
    if(i&&i<P.length-1)mLabel(q,fmtDist(d),'mid');
  });
  if(P.length>1){const h=d/1000;
    mLabel(P[P.length-1],`<b>${fmtDist(d)}</b><span>Infantry ${fmtDur(h/SPEED.inf)} · Armour ${fmtDur(h/SPEED.arm)}</span>${mDone?'':'<small>Double-click or Enter to finish</small>'}`,'end');}
}
function finishMeasure(){mDone=true;mHover=null;drawMeasure()}
function clearMeasure(){mPts=[];mDone=false;mHover=null;mLayer.clearLayers()}
map.on('mousemove',e=>{if(tool==='measure'&&mPts.length&&!mDone){mHover=e.latlng;drawMeasure()}});
map.on('dblclick',()=>{if(tool!=='measure'||!mPts.length)return;
  // the double-click's two clicks each added a point at the same spot: keep one
  while(mPts.length>1&&map.latLngToContainerPoint(mPts[mPts.length-1]).distanceTo(map.latLngToContainerPoint(mPts[mPts.length-2]))<6)mPts.pop();
  finishMeasure()});
let saveT=0;map.on('moveend',()=>{clearTimeout(saveT);saveT=setTimeout(save,600)}); // not in the same frame the map redraws
function placeUnit(at){
  const q=[at.lat,at.lng],go=()=>{const no=shutWhy(q);if(no){flash(`Units can\u2019t be placed ${no==='water'?'on water':'in mountains: only roads lead through them'}.`);return}placeUnitNow(at)};
  ensureWaterLL([q],0).then(go,go);
}
function placeUnitNow(at){
  commit();
  const n=units.filter(u=>u.side===side&&u.kind===kind&&u.size===size).reduce((m,u)=>Math.max(m,u.num),0)+1;
  const u={id:newId(),side,kind,size,num:n,parent:null,pos:[+at.lat.toFixed(5),+at.lng.toFixed(5)],order:null,brigs:Array.from({length:BRIGS_PER[size]},(_,i)=>newBrig(kind,i+1,tplNow(side,kind)))};
  units.push(u);renderAll();save();
}

let hintTimer;
function flash(msg){$('hint').textContent=msg;clearTimeout(hintTimer);hintTimer=setTimeout(()=>$('hint').textContent=toolHint(),2200)}

const el=map.getContainer();
el.addEventListener('contextmenu',e=>e.preventDefault());
el.addEventListener('pointerdown',()=>{quietUntil=0},true);
function unitAt(e){
  const d=e.target.closest&&e.target.closest('.u');
  if(d)return units.find(u=>u.id===d.dataset.id);
  const p=map.mouseEventToLayerPoint(e);let best=null,bd=26;
  for(const u of units){const q=lp(u.pos).distanceTo(p);if(q<bd){bd=q;best=u}}
  return best;
}

/* ---------- middle-mouse (or Space + drag) pans in any tool ---------- */
let mpan=null,space=false,spaceTap=false; // spaceTap: Space is down and hasn't been used to pan
el.addEventListener('pointerdown',e=>{
  if(!(e.button===1||(space&&e.button===0))||e.target.closest('.leaflet-control'))return;
  e.preventDefault();e.stopImmediatePropagation();el.setPointerCapture(e.pointerId);
  mpan={x:e.clientX,y:e.clientY};spaceTap=false;el.classList.add('bending');
},true);
el.addEventListener('pointermove',e=>{
  if(!mpan)return;
  map.panBy([mpan.x-e.clientX,mpan.y-e.clientY],{animate:false});
  mpan={x:e.clientX,y:e.clientY};
},true);
const endPan=()=>{if(mpan){mpan=null;el.classList.remove('bending')}};
el.addEventListener('pointerup',endPan,true);
el.addEventListener('pointercancel',endPan,true);
el.addEventListener('auxclick',e=>e.button===1&&e.preventDefault());
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.target.matches('textarea,input,select,button,summary')&&!document.querySelector('dialog[open]')){e.preventDefault();if(!e.repeat)spaceTap=true;space=true}});
// a tap of Space (not held to pan) starts and pauses the clock
document.addEventListener('keyup',e=>{if(e.code!=='Space')return;const tap=spaceTap;space=spaceTap=false;if(tap)$('play').click()});
window.addEventListener('blur',()=>{space=spaceTap=false});
// a control used with the mouse gives the keyboard back, so Space doesn't press it again (reached with Tab, it keeps it)
let byMouse=false;
document.addEventListener('pointerdown',()=>{byMouse=true},true);document.addEventListener('keydown',()=>{byMouse=false},true);
document.addEventListener('click',e=>{const c=e.detail&&e.target.closest?.('button,summary,input[type=checkbox]');if(c)c.blur()});
document.addEventListener('change',e=>{if(byMouse&&e.target.matches('select'))e.target.blur()});

/* ---------- drag a unit (its order bends to follow, objective stays put) ---------- */
let udrag=null;
el.addEventListener('pointerdown',e=>{
  if((tool!=='pan'&&tool!=='unit')||e.button!==0||space||e.target.closest('.leaflet-control'))return;
  const u=unitAt(e);if(!u)return;
  e.preventDefault();e.stopImmediatePropagation();el.setPointerCapture(e.pointerId);
  if(tool==='pan'&&e.shiftKey){escHeld=true;pickMore(u);return} // Shift: one more (or one less) selected
  if(tool==='pan'&&mmode==='order'){startOrder(u,e,true);return} // order move: draw its path, executed on release
  if(tool==='pan'&&isGroup(u)){startGdrag(u,e);return}
  let o=null;
  if(u.order){const raw=[lp(u.pos),...u.order.slice(1).map(lp)],orig=resample(raw,stepFor(raw,false),false),arc=arcs(orig);o={orig,arc,total:arc[arc.length-1]}}
  udrag={u,p0:map.mouseEventToLayerPoint(e),start:lp(u.pos),o,moved:false,was:{pos:u.pos.slice(),order:u.order&&u.order.map(q=>q.slice()),sector:u.sector}};
},true);
/* ---------- drag the end of a unit's order (Order tool, or Move in order mode): put the end somewhere else,
   run it further, or pull it back along the route. Works on orders already under way too ---------- */
let oext=null;
const orderEdit=()=>(tool==='order'&&omode==='draw')||(tool==='pan'&&mmode==='order');
function orderEndAt(p){let best=null,bd=14;
  for(const u of units){if(!u.order||u.order.length<2||u.retreat||(u.pin&&u.exec))continue;const d=lp(u.order[u.order.length-1]).distanceTo(p);if(d<bd){bd=d;best=u}}
  return best}
el.addEventListener('pointerdown',e=>{
  if(!orderEdit()||e.button!==0||space||e.target.closest('.leaflet-control')||unitAt(e))return;
  const p=map.mouseEventToLayerPoint(e),u=orderEndAt(p);if(!u)return;
  e.preventDefault();e.stopImmediatePropagation();el.setPointerCapture(e.pointerId);
  const raw=[lp(u.pos),...u.order.slice(1).map(lp)],orig=resample(raw,stepFor(raw,false),false);
  oext={u,orig,arc:arcs(orig),p0:p,moved:false,cut:{i:orig.length-1,q:orig[orig.length-1]},tail:[]};
},true);
el.addEventListener('pointermove',e=>{
  if(!oext)return;
  const b=oext,p=map.mouseEventToLayerPoint(e);
  if(!b.moved){if(p.distanceTo(b.p0)<4)return;b.moved=true;commit();selId=b.u.id;el.classList.add('bending');
    b.u._oext=true;ugroups.get(b.u.id)?._a.clearLayers();
    b.line=L.polyline([],{color:COL[b.u.side],weight:4,dashArray:'9 6',interactive:false}).addTo(map)}
  const last=b.tail[b.tail.length-1]||b.cut.q;if(p.distanceTo(last)<3)return;
  // back along the old route shortens it (cut where the pointer last touched it); off it, a new tail is drawn from the cut
  const pr=project(b.orig,b.arc,p);
  if(pr.d<10){b.cut={i:pr.i,q:pr.q};b.tail=[]}
  else{const path=[b.cut.q,...b.tail];pushGuarded(path,p,null);b.tail=path.slice(1)}
  b.cur=removeLoops([...b.orig.slice(0,b.cut.i),b.cut.q,...b.tail]);
  b.line.setLatLngs(b.cur.map(ll));
});
const endOext=()=>{
  if(!oext)return;
  const b=oext,u=b.u;oext=null;delete u._oext;el.classList.remove('bending');if(b.line)b.line.remove();
  if(!b.moved){selId=u.id;quietUntil=Date.now()+300;renderAll();return}
  if(!b.cur||!u.order){renderAll();return} // it arrived while the end was being dragged
  let pts=b.cur;
  if(b.tail.length){const j=Math.max(0,b.cut.i-3);
    pts=removeLoops(b.orig.slice(0,j).concat(chaikin(L.LineUtil.simplify([...b.orig.slice(j,b.cut.i),b.cut.q,...b.tail],1.8),false)))}
  pts=L.LineUtil.simplify(pts,.8);
  // the unit may have moved on meanwhile: the order starts where it is now
  const at=lp(u.pos),k=pts.length>1?project(pts,arcs(pts),at).i:1,P=[u.pos.slice(),...pts.slice(k).map(toLL)];
  quietUntil=Date.now()+300;
  if(P.length<2||pathKm(P)<.05){u.order=null;u.exec=false;delete u.going;renderAll();save();flash('Order pulled back to the unit: cancelled.');return}
  if(isPin(u)){if(aimPin(u,P))return;renderAll();return} // a holding attack pointed at another sector
  const go=tool==='pan'&&!u.exec; // order-move mode: a waiting order sets off
  if(u.going){delete u.going;u.sector=null} // redirected on its way to a sector: it no longer holds it
  u.order=P;const tok=u._otok=(u._otok||0)+1;
  if(go)execute([u],null,true);else{renderAll();save()}
  routeOrderOverWater(P,u).then(r=>{
    if(u._otok!==tok||!u.order||(!r.bridges&&!r.round&&!r.stopped))return;
    const Q=L.LineUtil.simplify(r.pts.map(lp),.8),i=project(Q,arcs(Q),lp(u.pos)).i,R=[u.pos.slice(),...Q.slice(i).map(toLL)],ob=inWay(r);
    if(R.length<2||pathKm(R)<.2){flash(`Order left as drawn: ${ob} in the way.`);return}
    u.order=R;renderAll();save();
    flash(r.stopped?`Order stops short of the ${ob}: no ${noWay(r)} or way round nearby.`:wayMsg(r));
  },()=>{});
};
el.addEventListener('pointerup',endOext);
el.addEventListener('pointercancel',endOext);
el.addEventListener('pointermove',e=>{
  // hovering over an order's end where it can be dragged
  if(oext||bend||udrag||stroke||!orderEdit()||tool==='pan')return;
  el.classList.toggle('bend',!!orderEndAt(map.mouseEventToLayerPoint(e)));
});
el.addEventListener('pointermove',e=>{
  if(!udrag)return;
  const d=map.mouseEventToLayerPoint(e).subtract(udrag.p0),dist=Math.hypot(d.x,d.y),{u,o}=udrag;
  if(!udrag.moved){if(dist<4)return;udrag.moved=true;ensureWaterLL([u.pos],.5).catch(()=>{});commit();selId=u.id;el.classList.add('bending')}
  u.pos=toLL(udrag.start.add(d));
  if(o){
    // join the old route at the point nearest the unit's new spot, drop what's behind it,
    // and ease the rest of the route over so it starts at the unit; the objective stays put
    o.cur=joinOrder(o,udrag.start.add(d));u.order=o.cur.map(toLL);
  }
  drawUnit(u);
});
// dropping a brigade on a division this far from where it stood sends it marching (unless units are set to jump)
const farJoin=(u,d,from=udrag.was.pos)=>!optJump&&map.distance(from,d.pos)>=JOIN_NEAR;
const secPreview=L.layerGroup().addTo(map);
el.addEventListener('pointermove',e=>{
  // while dragging a unit over one of its side's fronts, preview the sector it would hold
  if(!udrag||!udrag.moved)return;
  const u=udrag.u,p=map.mouseEventToLayerPoint(e);
  secPreview.clearLayers();udrag.target=null;udrag.merge=null;udrag.edge=null;
  if(u.size==='X'){const d=units.find(o=>o!==u&&o.side===u.side&&o.size==='XX'&&lp(o.pos).distanceTo(p)<28);
    if(d){udrag.merge=d;$('hint').textContent=(d.brigs||[]).length>=MAX_BRIGS?`${uName(d)} is full (${MAX_BRIGS} brigades).`:farJoin(u,d)?`Release to send ${uName(u)} back to ${uName(d)}: it marches there and merges.`:`Release to merge ${uName(u)} into ${uName(d)}.`;return}}
  const hit=frontNear(p,u.side,30);
  if(!hit){
    // no front here: the edge of ground its side has taken? then a new front of its frontage goes there
    const eh=nearestEdge(edgesNear(udrag.ec||(udrag.ec={}),u.side,p),p,30);
    if(!eh){$('hint').textContent=toolHint();return}
    const Q=pieceAt(eh.run,eh.pr.s,frontageKm(u)*1000/mppAt(p));udrag.edge={Q};
    L.polyline(Q.map(ll),{color:'#111',weight:12,opacity:.55,interactive:false}).addTo(secPreview);
    L.polyline(Q.map(ll),{color:'#ffd84a',weight:7,interactive:false}).addTo(secPreview);
    $('hint').textContent=`${uName(u)} → the edge of taken ground: a new ${dkm(pathKm(Q.map(ll)))} front`;return}
  const sec=sectorFor(u,hit.f,hit.pr.s);
  if(!sec){$('hint').textContent=`That stretch of ${frontName(hit.f)} is already held.`;return}
  udrag.target=sec;
  for(const o of sec.others){const R=subPath(sec.P,sec.arc,o.s1,o.s2).map(ll);
    L.polyline(R,{color:'#111',weight:10,opacity:.4,interactive:false}).addTo(secPreview);
    L.polyline(R,{color:'#ffd84a',weight:4,opacity:.55,dashArray:'6 6',interactive:false}).addTo(secPreview)}
  const Q=subPath(sec.P,sec.arc,sec.s1,sec.s2);
  L.polyline(Q.map(ll),{color:'#111',weight:12,opacity:.55,interactive:false}).addTo(secPreview);
  L.polyline(Q.map(ll),{color:'#ffd84a',weight:7,interactive:false}).addTo(secPreview);
  const km=pathKm(Q.map(ll)),full=frontageKm(u);
  $('hint').textContent=`${uName(u)} → ${frontName(hit.f)}: ${dkm(km)} sector`+(sec.others.length?`, sharing the stretch with ${sec.others.map(o=>uName(o.u)).join(', ')}`:km<full-.3?` (frontage ${dkm(full)}, squeezed by neighbours)`:'');
});
// a unit given a sector goes there itself: back where it was dragged from, with an order to the middle of the sector
// (by road where that's quicker, the planned road route found in the background), executed straight away
function toSector(u,from,to){
  u.pos=from.slice();const direct=[from.slice(),to];u.order=direct;u.exec=true;u.going=true;delete u.pin;
  // still on that march? (the clock may be running: walking makes a new list of points, ending in the same one) and the
  // rest of a planned route from where it has got to
  const on=()=>byId(u.id)===u&&!!u.order&&u.order[u.order.length-1]===to;
  const rest=P=>{let k=0,bd=Infinity;P.forEach((q,i)=>{const d=map.distance(q,u.pos);if(d<bd&&i<P.length-1){bd=d;k=i}});return[u.pos.slice(),...P.slice(k+1,-1),to]};
  // roads where they stay on the unit's own ground, else across country on it; only if neither finds a way does it
  // fall back to the old line (round water and steep ground, wherever that leads)
  findRoute(from,to,true,u.side,false,u.mtn).then(async r=>{
    if(!on())return;
    if(r&&r.road){const pts=thinPath(r.path);if(pts.length>=2){u.order=rest(pts);renderAll();save();return}}
    const lp_=await landPath(from,to,u.side,u.mtn).catch(()=>null);if(!on())return;
    if(lp_){u.order=rest(lp_.pts);renderAll();save();return}
    routeOrderOverWater(direct,u).then(w=>{if(!on()||(!w.bridges&&!w.round))return;const P=L.LineUtil.simplify(w.pts.map(lp),.8).map(toLL);u.order=rest(P);renderAll();save()},()=>{});
  },()=>{});
}
function joinOrder(o,S){
  let best=Infinity,bi=1,bq=o.orig[0],bs=0;
  for(let i=1;i<o.orig.length;i++){
    const a=o.orig[i-1],b=o.orig[i],dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1;
    const t=Math.max(0,Math.min(1,((S.x-a.x)*dx+(S.y-a.y)*dy)/l2)),q=L.point(a.x+dx*t,a.y+dy*t),dd=q.distanceTo(S);
    if(dd<best){best=dd;bi=i;bq=q;bs=o.arc[i-1]+Math.sqrt(l2)*t}
  }
  const rest=[bq,...o.orig.slice(bi)],ra=[bs,...o.arc.slice(bi)],Lr=o.total-bs,e=S.subtract(bq);
  const cur=Lr<15?[S,o.orig[o.orig.length-1]]:rest.map((q,k)=>q.add(e.multiplyBy(1-(ra[k]-bs)/Lr)));
  cur[0]=S;return cur;
}
const endUdrag=()=>{
  if(!udrag)return;
  let {u,o,moved,target,merge}=udrag;const udrag0=udrag;udrag=null;el.classList.remove('bending');secPreview.clearLayers();
  if(moved&&merge&&farJoin(u,merge,udrag0.was.pos)&&!divFull(merge)){const w=udrag0.was;u.pos=w.pos;u.order=w.order;u.sector=w.sector;quietUntil=Date.now()+300;rejoin(u,merge,true);return}
  if(moved&&merge&&mergeInto(u,merge)){quietUntil=Date.now()+300;renderAll();save();return}
  if(moved&&!target&&udrag0.edge){const f=makeEdgeFront(u.side,udrag0.edge.Q);feats.push(f);const P=f.pts.map(lp),A=arcs(P);
    target=sectorFor(u,f,A[A.length-1]/2);if(!target)feats.pop()}
  if(moved&&!target&&shutLL(u.pos,u)){const no=shutWhy(u.pos,u);
    const w=udrag0.was;u.pos=w.pos;u.order=w.order;u.sector=w.sector;past.pop();
    flash(no==='water'?'Units can\u2019t stand on water.':'Units can\u2019t stand in mountains: only roads lead through them.');quietUntil=Date.now()+300;renderAll();return}
  if(moved){
    if(target){
      // assign the sector and park the unit just behind the middle of it
      const{f,P,arc,s1,s2,others}=target;
      const at=s=>toLL(subPath(P,arc,s,s)[0]);
      u.sector={front:f.id,a:at(s1),b:at(s2)};
      for(const o of others){o.u.sector={front:f.id,a:at(o.s1),b:at(o.s2)};
        const q=frontSpot(o.u);if(!q)continue;
        if(o.u.going){const r=o.u.retreat;toSector(o.u,o.u.pos,q);if(r)o.u.retreat=r} // still on its way there: it heads for its new stretch
        else{o.u.pos=q;if(o.u.order)o.u.order[0]=q.slice()}
        drawUnit(o.u)}
      const Q=subPath(P,arc,s1,s2),mid=subPath(P,arc,(s1+s2)/2,(s1+s2)/2)[0];
      const S=frontSpot(u)||toLL(mid);
      const msg=`${dkm(pathKm(Q.map(ll)))} of ${frontName(f)}`+(others.length?`, sharing it with ${others.map(o=>uName(o.u)).join(', ')}`:'');
      if(optJump){delete u.going;u.pos=S;if(o)o.cur=joinOrder(o,lp(S));flash(`${uName(u)} now holds ${msg}.`)}
      else{toSector(u,udrag0.was.pos,S);o=null;flash(`${uName(u)} is heading for its sector: ${msg}.`)}
    }else if(u.sector){
      const f=feats.find(x=>x.id===u.sector.front);
      if(!f||project(f.pts.map(lp),arcs(f.pts.map(lp)),lp(u.pos)).d>60){flash(`${uName(u)} left its sector on ${f?frontName(f):'the front'}.`);u.sector=null}
    }
  }
  if(moved&&o){u.order=L.LineUtil.simplify(o.cur,.8).map(toLL);
    // bending the order may have pulled it over water: plan the crossings again
    const was=u.order;routeOrderOverWater(was,u).then(r=>{if(u.order!==was||(!r.bridges&&!r.round&&!r.stopped))return;
      const P=L.LineUtil.simplify(r.pts.map(lp),.8).map(toLL);P[0]=u.pos.slice();
      if(P.length<2||pathKm(P)<.2){u.order=null;flash(`Order cancelled: ${inWay(r)} in the way.`)}else u.order=P;
      if(r.stopped)flash(`Order stops short: ${inWay(r)} with no ${noWay(r)} or way round nearby.`);renderAll();save()},()=>{})}
  selId=u.id;quietUntil=Date.now()+300;renderAll();if(moved)save();
};
el.addEventListener('pointerup',endUdrag);
el.addEventListener('pointercancel',endUdrag);

/* ---------- drag a line to bend / stretch ---------- */
// (fronts only when asked for: they're bent with the Frontline tool, not the Move tool)
function nearestLine(p,maxD,only){
  let best=null,bd=maxD;
  for(let k=feats.length-1;k>=0;k--){
    if(only&&feats[k].type!==only||!only&&(feats[k].type==='front'||feats[k].type==='dfront'||feats[k].type==='efront'))continue;
    const f=feats[k],pts=f.pts.map(lp),P=pts;
    for(let i=1;i<P.length;i++){
      const a=P[i-1],b=P[i],dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1;
      const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l2));
      const d=p.distanceTo(L.point(a.x+dx*t,a.y+dy*t));
      if(d<bd){bd=d;best=f}
    }
  }
  return best;
}
/* split a frontline into two at the point nearest p; the pieces share that point exactly */
function splitFront(f,p){
  const P=f.pts.map(lp),pr=project(P,arcs(P),p),tot=arcs(P).pop();
  if(!f.closed&&(pr.s<12||tot-pr.s<12)){flash('Too close to the end to split.');return}
  commit();marks.splits.push({side:f.side,w:toW(toLL(pr.q))});
  refreshFronts();selId=null;quietUntil=Date.now()+300;renderAll();save();flash('Front split.');
}
/* grid cells a segment's bounding box covers */
function cellsOf(a,b,C){const r=[];
  for(let x=Math.floor(Math.min(a.x,b.x)/C);x<=Math.floor(Math.max(a.x,b.x)/C);x++)
    for(let y=Math.floor(Math.min(a.y,b.y)/C);y<=Math.floor(Math.max(a.y,b.y)/C);y++)r.push(x+','+y);return r}
/* every other frontline as an obstacle: hit(a,b) gives the first crossing along a->b, or null */
function obstacle(excludeId){
  const C=40,grid=new Map(),segs=[];
  for(const f of feats){
    if(f.type!=='front'||f.id===excludeId)continue;
    const P=f.pts.map(lp);
    for(let i=1;i<P.length;i++){const k=segs.push([P[i-1],P[i]])-1;for(const c of cellsOf(P[i-1],P[i],C)){let g=grid.get(c);if(!g)grid.set(c,g=[]);g.push(k)}}
  }
  return{
    hit(a,b){let best=null,bd=Infinity;const seen=new Set();
      for(const c of cellsOf(a,b,C)){const g=grid.get(c);if(!g)continue;
        for(const k of g){if(seen.has(k))continue;seen.add(k);const x=segX(a,b,segs[k][0],segs[k][1]);if(x){const d=a.distanceTo(x);if(d<bd){bd=d;best=x}}}}
      return best},
    crosses(P){for(let i=1;i<P.length;i++)if(this.hit(P[i-1],P[i]))return true;return false}
  };
}
/* add p to a freehand path unless that would cross an obstacle; if it would, stop just short of it.
   Returns true if the path was blocked (drawing carries on once the pointer is somewhere reachable again). */
let warnedAt=0;
function pushGuarded(path,p,ob,onAdd){
  const last=path[path.length-1],x=ob&&ob.hit(last,p);
  if(!x){path.push(p);onAdd&&onAdd(p);return false}
  const v=last.subtract(x),d=Math.hypot(v.x,v.y);
  if(d>6){const q=x.add(v.multiplyBy(4/d));if(q.distanceTo(last)>=3){path.push(q);onAdd&&onAdd(q)}}
  if(Date.now()-warnedAt>2500){warnedAt=Date.now();flash('Fronts can\u2019t cross each other.')}
  return true;
}
/* does front f meet another front end-to-end at its start (end=0) or end (end=1)? */
function joinedEnd(f,end){
  const E=lp(end?f.pts[f.pts.length-1]:f.pts[0]);
  return feats.some(o=>o!==f&&o.type==='front'&&(lp(o.pts[0]).distanceTo(E)<1.5||lp(o.pts[o.pts.length-1]).distanceTo(E)<1.5));
}
/* segment intersection point, or null */
function segX(a,b,c,d){
  const r=b.subtract(a),q=d.subtract(c),den=r.x*q.y-r.y*q.x;if(!den)return null;
  const t=((c.x-a.x)*q.y-(c.y-a.y)*q.x)/den,u=((c.x-a.x)*r.y-(c.y-a.y)*r.x)/den;
  return t>0&&t<1&&u>0&&u<1?L.point(a.x+r.x*t,a.y+r.y*t):null;
}
/* cut out any loop where a line crosses itself (keeps the outer path) */
const stepFor=(P,closed)=>{const a=arcs(closed?P.concat([P[0]]):P);return Math.max(5,a[a.length-1]/400)};
function removeLoops(P){
  // spatial grid so each segment is only tested against nearby segments
  let out=P.slice();
  for(let pass=0;pass<50;pass++){
    const C=40,grid=new Map(),cells=(a,b)=>cellsOf(a,b,C);
    for(let j=1;j<out.length;j++)for(const k of cells(out[j-1],out[j])){let c=grid.get(k);if(!c)grid.set(k,c=[]);c.push(j)}
    let hit=null;
    for(let i=1;i<out.length&&!hit;i++){
      let best=-1,bx=null;
      for(const k of cells(out[i-1],out[i]))for(const j of grid.get(k)){
        if(j<=i+1||j<=best)continue;
        const x=segX(out[i-1],out[i],out[j-1],out[j]);if(x){best=j;bx=x}
      }
      if(bx)hit=[i,best,bx];
    }
    if(!hit)break;
    const[i,j,x]=hit;out=out.slice(0,i).concat([x],out.slice(j));
  }
  return out;
}
/* nearest point on polyline P to p: {d, i (segment end index), q, s (arc length)} */
function project(P,arc,p){
  let best={d:Infinity,i:1,q:P[0],s:0};
  for(let i=1;i<P.length;i++){
    const a=P[i-1],b=P[i],dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l2)),q=L.point(a.x+dx*t,a.y+dy*t),d=q.distanceTo(p);
    if(d<best.d)best={d,i,q,s:arc[i-1]+Math.sqrt(l2)*t};
  }
  return best;
}
const setLive=(f,pts)=>{f.pts=pts.map(q=>{const g=ll(q);return[g.lat,g.lng]});if(f.closed&&f.pts.length)f.pts.push(f.pts[0]);groups.get(f.id)?.remove();groups.set(f.id,build(f).addTo(map))};
let bend=null;
/* units holding a sector ride along with it while their front is reshaped */
function locate(P,arc,g){const pr=project(P,arc,lp(g)),l=arc[pr.i]-arc[pr.i-1]||1;return{i:pr.i,t:(pr.s-arc[pr.i-1])/l,s:pr.s}}
function riders(f,P,arc){
  return secUnits(f).map(u=>{
    const a=locate(P,arc,u.sector.a),b=locate(P,arc,u.sector.b),ms=(a.s+b.s)/2,m=locate(P,arc,toLL(subPath(P,arc,ms,ms)[0]));
    let o=null;
    if(u.order){const raw=[lp(u.pos),...u.order.slice(1).map(lp)],orig=resample(raw,stepFor(raw,false),false),oa=arcs(orig);o={orig,arc:oa,total:oa[oa.length-1]}}
    return{u,a,b,m,pos:lp(u.pos),m0:P[m.i-1].add(P[m.i].subtract(P[m.i-1]).multiplyBy(m.t)),o};
  });
}
/* where is anchor k on the reshaped line? at(k) returns a layer point */
function moveRiders(rs,at){
  for(const r of rs){
    const u=r.u;u.sector.a=toLL(at(r.a));u.sector.b=toLL(at(r.b));
    const S=r.pos.add(at(r.m).subtract(r.m0));u.pos=toLL(S);
    if(r.o)u.order=joinOrder(r.o,S).map(toLL);
    drawUnit(u);
  }
}
el.addEventListener('pointerdown',e=>{
  if((tool!=='pan'&&tool!=='front')||e.button>0||e.target.closest('.leaflet-control'))return;
  const p=map.mouseEventToLayerPoint(e),f=nearestLine(p,14,tool==='front'?'front':null);if(!f)return;
  e.preventDefault();e.stopImmediatePropagation();el.setPointerCapture(e.pointerId);
  const closed=!!f.closed,raw=(f.closed?f.pts.slice(0,-1):f.pts).map(lp);let orig=resample(raw,stepFor(raw,closed),closed),arc=arcs(orig);
  const total=arc[arc.length-1]+(closed?orig[orig.length-1].distanceTo(orig[0]):0);
  const s0=project(closed?orig.concat([orig[0]]):orig,closed?arcs(orig.concat([orig[0]])):arc,p).s;
  // grabbed near an end of an open line: extend / redraw the tail instead of bending
  if(!closed&&f.type!=='front'&&(s0<24||total-s0<24)){
    const rev=s0<total-s0;if(rev){orig=orig.slice().reverse();arc=arcs(orig)}
    bend={f,mode:'extend',rev,orig,arc,total,p0:p,moved:false,cut:{i:orig.length-1,q:orig[orig.length-1]},tail:[],ob:f.type==='front'?obstacle(f.id):null,rs:f.type==='front'?riders(f,orig,arc):[]};
    return;
  }
  bend={f,mode:'bend',closed,orig,arc,total,s0,p0:p,moved:false,ob:null,w0:f.w,pin:f.type==='front'&&optJoin?[joinedEnd(f,0),joinedEnd(f,1)]:[false,false],rs:f.type==='front'?riders(f,orig,arc):[]};
},true);
el.addEventListener('pointermove',e=>{
  if(stroke||mpan||udrag||oext)return;
  const p=map.mouseEventToLayerPoint(e);
  if(!bend){if(tool==='pan'||tool==='front')el.classList.toggle('bend',!!nearestLine(p,14,tool==='front'?'front':null)||(orderEdit()&&!!orderEndAt(p)));return}
  const d=p.subtract(bend.p0),dist=Math.hypot(d.x,d.y);
  if(!bend.moved){if(dist<4)return;bend.moved=true;commit();selId=bend.f.id;el.classList.add('bending')}
  if(bend.mode==='extend'){
    const b=bend,last=b.tail[b.tail.length-1]||b.cut.q;
    if(p.distanceTo(last)<3)return;
    // running back along the line shortens it: cut where the pointer last touched the old line
    const pr=project(b.orig,b.arc,p);
    if(pr.d<10){b.cut={i:pr.i,q:pr.q};b.tail=[]}
    else{const path=[b.cut.q,...b.tail];pushGuarded(path,p,b.ob);b.tail=path.slice(1)}
    b.cur=removeLoops([...b.orig.slice(0,b.cut.i),b.cut.q,...b.tail]);
    // the old line is untouched up to the cut; anything past it is pulled back to the cut
    const cs=b.arc[b.cut.i-1]+b.orig[b.cut.i-1].distanceTo(b.cut.q);
    moveRiders(b.rs,k=>k.s>=cs?b.cut.q:b.orig[k.i-1].add(b.orig[k.i].subtract(b.orig[k.i-1]).multiplyBy(k.t)));
    setLive(b.f,b.rev?b.cur.slice().reverse():b.cur);
    return;
  }
  // bend: wide enough falloff that a pull can't fold the line over itself
  const R=(e.shiftKey?25:70)+dist*(e.shiftKey?1.7:2);
  const ws=bend.orig.map((q,i)=>{
    let a=Math.abs(bend.arc[i]-bend.s0);if(bend.closed)a=Math.min(a,bend.total-a);
    let w=falloff(a,R);
    // an end joined to another front stays put, so split fronts stay joined
    if(bend.pin[0])w*=Math.min(1,bend.arc[i]/(R*.5));
    if(bend.pin[1])w*=Math.min(1,(bend.total-bend.arc[i])/(R*.5));
    return w;
  });
  const pts=bend.orig.map((q,i)=>ws[i]?q.add(d.multiplyBy(ws[i])):q);
  // would any moved stretch cross another front? then keep the last valid shape until the pointer comes back
  if(bend.ob){for(let i=1;i<pts.length;i++)if((ws[i]||ws[i-1])&&bend.ob.hit(pts[i-1],pts[i])){
    if(Date.now()-warnedAt>2500){warnedAt=Date.now();flash('Fronts can\u2019t cross each other.')}return}}
  bend.cur=removeLoops(pts);bend.pts=pts;bend.ws=ws;
  moveRiders(bend.rs,k=>pts[k.i-1].add(pts[k.i].subtract(pts[k.i-1]).multiplyBy(k.t)));
  setLive(bend.f,bend.cur);
});
const endBend=()=>{
  if(!bend)return;
  const b=bend;bend=null;el.classList.remove('bending');
  if(!b.moved){selId=b.f.id;quietUntil=Date.now()+300;renderAll();return} // a plain click selects the line
  let pts=b.cur;
  if(b.mode==='extend'&&b.tail.length){
    // smooth the new tail and the joint, leave the untouched part of the line alone
    const keep=b.orig.slice(0,Math.max(0,b.cut.i-3));
    const tail=L.LineUtil.simplify([...b.orig.slice(Math.max(0,b.cut.i-3),b.cut.i),b.cut.q,...b.tail],1.8);
    pts=removeLoops(keep.concat(chaikin(tail,false)));
    if(b.ob&&b.ob.crosses(pts))pts=b.cur;
  }
  const simp=L.LineUtil.simplify(pts,.8);
  pts=b.ob&&b.ob.crosses(simp)?pts:simp;
  if(pts.length<2){renderAll();return}
  if(b.mode==='extend'&&b.rev)pts.reverse();
  if(b.f.type==='front'){
    // a front is the edge of its side's ground: the ground between the old and new line changes hands.
    // Only the stretch that moved is handed over; the rest keeps its exact points, so no hairline slivers.
    const W=b.f.closed?b.w0.slice(0,-1):b.w0,moved=b.ws?b.ws.map(w=>w>.002):[];
    const i0=moved.indexOf(true),i1=moved.lastIndexOf(true);
    if(i0<0){renderAll();return}
    const wrap=b.closed&&(moved[0]||moved[moved.length-1]);
    if(b.closed&&(wrap||i1-i0>moved.length*.8))reshape(b.f.side,W,removeLoops(b.pts).map(q=>toW(toLL(q))),true);
    else{
      // find where the moved stretch starts and ends on the exact line by position, not by distance along it
      // (the smoothed copy used while dragging is a little shorter, and that error grows along the front)
      const R=W.map(fromW).map(lp),ra=arcs(R);
      const A=project(R,ra,b.orig[Math.max(0,i0-1)]),B=project(R,ra,b.orig[Math.min(b.orig.length-1,i1+1)]);
      const j0=Math.max(0,A.i-1),j1=Math.min(R.length-1,Math.max(B.i,j0+1));
      const mid=removeLoops(b.pts.slice(i0,i1+1));
      const nw=[W[j0],...chaikin(mid,false).map(q=>toW(toLL(q))),W[j1]]; // every point kept (simplifying in pixels made long straight chords when zoomed in)
      reshape(b.f.side,W.slice(j0,j1+1),nw,false);
    }
    groundChanged([]);tidyFronts();quietUntil=Date.now()+300;renderAll();save();return;
  }
  b.f.pts=pts.map(toLL);
  // a sector the line was pulled back over entirely is gone: its unit is released where it stands
  const lost=b.rs.filter(r=>r.u.sector&&map.distance(r.u.sector.a,r.u.sector.b)<300).map(r=>(r.u.sector=null,uName(r.u)));
  if(lost.length)flash(`${lost.join(', ')} lost ${lost.length>1?'their sectors':'its sector'}: the front no longer reaches there.`);
  tidyFronts();quietUntil=Date.now()+300;renderAll();save();
};
el.addEventListener('pointerup',endBend);
el.addEventListener('pointercancel',endBend);

/* ---------- freehand drawing: lines, arrows and unit orders ---------- */
let stroke=null,temp=null,orderGroup=null,orderUnit=null,orderBtn=0,orderGo=false,strokeOb=null,orderPin=false,pinMark=null;
/* an order drawn from a unit that has moved since (the clock runs while you draw): the line as it should go from where the
   unit is now, `S`. The part it has already gone past is dropped, and the start of what's left is eased over to the unit
   (`ease`), so it never turns back to pick the line up. P: the line, in layer points, from where the unit was. */
function fromHere(P,S,ease=true){
  const d0=S.distanceTo(P[0]);if(P.length<2||d0<1)return[S,...P.slice(1)];
  // the nearest point on it, looking no further along than the unit can have come (the line may loop back past here)
  const arc=arcs(P),max=d0*1.6+8;let bd=Infinity,q=P[0],bi=1,bs=0;
  for(let i=1;i<P.length&&arc[i-1]<=max;i++){const a=P[i-1],b=P[i],l=arc[i]-arc[i-1]||1,
      t=Math.max(0,Math.min(1,(max-arc[i-1])/l,((S.x-a.x)*(b.x-a.x)+(S.y-a.y)*(b.y-a.y))/(l*l))),c=L.point(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t),d=c.distanceTo(S);
    if(d<=bd){bd=d;q=c;bi=i;bs=arc[i-1]+l*t}}
  const left=arc[arc.length-1]-bs,end=P[P.length-1];
  if(left<1)return end.distanceTo(L.LineUtil.closestPointOnSegment(end,P[0],S))<20?[S]:[S,end]; // gone past all of it: nothing left to do
  const e=S.subtract(q),len=Math.min(left,Math.max(40,3*bd)),out=[S];
  for(let i=bi;i<P.length;i++){const w=ease?Math.max(0,1-(arc[i]-bs)/len):0,c=w?P[i].add(e.multiplyBy(w)):P[i];
    if(i===P.length-1||c.distanceTo(out[out.length-1])>1)out.push(c)}
  return out;
}
// it went past the whole order while that was being drawn: it's where it was sent, so it stops
function passedAll(u){commit();u.order=null;u.exec=false;delete u.pin;delete u.going;selId=u.id;quietUntil=Date.now()+300;renderAll();save();flash(`${uName(u)} is already past the end of that order: it stops here.`)}
// while an order is being drawn: its line keeps starting at the unit
function orderPreview(){if(!stroke||!orderUnit||!temp)return;const P=fromHere(stroke,lp(orderUnit.pos));temp.setLatLngs(P.map(ll));groupPreview(P)}
function startOrder(u,e,go){
  orderGroup=isGroup(u)?pickedUnits():null; // one of several selected: an order for them all
  orderUnit=u;orderBtn=e.button;orderGo=go;stroke=[lp(u.pos)];
  orderPin=e.shiftKey&&!go&&tool==='order'&&omode==='draw'; // Shift: a holding attack, if it's dragged (a click: one more selected)
  temp=L.polyline([u.pos],{color:COL[u.side],weight:4,dashArray:go?null:'9 6'}).addTo(map);
}
el.addEventListener('pointerdown',e=>{
  if(e.target.closest('.leaflet-control'))return;
  if(tool==='front'&&e.button===2&&!unitAt(e)){
    const p=map.mouseEventToLayerPoint(e),f=nearestLine(p,14,'front');if(!f)return;
    e.preventDefault();splitFront(f,p);return;
  }
  if((tool==='order'&&e.button===0)||e.button===2||(tool==='pan'&&e.button===0&&e.shiftKey)){
    const u=unitAt(e);
    if(!u){ // right-drag from empty ground: a box to select units (Shift adds to the selection, and does it with the left button too; with Ctrl, in order-move mode, a defensive line)
      if(e.button===2||e.shiftKey){if(e.button===2&&(e.ctrlKey||e.altKey)&&tool==='pan'&&mmode==='order')startDline(e);else if(tool==='pan'||tool==='order')startBox(e)}
      else flash('Start the arrow on a unit.');return}
    e.preventDefault();el.setPointerCapture(e.pointerId);
    startOrder(u,e,false);
    return;
  }
  if(!['front','arrow'].includes(tool)||e.button>0||tool==='front'&&fmode==='trace')return;
  e.preventDefault();el.setPointerCapture(e.pointerId);
  stroke=[map.mouseEventToLayerPoint(e)];strokeOb=null;
  temp=L.polyline([ll(stroke[0])],{color:COL[side],weight:4}).addTo(map);
});
el.addEventListener('pointermove',e=>{
  if(!stroke)return;
  const p=map.mouseEventToLayerPoint(e);
  if(p.distanceTo(stroke[stroke.length-1])<3)return;
  pushGuarded(stroke,p,orderUnit?null:strokeOb,q=>temp.addLatLng(ll(q)));
  if(orderUnit)orderPreview();
  if(orderPin)showPinTarget(orderUnit,stroke.map(toLL));
  else if(orderUnit){const no=shutWhy(toLL(p),orderUnit);if(no)$('hint').textContent=no==='water'?'Over water: carry on to the far shore and the order will find a bridge or a way round.':'Mountains: carry on past them and the order will find a road through or a way round.'}
});
const finish=e=>{
  if(!stroke||mpan)return;
  temp.remove();pinMark?.remove();pinMark=null;
  const pin=orderPin;orderPin=false;
  const drawn=stroke;let pts=L.LineUtil.simplify(stroke,1.8);stroke=null;
  if(orderUnit){
    const u=orderUnit,go=orderGo,us=orderGroup;orderUnit=orderGroup=null;orderGo=false;endGroupPreview();
    if(pts.length<2||pts[0].distanceTo(pts[pts.length-1])<20){
      if(pin){quietUntil=Date.now()+300;pickMore(u);return}
      if(orderBtn===2&&u.order){commit();u.order=null;selId=u.id;renderAll();save();flash('Order cancelled.')}
      else if(go){selId=u.id;renderAll()} // a click in order-move mode just selects the unit
      return;
    }
    pts=L.LineUtil.simplify(fromHere(drawn,lp(u.pos)),1.8);
    if(pts.length<2){passedAll(u);return}
    if(us&&pin){flash('Holding attacks are given one unit at a time.');return}
    if(us){quietUntil=Date.now()+300;groupOrder(us,u,chaikin(pts,false),go);return}
    const raw=chaikin(pts,false).map(toLL);raw[0]=u.pos.slice();
    const now=P=>{const Q=fromHere(P.map(lp),lp(u.pos),false).map(toLL);Q[0]=u.pos.slice();return Q}; // (it may have moved on while a way over water was found)
    if(pin){quietUntil=Date.now()+300;aimPin(u,raw,()=>{if(activeOg)u.og=activeOg});return}
    const set=(P,msg)=>{P=now(P);if(P.length<2){passedAll(u);return}commit();u.order=P;u.exec=false;delete u.pin;if(activeOg)u.og=activeOg;selId=u.id;quietUntil=Date.now()+300;
      if(go){execute([u],null,true);if(msg)flash(msg);riverNote(u,msg);return} // order move: it sets off now
      renderAll();save();if(msg)flash(msg);riverNote(u,msg)};
    routeOrderOverWater(raw,u).then(r=>{
      if(!r.bridges&&!r.round&&!r.stopped){set(raw);return}
      const P=L.LineUtil.simplify(r.pts.map(lp),.8).map(toLL);
      const ob=inWay(r),why=r.stopped==='ends'?`it ends ${r.end}`:`there\u2019s no ${noWay(r)} or way round nearby`;
      if(P.length<2||pathKm(P)<.2){flash(`${ob[0].toUpperCase()+ob.slice(1)} in the way, and ${why}.`);return}
      set(P,r.stopped?`Order stops short of the ${ob}: ${why}.`:wayMsg(r));
    },()=>set(raw));
    return;
  }
  if(tool==='front'){
    if(pts.length<3){flash('Draw around the ground to add (or, inside your ground, to cut away).');return}
    commit();outline(side,chaikin(pts,true).map(q=>toW(toLL(q))));groundChanged([]);renderAll();save();return;
  }
  if(pts.length<2||pts[0].distanceTo(pts[pts.length-1])<8)return;
  const sm=chaikin(pts,false);
  pts=strokeOb&&strokeOb.crosses(sm)?pts:sm;strokeOb=null;
  commit();
  feats.push({id:newId(),type:tool,side,flip:false,pts:pts.map(toLL)});renderAll();save();
};
el.addEventListener('pointerup',finish);

/* ---------- defensive lines (Move tool, order mode: Ctrl + right-drag on the map) ----------
   The selected unit's own front: drawn on ground its side holds (or has taken), at most its frontage long. It holds it
   as a sector, like a stretch of a front, facing the enemy's side; the unit marches there straight away. It doesn't
   break open like a front: if the unit is beaten (or leaves it), the line is gone. */
let dline=null;
function startDline(e){
  const u=getSel();
  if(!u||u.type||!(u.brigs||[]).length){flash('Select a unit first, then Ctrl + right-drag on the map to draw its defensive line.');return}
  const p=map.mouseEventToLayerPoint(e),own=heldTest(u.side),q=toLL(p);
  if(!own(q[1],q[0])){flash('A defensive line goes on ground your side holds or has taken.');return}
  e.preventDefault();el.setPointerCapture(e.pointerId);
  dline={u,own,pts:[p],m:0,max:frontageKm(u)*1000,full:false,off:false,
    line:L.polyline([ll(p)],{color:COL[u.side],weight:4,dashArray:'10 6',interactive:false}).addTo(map),
    face:L.layerGroup().addTo(map),faceAt:0};
}
// after the drawn points change: length, preview line, facing and hint
function dlineSync(d){
  d.m=0;for(let i=1;i<d.pts.length;i++)d.m+=map.distance(ll(d.pts[i-1]),ll(d.pts[i]));
  d.line.setLatLngs(d.pts.map(ll));dlineFace(d);
  $('hint').textContent=`Defensive line for ${uName(d.u)}: ${dkm(d.m/1000)} of ${dkm(d.max/1000)} frontage`+(d.full?' (full length)':'');
}
// while drawing: the teeth show which way the line will face (toward the enemy), worked out again as it grows
function dlineFace(d,force){
  const now=Date.now();clearTimeout(d.faceT);
  if(!force&&now-d.faceAt<120){d.faceT=setTimeout(()=>{if(dline===d)dlineFace(d,true)},130);return}d.faceAt=now;
  d.face.clearLayers();if(d.pts.length<2||d.m<300)return;
  const P=d.pts,f={side:d.u.side,flip:dlineFlip({side:d.u.side,flip:false},P)},dir=f.flip?-1:1,ticks=[];
  walk(P,14,7,(p,[dx,dy])=>ticks.push([ll(p),ll(p.add(L.point(-dy*dir*9,dx*dir*9)))]));
  L.polyline(ticks,{color:COL[d.u.side],weight:3,interactive:false,lineCap:'butt'}).addTo(d.face);
  // and an arrow from the middle, pointing toward the enemy
  const arc=arcs(P),tot=arc[arc.length-1],m=subPath(P,arc,tot/2,tot/2)[0],i=Math.max(1,project(P,arc,m).i),v=P[i].subtract(P[i-1]),l=Math.hypot(v.x,v.y)||1;
  const n=L.point(-v.y*dir/l,v.x*dir/l),tip=m.add(n.multiplyBy(34)),base=m.add(n.multiplyBy(20)),s=L.point(-n.y,n.x).multiplyBy(8);
  L.polyline([ll(m.add(n.multiplyBy(10))),ll(base)],{color:COL[d.u.side],weight:3,interactive:false}).addTo(d.face);
  L.polygon([ll(tip),ll(base.add(s)),ll(base.subtract(s))],{color:halo(),weight:1.5,fillColor:COL[d.u.side],fillOpacity:1,interactive:false}).addTo(d.face);
}
// a left click while drawing cancels it (pressed with the right button held, it can come as a pointermove or a mousedown)
// (the left button's release then mustn't count as a click on the map, which would deselect the unit)
function cancelDline(){if(!dline)return;const d=dline;dline=null;d.line.remove();d.face.remove();eatClickUntil=Date.now()+5000;flash('Defensive line cancelled.')}
el.addEventListener('mousedown',e=>{if(dline&&e.button===0){e.preventDefault();e.stopImmediatePropagation();cancelDline()}},true);
el.addEventListener('pointerdown',e=>{if(dline&&e.button===0){e.preventDefault();e.stopImmediatePropagation();cancelDline()}},true);
el.addEventListener('pointermove',e=>{
  if(!dline)return;
  if(e.buttons&1){cancelDline();return}
  const d=dline,p=map.mouseEventToLayerPoint(e),last=d.pts[d.pts.length-1];
  if(d.full||p.distanceTo(last)<3)return;
  const q=toLL(p);
  if(!d.own(q[1],q[0])){if(!d.off){d.off=true;flash('A defensive line stops where your side’s ground ends.')}return}
  d.off=false;
  // no doubling back: coming back over the line drawn so far cuts it back to there (the last 30 px don't count)
  if(d.pts.length>2){const arc=arcs(d.pts),tot=arc[arc.length-1];let k=d.pts.length;while(k>1&&tot-arc[k-1]<30)k--;
    if(k>1){const P=d.pts.slice(0,k),pr=project(P,arcs(P),p);
      if(pr.d<8){d.pts=[...P.slice(0,pr.i),pr.q];d.full=false;dlineSync(d);return}}}
  const seg=map.distance(ll(last),ll(p));let np=p;
  if(d.m+seg>=d.max){np=last.add(p.subtract(last).multiplyBy((d.max-d.m)/(seg||1)));d.full=true}
  d.pts.push(np);
  // nor crossing itself: a loop is cut out where the new stretch crosses an earlier one
  const n0=d.pts.length;d.pts=removeLoops(d.pts);if(d.pts.length<n0)d.full=false;
  dlineSync(d);
});
function endDline(){
  if(!dline)return;
  const d=dline,u=d.u;dline=null;d.line.remove();d.face.remove();$('hint').textContent=toolHint();
  if(d.m<1000){if(d.pts.length>1)flash('Too short for a defensive line: drag at least 1 km.');return}
  let P=removeLoops(L.LineUtil.simplify(chaikin(L.LineUtil.simplify(removeLoops(d.pts),1.5),false),.8));
  if(P.length<2)return;
  const f={id:newId(),type:'dfront',side:u.side,unit:u.id,flip:false,pts:P.map(toLL),name:`${uShort(u)} defensive line`};
  f.flip=dlineFlip(f,P);
  commit();feats.push(f);
  u.sector={front:f.id,a:f.pts[0].slice(),b:f.pts[f.pts.length-1].slice()};
  // the unit stands just behind the middle of its line
  const arc=arcs(P),tot=arc[arc.length-1],S=frontSpot(u)||toLL(subPath(P,arc,tot/2,tot/2)[0]);
  const msg=`${dkm(pathKm(f.pts))} defensive line`;
  if(optJump){delete u.going;u.pos=S;u.order=null;u.exec=false;flash(`${uName(u)} now holds a ${msg}.`)}
  else{toSector(u,u.pos.slice(),S);if(!running)setRunning(true);flash(`${uName(u)} is heading for its ${msg}.`)}
  selId=u.id;quietUntil=Date.now()+300;renderAll();save();
}
el.addEventListener('pointerup',endDline);
el.addEventListener('pointercancel',endDline);
// which way a defensive line faces: toward the enemy's ground on one side (the nearer), else toward the nearest enemy unit
function dlineFlip(f,P){
  const arc=arcs(P),tot=arc[arc.length-1],mid=subPath(P,arc,tot/2,tot/2)[0],i=Math.max(1,project(P,arc,mid).i);
  const back=behind([P[i-1],mid,P[i]],f,1)[1].subtract(mid),en=heldTest(other(f.side)),mpp=mppAt(mid);
  for(const km of[1,2,4,7,12,20,35,60,100]){
    const off=back.multiplyBy(km*1000/mpp),a=toLL(mid.add(off)),b=toLL(mid.subtract(off)),ea=en(a[1],a[0]),eb=en(b[1],b[0]);
    if(ea!==eb)return ea; // the enemy is on the side it would stand on: turn it round
  }
  let best=null;for(const o of units)if(o.side!==f.side&&o.pos){const d=lp(o.pos).distanceTo(mid);if(!best||d<best.d)best={d,o}}
  if(best){const v=lp(best.o.pos).subtract(mid);return v.x*back.x+v.y*back.y>0}
  return false;
}
/* ---------- fronts on the edge of taken ground (see gainEdges): tracing them with the Frontline tool, and the
   Move tool's drop target ---------- */
// the edges near layer point p, as runs in layer px; kept in `cache` for the gesture, rebuilt when the pointer strays far
function edgesNear(cache,sd,p){
  if(cache.runs&&cache.c.distanceTo(p)<cache.r*.5)return cache.runs;
  const q=toW(toLL(p)),m=30000*kAt(q),B=[q[0]-m,q[1]-m,q[0]+m,q[1]+m];
  cache.c=p;cache.r=30000/mppAt(p);
  cache.runs=gainEdges(sd,B).map(r=>{const P=r.pts.map(w=>lp(fromW(w))),arc=arcs(P),tot=arc[arc.length-1];
    // a closed run is laid out three times over, so a stretch can run across its start
    const P3=r.closed?[...P,...P.slice(1),...P.slice(1)]:P;return{P,arc,tot,closed:r.closed,P3,arc3:r.closed?arcs(P3):arc,off:r.closed?tot:0}});
  return cache.runs;
}
function nearestEdge(runs,p,maxD){let best=null;for(const run of runs){const pr=project(run.P,run.arc,p);if(pr.d<maxD&&(!best||pr.d<best.pr.d))best={run,pr}}return best}
// the stretch of a run from s1 to s2 (arc positions, px; on a closed run they may go past either end)
const runSpan=(run,s1,s2)=>subPath(run.P3,run.arc3,Math.min(s1,s2)+run.off,Math.max(s1,s2)+run.off);
// a stretch `want` px long centred on s, slid back from an open run's ends
function pieceAt(run,s,want){
  if(run.closed){const w=Math.min(want,run.tot-1);return runSpan(run,s-w/2,s+w/2)}
  const w=Math.min(want,run.tot);let a=s-w/2,b=s+w/2;if(a<0){b-=a;a=0}if(b>run.tot){a-=b-run.tot;b=run.tot}
  return runSpan(run,Math.max(0,a),b);
}
// a new edge front along Q (layer px), its teeth away from its side's ground
function makeEdgeFront(sd,Q){
  const n=feats.filter(f=>f.type==='efront').reduce((m,f)=>Math.max(m,+((f.name||'').match(/^Edge front (\d+)$/)||[0,0])[1]),0)+1;
  const f={id:newId(),type:'efront',side:sd,flip:false,pts:L.LineUtil.simplify(Q,.6).map(toLL),name:`Edge front ${n}`};
  const P=f.pts.map(lp),arc=arcs(P),tot=arc[arc.length-1],own=heldTest(sd);let vote=0;
  for(const t of[.1,.3,.5,.7,.9]){const m=subPath(P,arc,tot*t,tot*t)[0],i=Math.max(1,project(P,arc,m).i),back=behind([P[i-1],m,P[i]],f,1)[1].subtract(m),mpp=mppAt(m);
    for(const d of[150,400,1000]){const a=toLL(m.add(back.multiplyBy(d/mpp))),b=toLL(m.subtract(back.multiplyBy(d/mpp))),oa=own(a[1],a[0]),ob=own(b[1],b[0]);
      if(oa!==ob){vote+=oa?1:-1;break}}}
  f.flip=vote<0;return f;
}
// Frontline tool, trace mode: right-drag along an edge; a left click cancels
let etrace=null;
el.addEventListener('pointerdown',e=>{
  if(tool!=='front'||fmode!=='trace'||e.target.closest('.leaflet-control'))return;
  if(etrace&&e.button===0){e.preventDefault();e.stopImmediatePropagation();cancelTrace();return}
  if(e.button!==2)return;
  e.preventDefault();e.stopImmediatePropagation();
  const p=map.mouseEventToLayerPoint(e),cache={},hit=nearestEdge(edgesNear(cache,side,p),p,20);
  if(!hit){flash(`Start on the edge of ground ${sideName(side)} has taken (the hatched ground): right-drag along it.`);return}
  el.setPointerCapture(e.pointerId);
  etrace={run:hit.run,s0:hit.pr.s,s:hit.pr.s,g:L.layerGroup().addTo(map)};
},true);
el.addEventListener('mousedown',e=>{if(etrace&&e.button===0){e.preventDefault();e.stopImmediatePropagation();cancelTrace()}},true);
function cancelTrace(){if(!etrace)return;etrace.g.remove();etrace=null;eatClickUntil=Date.now()+5000;flash('Tracing cancelled.')}
el.addEventListener('pointermove',e=>{
  if(!etrace)return;if(e.buttons&1){cancelTrace();return}
  const t=etrace,run=t.run,p=map.mouseEventToLayerPoint(e),pr=project(run.P,run.arc,p);if(pr.d>120)return;
  let s=pr.s;
  // on a closed run, keep going the same way round (and never more than once round)
  if(run.closed){s=[s-run.tot,s,s+run.tot].reduce((b,x)=>Math.abs(x-t.s)<Math.abs(b-t.s)?x:b);s=Math.max(t.s0-run.tot+1,Math.min(t.s0+run.tot-1,s))}
  t.s=s;const Q=runSpan(run,t.s0,s);t.g.clearLayers();
  if(Q.length<2)return;
  L.polyline(Q.map(ll),{color:halo(),weight:10,opacity:.7,interactive:false}).addTo(t.g);
  L.polyline(Q.map(ll),{color:COL[side],weight:5,interactive:false}).addTo(t.g);
  $('hint').textContent=`Front on the edge of taken ground: ${dkm(pathKm(Q.map(ll)))}`;
});
function endTrace(){
  if(!etrace)return;const t=etrace;etrace=null;t.g.remove();$('hint').textContent=toolHint();
  const Q=runSpan(t.run,t.s0,t.s);if(Q.length<2||pathKm(Q.map(ll))<.5)return;
  commit();const f=makeEdgeFront(side,Q);feats.push(f);selId=f.id;quietUntil=Date.now()+300;renderAll();save();
  flash(`${f.name}: ${dkm(pathKm(f.pts))} on the edge of taken ground. Drag a unit onto it to hold it.`);
}
el.addEventListener('pointerup',endTrace);
el.addEventListener('pointercancel',endTrace);
/* ---------- no zooming mid-gesture: shapes being edited are held in screen pixels ---------- */
const busy=()=>!!(bend||udrag||stroke||oext||dline||etrace||pbox||gdrag);
el.addEventListener('wheel',e=>{if(busy()){e.preventDefault();e.stopImmediatePropagation()}},{capture:true,passive:false});
el.addEventListener('dblclick',e=>{if(busy())e.stopImmediatePropagation()},true);
document.addEventListener('keydown',e=>{if(busy()&&['+','-','=','_'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation()}},true);
// if a zoom starts anyway (e.g. Jump to, pinch), finish the gesture first at the current scale
map.on('zoomstart',()=>{dropBox();dropGdrag();if(etrace)endTrace();if(dline)endDline();if(oext)endOext();if(bend)endBend();if(udrag)endUdrag();if(stroke)finish()});
el.addEventListener('pointercancel',()=>{if(temp)temp.remove();pinMark?.remove();pinMark=null;stroke=null;orderUnit=orderGroup=null;orderGo=false;orderPin=false;endGroupPreview()});

