/* ---------- several units at once ----------
   Right-drag on empty ground (Move tool, and Order tool in draw mode) boxes units in: `picked` holds their ids, two or
   more, of the player's side (the one being drawn for); corps are left out, they only organise. Picking any one thing (selId) ends it (see renderAll).
   Dragged with the Move tool in instant mode they go to a front (each to its own stretch) or are set down together; an
   order drawn from one of them is an order for all. */
const BAR_MAX=6,CORPS_MAX=4;
const pickedUnits=()=>units.filter(u=>picked.has(u.id));
const isGroup=u=>picked.size>1&&picked.has(u.id);
function unpick(){if(!picked.size)return false;picked.clear();return true}
// called by renderAll: drops units that are gone, gives way to a single selection, and brings the bar up to date
function syncPicked(){
  if(picked.size&&selId)picked.clear();
  for(const id of picked)if(!byId(id))picked.delete(id);
  if(picked.size===1){selId=[...picked][0];picked.clear()}
}

// what's selected now, one or several (corps aside), if they're of this side
const selectedOf=s=>{const u=byId(selId),U=picked.size?pickedUnits():u?[u]:[];return U.filter(x=>x.side===s&&x.size!=='XXX')};
// Shift-click: adds a unit to what's selected, or takes it out
function pickMore(u){
  if(u.size==='XXX'){flash('A corps can\u2019t be selected along with other units.');return}
  if((picked.size||byId(selId))&&!selectedOf(u.side).length&&byId(selId)?.size!=='XXX'){flash('Only units of one side can be selected together.');return}
  const S=new Set(selectedOf(u.side).map(x=>x.id));if(!S.delete(u.id))S.add(u.id);
  selId=null;picked=S;renderAll();
}

/* ---------- the box ---------- */
let pbox=null;
function startBox(e){
  e.preventDefault();el.setPointerCapture(e.pointerId);const p=map.mouseEventToContainerPoint(e);
  pbox={p0:p,p,el:null,add:e.shiftKey};
}
const boxHas=()=>{
  const a=pbox.p0,b=pbox.p,x0=Math.min(a.x,b.x),x1=Math.max(a.x,b.x),y0=Math.min(a.y,b.y),y1=Math.max(a.y,b.y);
  return units.filter(u=>{if(u.side!==side||u.size==='XXX')return false;const q=map.latLngToContainerPoint(u.pos);return q.x>=x0&&q.x<=x1&&q.y>=y0&&q.y<=y1});
};
el.addEventListener('pointermove',e=>{
  if(!pbox)return;const b=pbox;b.p=map.mouseEventToContainerPoint(e);
  if(!b.el){if(b.p.distanceTo(b.p0)<5)return;b.el=document.createElement('div');b.el.className='pickbox';el.appendChild(b.el)}
  Object.assign(b.el.style,{left:Math.min(b.p.x,b.p0.x)+'px',top:Math.min(b.p.y,b.p0.y)+'px',width:Math.abs(b.p.x-b.p0.x)+'px',height:Math.abs(b.p.y-b.p0.y)+'px'});
  const n=boxHas().length;$('hint').textContent=n?`${n} unit${n===1?'':'s'}${b.add?' to add':''}. Esc cancels.`:'Drag a box over units to select them. Esc cancels.';
});
function endBox(){
  if(!pbox)return;const{add}=pbox,got=pbox.el?boxHas():null;dropBox();quietUntil=Date.now()+300;if(!got||add&&!got.length)return; // a plain click does nothing
  const all=[...(add?selectedOf(side):[]),...got];selId=null;picked=new Set(all.map(u=>u.id));renderAll();
}
function dropBox(){if(!pbox)return;pbox.el?.remove();pbox=null;$('hint').textContent=toolHint()}
el.addEventListener('pointerup',endBox);
el.addEventListener('pointercancel',dropBox);

