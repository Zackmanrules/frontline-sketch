/* ---------- rejoining a division: a detached brigade marches back and merges when it gets there ----------
   u.join={d,end,t,f}: the division's id, where the march ends, when it was planned, and the share of the
   open-country time it takes (roads are quicker). It only counts while the unit's order
   still ends there, so giving the unit any other order (or cancelling it) calls the rejoining off by itself. */
const JOIN_NEAR=3000; // metres: closer than this a brigade merges at once
/* the fastest way from A to B ([lat,lon]) at the speeds units really make: a road is worth taking where it is quick, open
   country (speed 1) where that is shorter, over dry, not too steep ground. It keeps to that side's own ground if it can.
   Returns {pts,h (km at open-country speed),own} or null. */
async function fastRoute(A,B,side,mtn){
  const m=(a,b)=>map.distance(a,b),direct=m(A,B);
  for(const own of[side,undefined]){
    const mine=own?heldTest(own):null,ownAt=q=>!mine||m(q,B)<1500||m(q,A)<300||mine(q[1],q[0]);
    const C=[],r=await findRoute(A,B,true,own,true,mtn).catch(()=>null);
    if(r&&r.road){const P=thinPath(r.path);if(P.length>1){P[0]=A.slice();P[P.length-1]=B.slice();C.push(P)}}
    // over land, by the same planner as water crossings; it can't beat a road route already as quick as the straight line
    if(!C.length||r.cost>direct*1.5){const l=await landPath(A,B,own,mtn).catch(()=>null);if(l)C.push(l.pts)}
    let best=null;
    for(const P of C){const q=await cutCorners(P,ownAt,mtn);if(!best||q.h<best.h)best=q}
    if(best)return{...best,own:!!own};
  }
  return null;
}
// leave the route across country wherever that is quicker and the way is clear
async function cutCorners(P,ownAt,mtn){
  // points along the route, evenly spread (300 at most), and the time to reach each by it
  const tot=pathKm(P)*1000,step=Math.max(150,tot/300),N=[P[0]],T=[0];let t=0;
  for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],d=map.distance(a,b),n=Math.max(1,Math.ceil(d/step));
    for(let k=1;k<=n;k++){const at=f=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f],mid=at((k-.5)/n);
      let f=1;for(const r of nearRoads(mid[1],mid[0],40))f=Math.max(f,ROAD_F[RG.E[r.e].c]);
      t+=d/n/f;N.push(at(k/n));T.push(t)}}
  await Promise.all([ensureWaterLL(N),ensureSlopePts(N).catch(()=>{})]);
  let checks=4000;
  const clear=(a,b,d)=>{if(checks--<0||wetLine(a,b,0,0,false,mtn))return false;
    const n=Math.ceil(d/80);let s=0;for(let i=1;i<n;i++){const q=[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n];s=!mtn&&steepLL(q)?s+1:0;if(s>1||(i%3===0&&!ownAt(q)))return false}return true};
  const G=T.slice(),from=N.map((_,i)=>i-1);
  for(let j=2;j<N.length;j++){G[j]=G[j-1]+T[j]-T[j-1];from[j]=j-1;
    for(let i=0;i<j-1;i++){if(G[i]+(T[j]-T[i])*.6>G[j]&&G[i]>=G[j])continue;const d=map.distance(N[i],N[j]);
      if(G[i]+d<G[j]-30&&d<(T[j]-T[i])*.97&&clear(N[i],N[j],d)){G[j]=G[i]+d;from[j]=i}}}
  const K=[];for(let i=N.length-1;i>=0;i=from[i])K.push(i);K.reverse();
  // straight again between the kept points (what was one stretch of road stays within 15 m of it)
  const kx=MLAT*Math.cos(P[0][0]*D2M),pts=L.LineUtil.simplify(K.map(i=>L.point(N[i][1]*kx,N[i][0]*MLAT)),15).map(p=>[+(p.y/MLAT).toFixed(5),+(p.x/kx).toFixed(5)]);
  pts[0]=P[0];pts[pts.length-1]=P[P.length-1];
  return{pts,h:G[G.length-1]/1000};
}
const lastPt=u=>u.order&&u.order[u.order.length-1];
// the division a brigade is on its way back to, if it still is
function joinOf(u){const e=u.join&&lastPt(u);return e&&map.distance(e,u.join.end)<50?byId(u.join.d)||null:null}
const divFull=D=>(D.brigs||[]).length>=MAX_BRIGS;
const joining=new Set(); // units whose route is being worked out
// send brigade u back to division D (its game state was already kept for Undo if `kept`)
function rejoin(u,D,kept){
  if(divFull(D)){flash(`${uName(D)} already has ${MAX_BRIGS} brigades.`);return}
  if(!kept)commit();
  if(map.distance(u.pos,D.pos)<JOIN_NEAR){mergeInto(u,D);renderAll();save();return}
  u.sector=null;u.exec=false;for(const k of['going','pin','pen','penAt','broke','cutAt','refuel'])delete u[k];
  u.join={d:D.id,end:D.pos.slice(),t:clockH};u.order=[u.pos.slice(),D.pos.slice()];selId=u.id;renderAll();
  flash(`Finding the fastest way back to ${uName(D)}\u2026`);planJoin(u,D,true);
}
async function planJoin(u,D,first){
  const j=u.join,end=D.pos.slice();joining.add(u.id);
  let r=null;try{r=await fastRoute(u.pos.slice(),end,u.side,u.mtn)}catch(e){}
  joining.delete(u.id);
  if(byId(u.id)!==u||u.join!==j||(u.order&&!joinOf(u)))return; // undone, or told to do something else meanwhile
  if(!r){j.t=clockH;if(!u.exec){delete u.join;u.order=null;renderAll();save();flash(`No way over land back to ${uName(D)}.`)}return}
  // it may have moved on while this was worked out: pick the route up at the point nearest to it
  let k=0,bd=Infinity;r.pts.forEach((q,i)=>{const d=map.distance(q,u.pos);if(d<bd&&i<r.pts.length-1){bd=d;k=i}});
  u.join={d:D.id,end,t:clockH,f:+(r.h/Math.max(.1,pathKm(r.pts))).toFixed(3)};u.order=[u.pos.slice(),...r.pts.slice(k+1)];if(first||!u.order.length||j.arrived)u.exec=true;
  renderAll();save();
  if(first)flash(`${uName(u)} is marching back to ${uName(D)}: ${dkm(pathKm(u.order))}, about ${eta(u).replace(' to go','')}.`+(r.own?'':' There is no way on your own ground, so it crosses enemy or no-man\u2019s land.')+(running?'':' Start the clock to set it off.'));
}
// after each slice of game time: merge those that got there, follow divisions that moved. Returns the ids it dealt with.
function joinTick(){
  const J=units.filter(u=>u.join);if(!J.length)return new Set();
  const busy=inBattle(),out=new Set();let ch=false;const stop=(u,why)=>{delete u.join;u.order=null;u.exec=false;ch=true;out.add(u.id);flash(why)};
  for(const u of J){
    const j=u.join,D=byId(j.d),there=!u.order&&map.distance(u.pos,j.end)<50;
    if(!there&&!(u.order&&map.distance(lastPt(u),j.end)<50)){delete u.join;continue}
    if(there)out.add(u.id);
    if(joining.has(u.id)||busy.has(u.id)||!there&&!u.exec)continue;
    if(!D||D.side!==u.side){stop(u,`${uName(u)} has no division to rejoin any more.`);continue}
    if(divFull(D)){stop(u,`${uName(u)} can\u2019t rejoin: ${uName(D)} already has ${MAX_BRIGS} brigades.`);continue}
    const d=map.distance(u.pos,D.pos);
    if(d<(there?JOIN_NEAR:300)){const s=selId;mergeInto(u,D);selId=s===u.id?D.id:s;out.add(u.id);ch=true}
    else if(there||map.distance(D.pos,j.end)>1000&&clockH-j.t>.25){j.arrived=there;planJoin(u,D)} // it has moved: follow it
  }
  if(ch){renderAll();save()}
  return out;
}
$('unitPanel').addEventListener('click',e=>{const b=e.target.closest('[data-rejoin]');if(!b)return;const u=getSel(),D=u&&byId(u.parent);if(D)rejoin(u,D)});