/* ---------- dragging them all (Move tool, instant mode) ---------- */
let gdrag=null;
function startGdrag(u,e){gdrag={u,us:pickedUnits(),p0:map.mouseEventToLayerPoint(e),d:null,g:null,front:null}}
el.addEventListener('pointermove',e=>{
  if(!gdrag)return;const G=gdrag,p=map.mouseEventToLayerPoint(e),d=p.subtract(G.p0);
  if(!G.g){if(Math.hypot(d.x,d.y)<4)return;el.classList.add('bending');G.g=L.layerGroup().addTo(map);
    G.at=G.us.map(u=>lp(u.pos));
    G.ghost=G.us.map(u=>L.marker(u.pos,{interactive:false,keyboard:false,opacity:.6,zIndexOffset:1500,icon:L.divIcon({className:'unit-icon',iconSize:[62,82],iconAnchor:[31,31],html:`<div class="u"><i style="${uRot(uDeg(u))}">${unitSVG(u.kind,u.size,u.side)}</i></div>`})}).addTo(G.g))}
  G.d=d;G.ghost.forEach((m,i)=>m.setLatLng(ll(G.at[i].add(d))));
  const f=frontNear(p,G.u.side,30)?.f||null;
  if(f!==G.front){G.line?.remove();G.front=f;G.room=null;
    if(f){G.room=frontRoom(f,G.us);G.line=L.polyline(f.pts,{color:G.room.ok?'#ffd84a':'#ff5a4a',weight:7,opacity:.85,interactive:false}).addTo(G.g)}}
  $('hint').textContent=!f?`Moving ${G.us.length} units. Drop them on a front to assign them to it. Esc cancels.`:
    G.room.ok?`Release to put ${G.us.length} units on ${frontName(f)}, each where it gets to quickest.`:tooSmall(f,G.room);
});
function dropGdrag(){if(!gdrag)return null;const G=gdrag;gdrag=null;G.g?.remove();el.classList.remove('bending');$('hint').textContent=toolHint();return G}
function endGdrag(){
  const G=dropGdrag();if(!G)return;quietUntil=Date.now()+300;
  if(!G.d){selId=G.u.id;renderAll();return} // a click: just that one
  if(G.front){if(G.room.ok)groupToFront(G.us,G.front);else flash(tooSmall(G.front,G.room))}
  else groupMove(G.us,G.d);
}
el.addEventListener('pointerup',endGdrag);
el.addEventListener('pointercancel',dropGdrag);
// those that can be told what to do: not ones falling back
function ready(us){const ok=us.filter(u=>byId(u.id)===u&&!u.retreat);return{ok,note:ok.length<us.length?` ${us.length-ok.length} falling back left out.`:''}}
// set down together, as far apart as they were
async function groupMove(all,d){
  const{ok:us,note}=ready(all);if(!us.length){flash('Those units are all falling back.');return}
  const to=us.map(u=>toLL(lp(u.pos).add(d))),z=map.getZoom();await Promise.all(to.map(q=>ensureWaterLL([q],0).catch(()=>{})));
  if(us.some(u=>byId(u.id)!==u)||map.getZoom()!==z)return;
  const bad=to.filter((q,i)=>shutLL(q,us[i])).length;
  if(bad){flash(`Not moved: ${bad} of them would end up in water or mountains.`);return}
  commit();
  us.forEach((u,i)=>{
    if(u.going||u.pin){u.order=null;u.exec=false;delete u.going;delete u.pin}
    u.sector=null;
    if(u.order&&u.order.length>1){const raw=[lp(u.pos),...u.order.slice(1).map(lp)],orig=resample(raw,stepFor(raw,false),false),arc=arcs(orig);
      u.order=L.LineUtil.simplify(joinOrder({orig,arc,total:arc[arc.length-1]},lp(to[i])),.8).map(toLL)}
    u.pos=to[i]});
  renderAll();save();flash(`${us.length} units moved.${note}`);
}

/* ---------- onto a front: each its full frontage, where it gets to quickest ---------- */
// a front's length in real metres: point at m, and how far along a mercator point is
function frontRule(f){
  const P=f.pts.map(toW),W=[0],M=[0];for(let i=1;i<P.length;i++){const l=len(sub(P[i],P[i-1]));W.push(W[i-1]+l);M.push(M[i-1]+l/kAt(P[i]))}
  const tot=M[M.length-1];
  return{P,tot,of:q=>{const r=projW(P,q);return M[r.i-1]+(r.s-W[r.i-1])/((W[r.i]-W[r.i-1])||1)*(M[r.i]-M[r.i-1])},
    at:m=>{let lo=1,hi=P.length-1;while(lo<hi){const k=(lo+hi)>>1;if(M[k]<m)lo=k+1;else hi=k}const t=Math.max(0,Math.min(1,(m-M[lo-1])/((M[lo]-M[lo-1])||1)));return add(P[lo-1],sub(P[lo],P[lo-1]),t)}};
}
const wantM=u=>frontageKm(u)*1000;
// takes [a,b] out of a list of free stretches
const carve=(gaps,a,b)=>gaps.flatMap(([x,y])=>b<=x||a>=y?[[x,y]]:[[x,a],[b,y]].filter(([p,q])=>q-p>1));
// do stretches of these widths all fit? (widest first, each into the first gap it fits)
function packs(gaps,ws){const G=gaps.map(([a,b])=>b-a);return ws.slice().sort((a,b)=>b-a).every(w=>{const i=G.findIndex(g=>g>=w*.999);if(i<0)return false;G[i]-=w;return true})}
function frontRoom(f,us){
  const R=frontRule(f),me=new Set(us);let gaps=[[0,R.tot]];
  for(const o of secUnits(f))if(!me.has(o)){const a=R.of(toW(o.sector.a)),b=R.of(toW(o.sector.b));gaps=carve(gaps,Math.min(a,b),Math.max(a,b))}
  const ws=us.map(wantM);
  return{R,gaps,ok:packs(gaps,ws),need:ws.reduce((a,b)=>a+b,0)/1000,free:gaps.reduce((t,[a,b])=>t+b-a,0)/1000};
}
const tooSmall=(f,r)=>`${frontName(f)} is too small for all of them: they need ${dkm(r.need)}, and ${dkm(r.free)} of it is free.`;
// where along it each unit would get to quickest: the nearest point, unless a road (or a lake in the way) makes one a bit
// further along quicker. By real routes for up to ROUTED units, by distance past that
const ROUTED=12;
// roughly how long the way there takes (km at open-country speed), straight or by road; worked out in full only if neither will do
async function quickH(u,to){
  for(const own of[u.side,undefined]){const r=await findRoute(u.pos,to,true,own,true,u.mtn).catch(()=>null);if(r)return r.cost/1500}
  return(await fastRoute(u.pos.slice(),to,u.side,u.mtn).catch(()=>null))?.h??Infinity;
}
async function bestSpots(us,R,gaps){
  const near=(s,w)=>{let b=null;for(const[x,y]of gaps){if(y-x<w*.999)continue;const c=Math.max(x+w/2,Math.min(y-w/2,s));if(!b||Math.abs(c-s)<Math.abs(b-s))b=c}return b};
  const out=[];
  for(const u of us){
    const w=wantM(u),W=toW(u.pos),s0=near(R.of(W),w)??R.of(W),km=s=>map.distance(u.pos,fromW(R.at(s)))/1000;let best={s:s0,h:km(s0)};
    if(us.length<=ROUTED&&best.h>3){
      best.h=Infinity;const C=[s0,...[-8,8,-20,20].map(d=>near(s0+d*1000,w))].filter((s,i,A)=>s!=null&&A.findIndex(x=>x!=null&&Math.abs(x-s)<1000)===i);
      for(const s of C){if(km(s)*.8>=best.h)continue; // (by road a march takes about .8 of the straight line at best: no point looking)
        const h=await quickH(u,fromW(R.at(s)));if(h<best.h*.97)best={s,h}}
      if(best.h===Infinity)best.h=km(s0)}
    out.push({u,w,...best})}
  return out;
}
let planning=0;
async function groupToFront(all,f0){
  const{ok:us,note}=ready(all),n=++planning,side=us[0]?.side;if(!us.length){flash('Those units are all falling back.');return}
  flash(`Finding the quickest way to ${frontName(f0)} for ${us.length} units\u2026`);
  const room=frontRoom(f0,us),R=room.R;let gaps=room.gaps;
  const L0=await bestSpots(us,R,gaps);if(n!==planning)return;
  const minW=Math.min(...L0.map(x=>x.w));let put=null;
  // place them, soonest there first; water or mountains on the front are found as they come up, closed off, and it starts over
  for(let tries=0;tries<30&&!put;tries++){
    let G=gaps.slice(),res=[],shut=null;
    for(const x of L0.slice().sort((a,b)=>a.h-b.h)){
      let b=null;for(const[p,q]of G){if(q-p<x.w*.999)continue;const c=Math.max(p+x.w/2,Math.min(q-x.w/2,x.s));if(!b||Math.abs(c-x.s)<Math.abs(b.c-x.s))b={c,p,q}}
      if(!b){res=null;break}
      let a=b.c-x.w/2,z=b.c+x.w/2;if(a-b.p<minW){a=b.p;z=a+x.w}else if(b.q-z<minW){z=b.q;a=z-x.w} // (no scraps too short for anyone)
      res.push({...x,a,z});G=carve(G,a,z)}
    if(!res){ // scattered like that they don't all fit: side by side then
      if(!packs(gaps,L0.map(x=>x.w))){flash(tooSmall(f0,{need:room.need,free:gaps.reduce((t,[a,b])=>t+b-a,0)/1000}));return}
      res=[];const T=gaps.map(([a,b])=>[a,b]);for(const x of L0.slice().sort((a,b)=>b.w-a.w||a.s-b.s)){const g=T.find(([a,b])=>b-a>=x.w*.999);res.push({...x,a:g[0],z:g[0]+x.w});g[0]+=x.w}}
    const S=res.map(r=>{const q=[];for(let m=r.a;m<r.z;m+=300)q.push(m);q.push(r.z);return q.map(m=>[m,fromW(R.at(m)),r.u])});
    await Promise.all(S.map(l=>ensureWaterLL(l.map(x=>x[1]),.02).catch(()=>{})));if(n!==planning)return;
    for(const l of S){const bad=l.filter(x=>shutLL(x[1],x[2]));if(bad.length){shut=true;for(const x of bad)gaps=carve(gaps,x[0]-250,x[0]+250)}}
    if(!shut)put=res}
  const f=feats.find(x=>x.id===f0.id);
  if(!put||!f||us.some(u=>byId(u.id)!==u)){flash('Could not put them on that front.');return}
  commit();
  for(const{u,a,z}of put){u.sector={front:f.id,a:fromW(R.at(a)),b:fromW(R.at(z))};delete u.pin;delete u.og;delete u.going}
  for(const{u}of put){const to=frontSpot(u)||fromW(R.at(R.of(toW(u.sector.a))));
    if(optJump){u.pos=to;u.order=null;u.exec=false}else toSector(u,u.pos,to)}
  renderAll();save();
  flash(`${put.length} units ${optJump?'now hold':'heading for'} ${frontName(f)}, ${dkm(put.reduce((t,x)=>t+x.w,0)/1000)} of it.${note}`+(optJump||running?'':' Start the clock to set them off.'));
}

/* ---------- one order for all of them ----------
   Each gets its own path: the drawn one, set off to where it starts from, easing over to its place at the end, where they
   line up side by side across the way they arrive, ROW to a row. They go in an order group of their own. */
const ROW=4,ROW_M=4000;
function groupPaths(us,lead,pts){
  const P=pts.map(ll).map(q=>toW([q.lat,q.lng]));P[0]=toW(lead.pos);
  const S=[0];for(let i=1;i<P.length;i++)S.push(S[i-1]+len(sub(P[i],P[i-1])));
  const tot=S[S.length-1]||1,E=P[P.length-1],k=kAt(E);let j=P.length-2;while(j>0&&tot-S[j]<Math.min(tot*.3,5000*k))j--;
  const v=unit(sub(E,P[Math.max(0,j)])),n=[-v[1],v[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
  const w=Math.max(...us.map(u=>combatKm(u)*1000+2*BOX_SIDE))*k,slot=new Map();
  const by=us.map(u=>({u,W:toW(u.pos)})).sort((a,b)=>dot(b.W,v)-dot(a.W,v)); // those furthest forward in the front row
  for(let r=0;r*ROW<by.length;r++){const row=by.slice(r*ROW,(r+1)*ROW).sort((a,b)=>dot(a.W,n)-dot(b.W,n));
    row.forEach((x,i)=>slot.set(x.u,add([n[0]*(i-(row.length-1)/2)*w,n[1]*(i-(row.length-1)/2)*w],v,-r*ROW_M*k)))}
  return us.map(u=>{const o=sub(toW(u.pos),P[0]),e=slot.get(u);
    return P.map((q,i)=>{const t=S[i]/tot;return[q[0]+o[0]*(1-t)+e[0]*t,q[1]+o[1]*(1-t)+e[1]*t]}).map(fromW)});
}
let gprev=null;
function groupPreview(pts){
  if(!orderGroup)return;if(!gprev)gprev=L.layerGroup().addTo(map);gprev.clearLayers();if(pts.length<2)return;
  groupPaths(orderGroup,orderUnit,L.LineUtil.simplify(pts,2)).forEach(P=>L.polyline(P,{color:COL[orderUnit.side],weight:2.5,opacity:.8,dashArray:'6 6',interactive:false}).addTo(gprev));
}
function endGroupPreview(){gprev?.remove();gprev=null}
async function groupOrder(all,lead,pts,go){
  const{ok:us,note}=ready(all),n=++planning;if(!us.length){flash('Those units are all falling back.');return}
  const raw=groupPaths(us,lead,pts),got=[];let stuck=0;flash(`Working out ${us.length} paths\u2026`);
  for(let i=0;i<us.length;i++){let P=raw[i];
    try{const r=await routeOrderOverWater(P,us[i]);if(r.bridges||r.round||r.stopped)P=r.pts}catch(e){}
    if(n!==planning)return;got.push(P)}
  const list=[];us.forEach((u,i)=>{if(byId(u.id)!==u)return;
    const Q=fromHere(L.LineUtil.simplify(got[i].map(lp),.8),lp(u.pos),false).map(toLL);Q[0]=u.pos.slice();
    if(Q.length<2||pathKm(Q)<.2)stuck++;else list.push([u,Q])});
  if(!list.length){flash('No way there for any of them.');return}
  commit();let g=activeOg&&ogroups.find(x=>x.id===activeOg);
  if(!g){let k=1;while(ogroups.some(x=>x.name==='Group '+k))k++;g={id:newId(),name:'Group '+k,auto:true};ogroups.push(g)} // (auto: goes once its orders are done)
  for(const[u,Q]of list){if(u.going){delete u.going;u.sector=null}u.order=Q;u.exec=false;delete u.pin;u.og=g.id}
  const say=`${list.length} orders in ${g.name}.${stuck?` ${stuck} can\u2019t get there.`:''}${note}`;
  if(go)execute(list.map(x=>x[0]),null,true);else{renderAll();save()}
  flash(say);
}

/* ---------- corps: only for organising, CORPS_MAX divisions at most ---------- */
const corpsDivs=c=>kids(c).filter(u=>u.size==='XX');
function joinCorps(us,c){
  commit();
  if(!c){
    const n={};for(const u of us)n[u.kind]=(n[u.kind]||0)+1;const kind=Object.keys(n).sort((a,b)=>n[b]-n[a])[0],sd=us[0].side;
    const num=units.filter(u=>u.side===sd&&u.kind===kind&&u.size==='XXX').reduce((m,u)=>Math.max(m,u.num),0)+1;
    const top=u=>{let p;while((p=byId(u.parent)))u=p;return u.grp},grp=us.every(u=>top(u)===top(us[0]))&&top(us[0]);
    c={id:newId(),side:sd,kind,size:'XXX',num,parent:null,...(grp?{grp}:{}),pos:corpsSpot(us),order:null,brigs:[]};units.push(c)}
  for(const u of us)u.parent=c.id;
  renderAll();save();flash(`${us.length} divisions are under the ${uName(c)}.`);
}
// its marker: amid them, on its side's ground, clear of other units, and rather behind them than in front
function corpsSpot(us){
  const M=us.map(u=>toW(u.pos)).reduce((s,q)=>add(s,q,1/us.length),[0,0]),k=kAt(M),foes=units.filter(u=>u.side!==us[0].side).map(u=>toW(u.pos));let best=null;
  const far=q=>foes.reduce((m,e)=>Math.min(m,len(sub(q,e))),1e6*k);
  for(const r of[0,5,9,14,20])for(let a=0;a<(r?16:1);a++){const q=add(M,[Math.cos(a/8*Math.PI),Math.sin(a/8*Math.PI)],r*1000*k);
    if(!holds(us[0].side,q)||shutLL(fromW(q))||units.some(u=>len(sub(toW(u.pos),q))<4000*k))continue;
    const s=far(q)/k-r*300;if(!best||s>best.s)best={s,q}}
  return fromW(best?best.q:M);
}

/* ---------- the bar at the bottom ---------- */
let barHtml='';
function multiBar(){
  const us=picked.size>1?pickedUnits().sort(uSort):[];let h='';
  if(us.length){
    h=`<div class="mcards">${us.slice(0,BAR_MAX).map(u=>`<div class="mcard" title="${esc(uName(u))}">${unitSVG(u.kind,u.size,u.side)}<span>${esc(uShort(u))}</span></div>`).join('')}${us.length>BAR_MAX?`<b class="mmore">+${us.length-BAR_MAX}…</b>`:''}</div>`;
    if(us.length<=CORPS_MAX){const ok=us.every(u=>u.size==='XX'),
        C=ok?units.filter(c=>c.size==='XXX'&&c.side===us[0].side&&corpsDivs(c).length&&us.some(u=>u.parent!==c.id)&&new Set([...corpsDivs(c),...us]).size<=CORPS_MAX).sort(uSort):[];
      h+=`<div class="macts"><button id="mCorps"${ok?'':' disabled'} title="${ok?'Put them under a new corps':'Only divisions go under a corps: a brigade is selected'}">New corps</button>`+
        (C.length?`<select id="mCorpsAdd" aria-label="Add to a corps"><option value="">Add to corps…</option>${C.map(c=>`<option value="${esc(c.id)}">${esc(uName(c))} (${corpsDivs(c).length} of ${CORPS_MAX})</option>`).join('')}</select>`:'')+'</div>'}
  }
  if(h===barHtml)return;barHtml=h;$('multi').innerHTML=h;$('multi').classList.toggle('show',!!h);
}
$('multi').addEventListener('click',e=>{if(e.target.id==='mCorps'){const us=pickedUnits();if(us.length>1&&us.length<=CORPS_MAX&&us.every(u=>u.size==='XX'))joinCorps(us)}});
$('multi').addEventListener('change',e=>{if(e.target.id==='mCorpsAdd'){const c=byId(e.target.value);if(c)joinCorps(pickedUnits(),c)}});

/* ---------- Esc: calls off whatever is being dragged ---------- */
let escHeld=false; // the button is still down after that: letting go isn't a click
el.addEventListener('pointerup',()=>{if(escHeld){escHeld=false;quietUntil=Date.now()+300}},true);
function escDrag(){
  let did=true;
  if(pbox)dropBox();
  else if(gdrag)dropGdrag();
  else if(stroke&&orderUnit){temp?.remove();pinMark?.remove();pinMark=null;stroke=null;orderUnit=orderGroup=null;orderGo=orderPin=false;endGroupPreview()}
  else if(udrag){const{u,moved,was}=udrag;udrag=null;secPreview.clearLayers();el.classList.remove('bending');if(moved){u.pos=was.pos;u.order=was.order;u.sector=was.sector;past.pop();renderAll()}}
  else if(oext){const b=oext;oext=null;delete b.u._oext;b.line?.remove();el.classList.remove('bending');if(b.moved){past.pop();renderAll()}}
  else if(dline){cancelDline();eatClickUntil=0}
  else if(etrace){cancelTrace();eatClickUntil=0}
  else did=false;
  if(did){escHeld=true;flash('Cancelled.')}
  return did;
}
