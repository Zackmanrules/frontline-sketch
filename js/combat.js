/* ---------- contact boxes ----------
   Every unit with brigades has a box. A unit in the open stands on a line its combat frontage wide (1 km a brigade),
   across the way it faces; a unit holding a sector stands along its sector. The box runs 1 mi forward and back of
   that line and 0.5 mi past each end. When two enemy boxes first touch, any of the two that was moving stops and the
   contact is logged. A mover whose box reaches the line of an enemy holding a sector attacks it instead (a battle). */
const BOX_FWD=1609.34,BOX_SIDE=804.67;
const combatKm=u=>(u.brigs||[]).reduce((t,b)=>t+(BRIG[b.kind]?.cw||1),0);
// the way a unit faces (radians, mercator): set while it moves; a unit that never moved faces the nearest enemy
function faceOf(u){
  if(typeof u.face==='number')return u.face;
  const P=toW(u.pos);let best=null;
  for(const e of units)if(e.side!==u.side&&(e.brigs||[]).length){const Q=toW(e.pos),d=(Q[0]-P[0])**2+(Q[1]-P[1])**2;if(d&&(!best||d<best.d))best={d,Q}}
  return u.face=best?Math.atan2(best.Q[1]-P[1],best.Q[0]-P[0]):Math.PI/2;
}
const secCache=new Map();
function sectorW(u,f){
  const key=[f.id,u.sector.a,u.sector.b,f.pts.length,f.pts[0],f.pts[f.pts.length-1]].join('|'),c=secCache.get(u.id);
  if(c&&c.key===key)return c.pts;
  const P=f.pts.map(lp),arc=arcs(P),[a,b]=secArcs(u,P,arc);
  let pts=subPath(P,arc,a,b).map(p=>{const q=ll(p);return toW([q.lat,q.lng])});
  pts=L.LineUtil.simplify(pts.map(p=>L.point(p[0],p[1])),150*kAt(pts[0])).map(p=>[p.x,p.y]).filter((p,i,A)=>!i||Math.hypot(p[0]-A[i-1][0],p[1]-A[i-1][1])>1);
  secCache.set(u.id,{key,pts});return pts;
}
// the box as convex quads (one per stretch of its line, for the touch test) and one outline ring (to draw), mercator metres
// how much further forward the box reaches: 10% with a recon battalion anywhere in the unit
const boxFwd=u=>1+(u.brigs||[]).reduce((m,b)=>b.bn?Math.max(m,bT(b).box):m,0);
function boxOf(u){
  if(!(u.brigs||[]).length||!u.pos)return null;
  const P=toW(u.pos),k=kAt(P),bk=BOX_FWD*k,fw=bk*boxFwd(u),sd=BOX_SIDE*k;
  const f=u.sector&&!u.going&&feats.find(x=>x.id===u.sector.front);
  let line=f?sectorW(u,f):null,open=false;
  if(!line||line.length<2||Math.hypot(line[0][0]-line[line.length-1][0],line[0][1]-line[line.length-1][1])<300*k){
    const a=faceOf(u),r=[Math.sin(a),-Math.cos(a)],h=combatKm(u)*500*k;line=[[P[0]-r[0]*h,P[1]-r[1]*h],[P[0]+r[0]*h,P[1]+r[1]*h]];open=true}
  const T=[],N=[];
  for(let i=1;i<line.length;i++){const d=[line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]],l=Math.hypot(d[0],d[1])||1,t=[d[0]/l,d[1]/l];T.push(t);N.push([-t[1],t[0]])}
  // facing: in the open, the way it faces; on a sector, across the front toward the enemy's ground
  const i=Math.floor(T.length/2),c=open?P:T.length%2?[(line[i][0]+line[i+1][0])/2,(line[i][1]+line[i+1][1])/2]:line[i];
  let fd=open?[Math.cos(faceOf(u)),Math.sin(faceOf(u))]:N[Math.min(i,N.length-1)];
  if(!open&&(f.type==='dfront'||f.type==='efront'))fd=f.flip?fd:[-fd[0],-fd[1]]; // a defensive line faces the way it was set
  else if(!open&&TH){const o=other(u.side),at=sg=>[c[0]+fd[0]*sg*3000*k,c[1]+fd[1]*sg*3000*k];
    if(!holds(o,at(1))&&(holds(o,at(-1))||holds(u.side,at(1))))fd=[-fd[0],-fd[1]]}
  // how far it reaches on the left (along the normals) and right of its line: forward by fw, back by bk
  const nm=N[Math.min(i,N.length-1)],lf=nm[0]*fd[0]+nm[1]*fd[1]>0,fl=lf?fw:bk,fr=lf?bk:fw;
  const q=[],bb=[Infinity,Infinity,-Infinity,-Infinity];
  for(let i=0;i<T.length;i++){const p=line[i],e=line[i+1],t=T[i],n=N[i],a=[p[0]-t[0]*sd,p[1]-t[1]*sd],b=[e[0]+t[0]*sd,e[1]+t[1]*sd];
    const Q=[[a[0]+n[0]*fl,a[1]+n[1]*fl],[b[0]+n[0]*fl,b[1]+n[1]*fl],[b[0]-n[0]*fr,b[1]-n[1]*fr],[a[0]-n[0]*fr,a[1]-n[1]*fr]];q.push(Q);
    for(const v of Q){if(v[0]<bb[0])bb[0]=v[0];if(v[1]<bb[1])bb[1]=v[1];if(v[0]>bb[2])bb[2]=v[0];if(v[1]>bb[3])bb[3]=v[1]}}
  // outline: the line offset both ways (mitred at bends), ends pushed out by the side buffer
  const off=s=>line.map((p,i)=>{const n1=N[Math.max(0,i-1)],n2=N[Math.min(N.length-1,i)];let m=[n1[0]+n2[0],n1[1]+n2[1]];const l=Math.hypot(m[0],m[1])||1;m=[m[0]/l,m[1]/l];
    const sc=(s>0?fl:fr)/Math.max(.5,m[0]*n1[0]+m[1]*n1[1]),x=i===0?-sd:i===line.length-1?sd:0,t=i===0?T[0]:T[T.length-1];
    return[p[0]+m[0]*sc*s+(x?t[0]*x:0),p[1]+m[1]*sc*s+(x?t[1]*x:0)]});
  // the facing mark: a small arrowhead on the middle of the forward edge, pointing out
  const m=[c[0]+fd[0]*fw,c[1]+fd[1]*fw],rt=[fd[1],-fd[0]],aw=350*k,al=550*k;
  const mark=[[m[0]+fd[0]*al,m[1]+fd[1]*al],[m[0]+rt[0]*aw,m[1]+rt[1]*aw],[m[0]-rt[0]*aw,m[1]-rt[1]*aw]];
  return{q,bb,line,fw,ring:[...off(1),...off(-1).reverse()],face:Math.atan2(fd[1],fd[0]),mark};
}
function quadHit(A,B){
  for(const Q of[A,B])for(let i=0;i<4;i++){const p=Q[i],r=Q[(i+1)%4],ax=[p[1]-r[1],r[0]-p[0]];
    let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;
    for(const v of A){const d=v[0]*ax[0]+v[1]*ax[1];if(d<a0)a0=d;if(d>a1)a1=d}
    for(const v of B){const d=v[0]*ax[0]+v[1]*ax[1];if(d<b0)b0=d;if(d>b1)b1=d}
    if(a1<b0||b1<a0)return false}
  return true;
}
const boxesTouch=(a,b)=>!(a.bb[2]<b.bb[0]||b.bb[2]<a.bb[0]||a.bb[3]<b.bb[1]||b.bb[3]<a.bb[1])&&a.q.some(x=>b.q.some(y=>quadHit(x,y)));
// how far a point (mercator) is outside a box: 0 inside
function boxDist(P,b){let best=Infinity;
  for(const Q of b.q){let inside=true,d=Infinity;
    for(let i=0;i<4;i++){const a=Q[i],c=Q[(i+1)%4],ex=c[0]-a[0],ey=c[1]-a[1],l2=ex*ex+ey*ey||1,t=Math.max(0,Math.min(1,((P[0]-a[0])*ex+(P[1]-a[1])*ey)/l2));
      d=Math.min(d,Math.hypot(P[0]-a[0]-ex*t,P[1]-a[1]-ey*t));if(ex*(P[1]-a[1])-ey*(P[0]-a[0])<0)inside=false}
    if(inside)return 0;best=Math.min(best,d)}
  return best}
// how close a point is to an enemy: inside its box, the distance to the line the unit stands on; outside, more than that
function nearness(P,b){const out=boxDist(P,b);if(out>0)return b.fw+out;let d=Infinity;
  for(let i=1;i<b.line.length;i++){const a=b.line[i-1],c=b.line[i],ex=c[0]-a[0],ey=c[1]-a[1],l2=ex*ex+ey*ey||1,t=Math.max(0,Math.min(1,((P[0]-a[0])*ex+(P[1]-a[1])*ey)/l2));
    d=Math.min(d,Math.hypot(P[0]-a[0]-ex*t,P[1]-a[1]-ey*t))}
  return Math.min(d,b.fw)}
// find touching enemy boxes; a pair that just touched stops its movers and goes in the log, and so does a mover that
// closes in on an enemy it already touches (it may start out touching one, from a front facing the enemy's). Moving away
// is fine. `movers`: [{u,prev}] from this step. Returns true if anything changed.
function checkContacts(movers=[]){
  boxNow=new Map();for(const u of units){const b=boxOf(u);if(b)boxNow.set(u.id,b)}
  const now=new Set(),fresh=[];
  const reds=[];for(const B of units){const b=B.side==='red'&&boxNow.get(B.id);if(b)reds.push([B,b])}
  for(const A of units){const a=A.side==='blue'&&boxNow.get(A.id);if(!a)continue;
    for(const[B,b]of reds){if(!boxesTouch(a,b))continue;
      const key=A.id+'|'+B.id;now.add(key);if(!touching.has(key))fresh.push([A,B])}}
  const ended=[...touching].some(k=>!now.has(k)),was=touching;touching=now;
  // a moving unit touching an enemy that holds a sector carries on until its box reaches that unit's line, then attacks it
  // (no stop: it moves on if it wins)
  const busy=inBattle(),attacking=new Set();let started=0;
  for(const k of now){const[ai,bi]=k.split('|'),A=units.find(u=>u.id===ai),B=units.find(u=>u.id===bi);
    for(const[M,E]of[[A,B],[B,A]]){if(!M||!E||!M.exec||M.retreat||busy.has(M.id)||E.retreat||!onSector(E))continue;
      attacking.add(k); // moving on toward that line: no stop
      if(boxOnLine(boxNow.get(M.id),E)){startBattle(M,E);busy.add(M.id);busy.add(E.id);started++}break}}
  for(let i=fresh.length-1;i>=0;i--)if(attacking.has(fresh[i][0].id+'|'+fresh[i][1].id))fresh.splice(i,1);
  const prevOf=new Map(movers.map(m=>[m.u.id,m.prev])),closing=[];
  for(const k of now){if(!was.has(k)||attacking.has(k))continue;const[ai,bi]=k.split('|'),A=units.find(u=>u.id===ai),B=units.find(u=>u.id===bi);
    for(const[M,E]of[[A,B],[B,A]]){if(!M||!E||!M.exec||!prevOf.has(M.id)||beaten(M,E))continue;const eb=boxNow.get(E.id);
      if(nearness(toW(M.pos),eb)<nearness(toW(prevOf.get(M.id)),eb)-kAt(toW(M.pos))){closing.push([A,B,M]);break}}}
  for(const[A,B,M]of closing)if(M.exec&&!busy.has(M.id))fresh.push([A,B]);
  // a retreating unit isn't stopped by contact, and doesn't stop whoever follows it
  for(let i=fresh.length-1;i>=0;i--)if(fresh[i][0].retreat||fresh[i][1].retreat)fresh.splice(i,1);
  // a mover meeting an enemy in the open attacks it (the one closing in, if both move); the attacker's order stands, to
  // go on with if it wins. An enemy already attacking someone else isn't taken on: that's just a contact.
  const closeBy=(M,E)=>{const eb=boxNow.get(E.id),pv=prevOf.get(M.id);return pv&&eb?nearness(toW(pv),eb)-nearness(toW(M.pos),eb):0};
  for(let i=fresh.length-1;i>=0;i--){const[A,B]=fresh[i];
    const st=[A,B].filter(u=>u.exec&&!busy.has(u.id)&&(u.brigs||[]).length).sort((x,y)=>closeBy(y,x===A?B:A)-closeBy(x,x===A?B:A)),M=st[0];if(!M)continue;
    const E=M===A?B:A;if(!(E.brigs||[]).length||(busy.has(E.id)&&!activeB().some(b=>b.def===E.id)))continue;
    startBattle(M,E);busy.add(M.id);busy.add(E.id);started++;fresh.splice(i,1);
    const P=toW(A.pos),Q=toW(B.pos);contacts.push({id:newId(),t:clockH,a:A.id,b:B.id,names:{[A.id]:uName(A),[B.id]:uName(B)},at:fromW([(P[0]+Q[0])/2,(P[1]+Q[1])/2]),stopped:[],battle:true})}
  for(const[A,B]of fresh){const st=[A,B].filter(u=>u.exec&&!busy.has(u.id));for(const u of st)u.exec=false;
    const P=toW(A.pos),Q=toW(B.pos);
    contacts.push({id:newId(),t:clockH,a:A.id,b:B.id,names:{[A.id]:uName(A),[B.id]:uName(B)},at:fromW([(P[0]+Q[0])/2,(P[1]+Q[1])/2]),stopped:st.map(u=>u.id)})}
  if(contacts.length>300)contacts=contacts.slice(-300);
  if(fresh.length){const[A,B]=fresh[fresh.length-1];renderAll();battlesUi();save();
    flash(`Contact: ${uName(A)} and ${uName(B)}.`+(fresh.length>1?` ${fresh.length} new contacts in the log.`:''))}
  else if(ended)drawBoxes();
  if(started&&!fresh.length){renderAll();battlesUi();save()}
  return fresh.length>0||ended||started>0;
}
const onSector=u=>!!(u.sector&&!u.going&&feats.find(x=>x.id===u.sector.front));
// does box b reach the line of the sector unit D holds (mercator)?
function boxOnLine(b,D){
  const f=feats.find(x=>x.id===D.sector.front),L=f&&sectorW(D,f);if(!b||!L||L.length<2)return false;
  for(let i=1;i<L.length;i++){const p=L[i-1],q=L[i];
    if(Math.max(p[0],q[0])<b.bb[0]||Math.min(p[0],q[0])>b.bb[2]||Math.max(p[1],q[1])<b.bb[1]||Math.min(p[1],q[1])>b.bb[3])continue;
    if(b.q.some(Q=>quadHit(Q,[p,q,q,p])))return true}
  return false}
// draw the boxes: every unit's with the testing option on, else the selected unit's. `only`: just restyle/move these.
function drawBoxes(only){
  const want=new Set(units.filter(u=>(optBoxes||u.id===selId)&&(u.brigs||[]).length).map(u=>u.id));
  for(const[id,p]of boxShown)if(!want.has(id)){p.remove();p._mk.remove();boxShown.delete(id)}
  const hot=new Set([...touching].flatMap(k=>k.split('|')));
  for(const u of units){if(!want.has(u.id)||(only&&!only.has(u.id)&&boxShown.has(u.id)))continue;
    const b=only?boxNow.get(u.id)||boxOf(u):boxOf(u);if(!b)continue;
    const H=hot.has(u.id),st={color:COL[u.side],weight:H?2.5:1.2,opacity:H?1:.75,dashArray:H?null:'5 5',fillColor:COL[u.side],fillOpacity:u.id===selId?.14:.05},ring=b.ring.map(fromW);
    const mk=b.mark.map(fromW),ms={stroke:false,fillColor:COL[u.side],fillOpacity:H?1:.85};
    let p=boxShown.get(u.id);if(p){p.setLatLngs(ring);p.setStyle(st);p._mk.setLatLngs(mk);p._mk.setStyle(ms)}
    else{p=L.polygon(ring,{renderer:boxRenderer,pane:'boxes',interactive:false,...st}).addTo(boxLayer);p._mk=L.polygon(mk,{renderer:boxRenderer,pane:'boxes',interactive:false,...ms}).addTo(boxLayer);boxShown.set(u.id,p)}}
}
/* ---------- combat: engagements, resolved every hour of game time ----------
   A moving unit whose contact box reaches the line of an enemy unit holding a sector attacks it (see checkContacts);
   a mover touching a unit in the open attacks it there (no front bonus); a beaten attacker stays, stepping back just clear. Units in a battle don't move. Each update:
   odds = attack power / defense power × √(engaged manpower ratio); losses and organisation drain scale with
   odds^1.5 (defender) and odds^-1.5 (attacker), times a roll between 0.5 and 1.5; armour takes half losses.
   A defender whose engaged organisation falls to BAL.breakOrg retreats 10 km; an attacker that low stops. */
let battles=[],nextCombatH=null,rng=20240724,battleSel=null;
const rand=()=>{rng=(rng+0x6D2B79F5)|0;let t=Math.imul(rng^(rng>>>15),1|rng);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};
const roll=()=>+(.5+(rand()+rand())/2).toFixed(3); // 0.5 to 1.5, mostly near 1
const activeB=()=>battles.filter(b=>!b.done);
const RETREAT_KM=10;
// a unit's line, as [a,b] in mercator metres: its sector, or its front width across the way to `from`
function lineOf(d,from){
  const f=d.sector&&!d.going&&feats.find(x=>x.id===d.sector.front);
  if(f)return{a:toW(d.sector.a),b:toW(d.sector.b),f};
  const W=toW(d.pos),v=unit(sub(toW(from),W)),n=[-v[1],v[0]],h=frontageKm(d)*500*kAt(W);
  return{a:add(W,n,-h),b:add(W,n,h),f:null};
}
// where attacker A meets D's line: distance, position along it and the stretch its attack covers (metres)
function contact(A,D){
  const ln=lineOf(D,A.pos),P=toW(A.pos),k=kAt(P),ab=sub(ln.b,ln.a),L2=ab[0]*ab[0]+ab[1]*ab[1]||1;
  const t=Math.max(0,Math.min(1,((P[0]-ln.a[0])*ab[0]+(P[1]-ln.a[1])*ab[1])/L2)),c=add(ln.a,ab,t);
  const dist=len(sub(P,c))/k,lineLen=Math.sqrt(L2)/k,s=t*lineLen,half=attackKm(A)*500;
  return{dist,lineLen,lo:Math.max(0,s-half),hi:Math.min(lineLen,s+half),front:ln.f,at:fromW(c)};
}
function inBattle(){const s=new Set();for(const b of activeB()){s.add(b.def);for(const x of b.att)s.add(x)}return s}
function startBattle(A,D,pin){
  const c=contact(A,D);let b=activeB().find(x=>x.def===D.id);
  if(!b){b={id:newId(),def:D.id,att:[],side:A.side,start:clockH,at:c.at,front:c.front?.id||null,log:[],done:null,names:{}};battles.push(b)}
  if(!b.att.includes(A.id))b.att.push(A.id);b.names[A.id]=uName(A);b.names[D.id]=uName(D);
  unitH(A);unitH(D); // (loads their heights)
  // how much of its brigades an attacker starts with, %: all of them straight off its own front against a unit on a front
  (b.st=b.st||{})[A.id]=pin||(A.fr&&onSector(D))?100:BAL.engAtk0;
  if(!pin&&A.fr&&onSector(D))(b.home=b.home||{})[A.id]=A.fr;else if(b.home)delete b.home[A.id]; // where it goes back to if it loses
  delete A.fr;
  if(pin)(b.pins=b.pins||[]).push(A.id);
  flash(pin?`Holding attack: ${uName(A)} pins ${uName(D)}.`:`Battle: ${uName(A)} attacks ${uName(D)}.`);
}
/* ---------- holding attacks (Order tool, Shift-drag) ----------
   A unit on a front attacks an enemy sector facing it from where it stands, to pin the unit there: nobody moves, whoever
   wins. The order keeps its arrow (u.pin = the target's id) but is never walked. Both sides fight at BAL.hold % of the
   usual losses, drain and supply use, down to BAL.holdOrg, so it lasts. If someone else assaults the same unit it's an
   ordinary battle, which the holding attackers support with that share of their men. */
const PIN_KM=15,PIN_AIM_KM=6; // how far apart the two lines may be; how near a sector an order may end to mean it
const isPin=u=>!!(u&&u.pin&&u.order);
const holdOnly=b=>!!b.pins?.length&&b.att.every(id=>b.pins.includes(id));
const pinText=u=>{const D=byId(u.pin);return`${u.exec?'pinning':'to pin'} ${D?uShort(D):'a unit gone'} (holding attack)`};
const secLine=u=>sectorW(u,feats.find(x=>x.id===u.sector.front));
const canPin=D=>!!D&&!D.retreat&&(D.brigs||[]).length>0&&onSector(D);
// why unit u can't pin D from where it stands, or null if it can
function pinWhy(u,D){
  if(!onSector(u)||!(u.brigs||[]).length)return'A holding attack needs a unit that holds a stretch of front.';
  if(!canPin(D))return`${D?uName(D):'The target'} holds no front there any more.`;
  const a=secLine(u),b=secLine(D),k=kAt(a[0]);let d=Infinity;
  for(const p of a)d=Math.min(d,projW(b,p).d);for(const p of b)d=Math.min(d,projW(a,p).d);
  return d/k>PIN_KM*1000?`${uName(D)} is too far off: a holding attack reaches ${dkm(PIN_KM,0)} from the unit\u2019s front.`:null;
}
// the enemy sector an order points at: the first its path crosses, else the one nearest its end
function pinTarget(u,path){
  const P=path.map(toW),E=P[P.length-1];let hit=null,near=null;
  const X=(a,b,c,d)=>{const r=sub(b,a),s=sub(d,c),z=r[0]*s[1]-r[1]*s[0];if(!z)return null;const q=sub(c,a),t=(q[0]*s[1]-q[1]*s[0])/z,v=(q[0]*r[1]-q[1]*r[0])/z;return t>=0&&t<=1&&v>=0&&v<=1?t:null};
  for(const D of units){if(D.side===u.side||!canPin(D))continue;const S=secLine(D);if(S.length<2)continue;
    for(let i=1;i<P.length;i++)for(let j=1;j<S.length;j++){const t=X(P[i-1],P[i],S[j-1],S[j]);if(t!=null&&(!hit||i+t<hit.at))hit={D,at:i+t}}
    const d=projW(S,E).d/kAt(E);if(d<=PIN_AIM_KM*1000&&(!near||d<near.d))near={D,d}}
  return(hit||near||{}).D||null;
}
// give u a holding attack along `path`; says why and returns false if it can't be
function aimPin(u,path,also){
  const D=pinTarget(u,path),why=!onSector(u)?pinWhy(u,D):!D?'No enemy unit holds the front there: point the holding attack at a sector.':pinWhy(u,D);
  if(why){flash(why);return false}
  commit();u.order=path;u.pin=D.id;u.exec=false;also?.();selId=u.id;renderAll();save();
  flash(`${uName(u)}: holding attack on ${uName(D)}. It stays on its front; Execute orders starts it.`);return true;
}
// while the order is drawn: light up the sector it points at
function showPinTarget(u,path){
  pinMark?.remove();pinMark=null;if(!onSector(u))return;
  const D=pinTarget(u,path),why=D&&pinWhy(u,D);
  if(D&&!why)pinMark=L.polyline(secLine(D).map(fromW),{color:'#ffd84a',weight:7,interactive:false}).addTo(map);
  $('hint').textContent=why||(D?`Holding attack on ${uName(D)}: let go to give the order.`:'Holding attack: point it at a sector an enemy unit holds.');
}
// executed holding attacks open their battle at once, from where the unit stands
function startPins(){
  for(const u of units){if(!u.pin||!u.order||!u.exec||activeB().some(b=>b.def===u.pin&&b.pins?.includes(u.id)))continue;
    const D=byId(u.pin),why=pinWhy(u,D);
    if(why){dropPin(u);flash('Holding attack called off. '+why);renderAll()}else{startBattle(u,D,true);battlesUi()}}
}
function dropPin(u){delete u.pin;u.order=null;u.exec=false}
// a unit that left its front, or got another order, is no longer pinning anyone
function cleanPins(){
  for(const u of units)if(u.pin){if(!u.order)dropPin(u);else if(!onSector(u))dropPin(u)}
  let ch=false;
  for(const b of activeB()){if(!b.pins?.length)continue;
    const out=b.pins.filter(id=>{const u=byId(id);return!(isPin(u)&&u.exec&&u.pin===b.def)});if(!out.length)continue;ch=true;
    if(out.length===b.att.length)b.done={t:clockH,result:'The holding attack was called off.'};
    else{b.att=b.att.filter(id=>!out.includes(id));b.pins=b.pins.filter(id=>!out.includes(id))}}
  if(ch)battlesUi();
}
function detectContacts(){
  const busy=inBattle();
  for(const A of units){
    if(!A.exec||A.retreat||busy.has(A.id)||!(A.brigs||[]).length)continue;
    let best=null;
    for(const D of units){if(D.side===A.side||D.retreat||!(D.brigs||[]).length)continue;
      const c=contact(A,D);if(c.dist<=BAL.contact*1000&&(!best||c.dist<best.c.dist))best={D,c}}
    if(!best)continue;
    const D=best.D;let b=activeB().find(x=>x.def===D.id);
    if(!b){b={id:newId(),def:D.id,att:[],side:A.side,start:clockH,at:best.c.at,front:best.c.front?.id||null,log:[],done:null,names:{}};battles.push(b)}
    b.att.push(A.id);b.names[A.id]=uName(A);b.names[D.id]=uName(D);busy.add(A.id);busy.add(D.id);
    flash(`Battle: ${uName(A)} attacks ${uName(D)}.`);
  }
}
const engOrg=(rows)=>{let w=0,o=0;for(const[br,f]of rows)if(f>0){w+=f;o+=br.org*f}return w?o/w:100};
function resolve(b){
  const D=byId(b.def),As=b.att.map(byId).filter(A=>A&&!A.retreat),pins=new Set(b.pins||[]);
  const C=D?As.map(A=>({A,c:contact(A,D)})).filter(x=>pins.has(x.A.id)?!pinWhy(x.A,D):onSector(D)?boxOnLine(boxOf(x.A),D):(()=>{const a=boxOf(x.A),d=boxOf(D);return!!(a&&d&&boxesTouch(a,d))})()):[];
  if(!D||!C.length){b.done={t:clockH,result:!D?'The defender is gone.':holdOnly(b)?(canPin(D)?'The two lines no longer face each other.':`${uName(D)} left its line.`):'The attackers moved off.'};return}
  b.att=C.map(x=>x.A.id);
  const hold=holdOnly(b),share=BAL.hold/100,I=hold?share:1,brk0=hold?BAL.holdOrg:BAL.breakOrg; // only holding attacks: a slow fight
  const dA=agg(D),sf=D.sector&&!D.going&&feats.find(x=>x.id===D.sector.front),onFront=!!sf;
  const held=sf?sectorKm(D,sf):0,over=sf&&held>dA.w*1.03?dA.w/held:1; // a sector longer than its front width thins the defense
  // a unit on a front fights with all its brigades. In the open they stand side by side across the attack: each starts as
  // far engaged as the attack covers its stretch, and joins by BAL.engDef % an hour
  const lineLen=C[0].c.lineLen,ivs=C.map(x=>[x.c.lo,x.c.hi]).sort((p,q)=>p[0]-q[0]),U=[];
  for(const iv of ivs){const l=U[U.length-1];if(l&&iv[0]<=l[1])l[1]=Math.max(l[1],iv[1]);else U.push(iv.slice())}
  const dRows=D.brigs.map((br,k,arr)=>{const s0=k*lineLen/arr.length,s1=(k+1)*lineLen/arr.length;let cov=0;for(const[a,z]of U)cov+=Math.max(0,Math.min(z,s1)-Math.max(a,s0));return[br,hold||onFront?1:Math.min(1,cov/((s1-s0)||1)+b.log.length*BAL.engDef/100)]}); // a holding attack is made, and met, along the whole line
  const defMP=dRows.reduce((t,[br,f])=>t+br.mp*f,0)||1;
  const aRows=[];let atkMP=0,atkPW=0,lowMP=0;
  const atkParts=C.map(({A})=>{const a=agg(A),pin=pins.has(A.id),st=b.st?.[A.id]??BAL.engAtk0,f=hold||pin?1:Math.min(1,st/100),brk=onFront&&!pin?a.brk:0,up=higher(A,D),p=(a.atk*a.gA+brk*a.gB)*a.str,mp=a.mp*f*(pin&&!hold?share:1);
    (b.st=b.st||{})[A.id]=Math.min(100,st+BAL.engAtk); // more of it joins each hour
    atkMP+=mp;atkPW+=p*mp;if(!up)lowMP+=mp;const ex=groundUse(A,'Use');for(const br of A.brigs)aRows.push([br,f,pin,ex]);
    return{u:A.id,atk:Math.round(a.atk),brk:Math.round(brk),str:+a.str.toFixed(2),...(a.gA!==1||a.gB!==1?{ga:+a.gA.toFixed(3),gb:+a.gB.toFixed(3)}:{}),...(groundOf(A).length?{on:groundOf(A).join()}:{}),...(up?{up:Math.round(unitH(A)-unitH(D))}:{}),power:+p.toFixed(1),eng:+f.toFixed(2),mp:Math.round(mp)}});
  const low=atkMP?lowMP/atkMP:1,gD=groundF(D,'Def',low),defP=dA.def*dA.str*(onFront?1+BAL.frontDef/100:1)*over*gD; // hills don't help against those standing higher
  const atkP=atkPW/(atkMP||1),ratio=atkMP/defMP,odds=atkP/defP*Math.sqrt(ratio);
  const rD=roll(),rA=roll(),hitD=odds**1.5*rD,hitA=odds**-1.5*rA;
  let lossD=0,lossA=0;const useD=groundUse(D,'Use');
  for(const[br,f]of dRows)if(f>0){const l=Math.round(I*BAL.loss/100*br.mp*f*hitD*(br.kind==='arm'?.5:1));br.mp=Math.max(0,br.mp-l);lossD+=l;
    br.org=Math.max(0,Math.round(br.org-I*BAL.org*hitD*Math.sqrt(f)));br.sup=Math.max(0,br.sup-Math.round(I*(bT(br).use+useD)))}
  for(const[br,f,pin,ex]of aRows)if(f>0){const I=pin?share:1;if(FUELED[br.kind])br.fuel=Math.max(0,br.fuel-I*BAL.fuelAtk);const l=Math.round(I*BAL.loss/100*br.mp*f*hitA*(br.kind==='arm'?.5:1));br.mp=Math.max(0,br.mp-l);lossA+=l;
    br.org=Math.max(0,Math.round(br.org-I*BAL.org*hitA*Math.sqrt(f)));br.sup=Math.max(0,br.sup-Math.round(I*(bT(br).use+ex)))}
  const orgD=engOrg(dRows),orgA=engOrg(aRows.filter(r=>hold||!r[2]).map(([br,f])=>[br,f])); // an assault goes on as long as those assaulting can
  b.log.push({t:clockH,brk0,...(hold?{hold:BAL.hold}:{}),odds:+odds.toFixed(3),atkP:+atkP.toFixed(1),defP:+defP.toFixed(1),
    def:{d:Math.round(dA.def),str:+dA.str.toFixed(2),front:onFront?BAL.frontDef:0,over:+over.toFixed(2),held:+held.toFixed(1),w:+dA.w.toFixed(1),...(gD!==1?{gd:+gD.toFixed(3)}:{}),...(groundOf(D).length?{on:groundOf(D).join()}:{})},
    atk:atkParts,atkMP:Math.round(atkMP),defMP:Math.round(defMP),ratio:+ratio.toFixed(2),rA,rD,lossA,lossD,orgA:Math.round(orgA),orgD:Math.round(orgD),
    dEng:dRows.map(([br,f])=>+f.toFixed(2))});
  if(hold){ // nobody gives ground either way
    if(orgD<=brk0)b.done={t:clockH,result:`${uName(D)} is worn down, but still holds its line.`};
    else if(orgA<=brk0)b.done={t:clockH,result:'The holding attack ran out of steam.'};
    return}
  if(orgD<=BAL.breakOrg){const As=C.map(x=>x.A);
    const trap=surrounded(D),x=beatLoss(D,trap);b.log[b.log.length-1].lossD+=x;
    if(trap&&spent(D)){b.log[b.log.length-1].lossD+=agg(D).mp;b.done={t:clockH,gone:D.id,result:`${uName(D)}, surrounded and down to ${Math.round(agg(D).str*100)}% strength, was destroyed.`};return}
    const km=retreat(D,As,trap);
    b.done={t:clockH,result:`${uName(D)} broke${trap?' while surrounded':''}: it lost another ${num(x)} men and ${trap?BAL.trapSup:BAL.lostSup}% of its supply, and ${km?`fell back ${dkm(km,km%1?1:0)}`:'had nowhere to go'}.`}}
  else if(orgA<=BAL.breakOrg){const say=[],gone=[];
    for(const{A}of C)if(!pins.has(A.id)){const trap=surrounded(A),x=beatLoss(A,trap);b.log[b.log.length-1].lossA+=x;
      if(trap&&spent(A)){b.log[b.log.length-1].lossA+=agg(A).mp;gone.push(A.id);say.push(`${uName(A)}, surrounded and down to ${Math.round(agg(A).str*100)}% strength, was destroyed.`);continue}
      say.push(`${uName(A)}${trap?', surrounded,':''} lost another ${num(x)} men and ${trap?BAL.trapSup:BAL.lostSup}% of its supply.`);
      if(trap)trapBack(A,D);else if(b.home?.[A.id]&&backHome(A,b.home[A.id]))say.push(`${uName(A)} is going back to its stretch of front.`);else fallBack(A,D)}
    b.done={t:clockH,...(gone.length?{gone}:{}),result:['The attack ran out of steam and stopped.',...say].join(' ')}}
}
/* beaten in defense: straight away from those that beat it, RETREAT_KM, if that doesn't lead over ground that was the
   enemy's to begin with (or into water or mountains); otherwise, and for a surrounded unit, wherever it may go. Returns the km (0: it stays) */
function retreat(D,As,trap){
  const W=toW(D.pos),m=As.map(A=>toW(A.pos)).reduce((s,q)=>add(s,q,1/As.length),[0,0]),to=add(W,unit(sub(W,m)),RETREAT_KM*1000*kAt(W));
  if(trap||wetLL(fromW(to))||mountWay(W,to,D)||ontoEnemy(D.side,W,to))return fallAway(D,As,trap);
  D.sector=null;delete D.going;D.retreat=true;D.order=[D.pos.slice(),fromW(to)];D.exec=true;return RETREAT_KM;
}
// does the way from W to `to` (mercator) lead over ground that was the enemy's to begin with? (not counting what the attack
// has just taken under and right behind a unit: it may get out of that, if it isn't far)
const FALL_OUT=1500;
function ontoEnemy(side,W,to){
  const k=kAt(W),L=len(sub(to,W)),n=Math.max(1,Math.ceil(L/k/200)),e=other(side);let on=!holds(e,W);
  for(let i=1;i<=n;i++){const h=holds(e,add(W,sub(to,W),i/n));if(!h)on=true;else if(on||i===n||L/k*i/n>FALL_OUT)return true}
  return false;
}
/* ---------- surrounded units ----------
   A unit is surrounded when it can't get back to its side's main ground (to a depot, or TRAP_BOX km out over ground its
   side holds; for a side without depots, any TRAP_KM2 of it will do: a beachhead) without crossing ground the enemy holds or more than TRAP_GRAY km of no-man's land at a time (a gray zone is
   mostly 3 to 5 km across: straight over one to its own side is a way back, a long run down it isn't).
   Any beaten unit loses men (BAL.lostMin to lostMax %) and supply (BAL.lostSup %) on top, and never falls back onto ground
   that was the enemy's to begin with. A surrounded one loses more (BAL.trapMin to trapMax %, trapSup %), is destroyed if that
   leaves it at BAL.trapStr % strength or less, and doesn't go into the gray zone either: only over ground its side holds
   or has lost to the enemy. */
const TRAP_BOX=45,TRAP_GRAY=6,TRAP_CELL=750,TRAP_KM2=1500;
function surrounded(u){
  if(!u.pos||!TH)return false;
  const W=toW(u.pos),k=kAt(W),c=TRAP_CELL*k,N=Math.round(TRAP_BOX*1000/TRAP_CELL),own=heldTest(u.side),foe=heldTest(other(u.side));
  // what's at a cell: 0 the enemy's, 1 no-man's land (or water, or off the map: an island close by isn't cut off), 2 its side's
  const seen=new Map(),at=(i,j)=>{const key=i*1000+j;let v=seen.get(key);if(v===undefined){const q=[W[0]+i*c,W[1]+j*c],g=fromW(q);
    seen.set(key,v=own(g[1],g[0])?2:foe(g[1],g[0])?0:1)}return v};
  const D=depots.filter(d=>d.side===u.side).map(d=>{const q=toW(d.pos);return[Math.round((q[0]-W[0])/c),Math.round((q[1]-W[1])/c)]});
  // spread out from it, counting how far each way has gone through no-man's land since ground of its own; an enemy
  // spearhead takes the ground just round the unit it hits, so it sets off from any cell within 1.5 km
  // (distances in half cells: 2 straight, 3 diagonally)
  const best=new Map(),lim=Math.floor(TRAP_GRAY*2000/TRAP_CELL),B=Array.from({length:lim+1},()=>[]),need=D.length?Infinity:TRAP_KM2*1e6/TRAP_CELL**2;let held=0,lo=0;
  const reach=(i,j,g)=>{const key=i*1000+j;if((best.get(key)??Infinity)<=g)return;best.set(key,g);B[g].push([i,j]);if(g<lo)lo=g};
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){const v=at(i,j);if(v)reach(i,j,v===2?0:2)}
  while(lo<B.length){const n=B[lo].pop();if(!n){lo++;continue}const[i,j]=n,g=lo;if(best.get(i*1000+j)!==g)continue;
    const out=Math.abs(i)>=N||Math.abs(j)>=N;
    if(at(i,j)===2&&(out||++held>need||D.some(d=>Math.abs(d[0]-i)<=2&&Math.abs(d[1]-j)<=2)))return false;
    if(out)continue;
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){if(!x&&!y)continue;const v=at(i+x,j+y);if(!v||x&&y&&(!at(i+x,j)||!at(i,j+y)))continue;
      const h=v===2?0:g+(x&&y?3:2);if(h<=lim)reach(i+x,j+y,h)}}
  return true;
}
// a beaten unit's extra losses; returns the men lost
function beatLoss(u,trap){
  const[a,z,s]=trap?[BAL.trapMin,BAL.trapMax,BAL.trapSup]:[BAL.lostMin,BAL.lostMax,BAL.lostSup],f=(a+rand()*Math.max(0,z-a))/100;let t=0;
  for(const b of u.brigs){const l=Math.round(b.mp*f);b.mp-=l;t+=l;b.sup*=1-s/100}
  return t;
}
const spent=u=>agg(u).str*100<=BAL.trapStr;
/* the ways a unit may fall back: straight lines over allowed ground, at most `max` km (no-man's land only if not
   surrounded). Calls see(q,d,v,ok) for each spot on them (mercator, metres), nearest first; false ends that line. Standing on
   other ground (the attack may just have taken it) it may first cross up to FALL_OUT more of the same kind. */
function fallWays(u,max,trap,see){
  const W=toW(u.pos),k=kAt(W),own=heldTest(u.side),was=gains[other(u.side)]||[],gray=grayTest();
  const ok=q=>{const g=fromW(q);return own(g[1],g[0])||inMP(q,was)||!trap&&gray(q)},in0=ok(W),g0=!in0&&gray(W);
  for(let i=0;i<72;i++){const t=i/36*Math.PI,v=[Math.cos(t),Math.sin(t)];let on=in0,low=!mtLL(fromW(W),u);
    for(let d=200;d<=max*1000;d+=200){const q=add(W,v,d*k),o=ok(q),mt=mtLL(fromW(q),u);if(mt&&low)break;low=low||!mt; // (not into mountains, but out of them)
      if(!o&&(on||d>FALL_OUT||gray(q)!==g0))break;on=on||o;if(see(q,d,v,o)===false)break}}
}
// to the spot furthest from its enemies, best straight away from those that beat it, and not in no-man's land if there's another
function fallAway(D,As,trap){
  const gray=grayTest(),W=toW(D.pos),k=kAt(W),foes=units.filter(e=>e.side!==D.side&&(e.brigs||[]).length).map(e=>toW(e.pos)),near=q=>foes.reduce((m,e)=>Math.min(m,len(sub(q,e))/k),2*RETREAT_KM*1000);
  const away=unit(sub(W,As.map(A=>toW(A.pos)).reduce((s,q)=>add(s,q,1/As.length),[0,0]))),n0=near(W);let best=null;
  fallWays(D,RETREAT_KM,trap,(q,d,v,o)=>{const n=near(q);if(n<Math.min(n0*.8,3000))return false; // not through them
    const s=n-n0+d*.3*(v[0]*away[0]+v[1]*away[1])-(!trap&&gray(q)?20000:0);if(o&&n>n0+500&&(!best||s>best.s)&&!shutLL(fromW(q),D))best={s,q,d}});
  D.sector=null;delete D.going;
  if(best){D.retreat=true;D.exec=true;D.order=[D.pos.slice(),fromW(best.q)];return best.d/1000}
  // it stays where it is, still in their way: the winners go on past it (a new order can take it on again)
  D.order=null;D.exec=false;for(const A of As)if(A.order)A.beat={d:D.id,end:A.order[A.order.length-1].slice()};
  return 0;
}
const beaten=(A,D)=>{const b=A.beat,e=b&&b.d===D.id&&A.order&&A.order[A.order.length-1];return!!e&&e[0]===b.end[0]&&e[1]===b.end[1]};
// beaten attacking: it stops, stepping back only as far as it must (as below), over ground it may be on
function trapBack(A,D){
  const db=boxOf(D),p0=A.pos,W=toW(p0);A.order=null;A.exec=false;A.going=false;if(!db)return;
  const clear=q=>{A.pos=fromW(q);const ab=boxOf(A);A.pos=p0;return!ab||!boxesTouch(ab,db)};if(clear(W))return;
  let best=null;fallWays(A,RETREAT_KM,true,(q,d,v,o)=>{if(best&&d>=best.d)return false;if(o&&clear(q)&&!shutLL(fromW(q),A))best={q,d}});
  if(best){A.retreat=true;A.exec=true;A.order=[p0.slice(),fromW(best.q)]}
}
/* a beaten attacker stays where it is, its order dropped; it only steps back (straight away from where it met the enemy's
   line) as far as it takes for the two boxes to stop overlapping, plus 200 m. If that leaves it in the gray zone (or it
   was beaten there), it goes back out of it: to its side's own ground, just behind the nearest front. */
function fallBack(A,D){
  A.order=null;A.exec=false;A.going=false;
  const db=boxOf(D);if(!db)return;
  const W=toW(A.pos),k=kAt(W),c=contact(A,D),v=unit(sub(W,toW(c.at)).map(x=>x||1e-9)),p0=A.pos;
  const clear=q=>{A.pos=fromW(q);const ab=boxOf(A);A.pos=p0;return!ab||!boxesTouch(ab,db)};
  let d=0;while(d<=8000&&!clear(add(W,v,d*k)))d+=100;
  let to=d?add(W,v,(d+200)*k):W;
  const gray=grayTest();if(gray(W)||gray(to))to=homeSpot(A.side,W,clear,A)||to;
  if(to===W)return;
  if(ontoEnemy(A.side,W,to)||mountWay(W,to,A)){trapBack(A,D);return}
  A.retreat=true;A.exec=true;A.order=[p0.slice(),fromW(to)];
}
/* calling off an attack (Shift-click on the battle's icon, Move tool): only the player's own. Those assaulting step back
   CALL_KM, or as far as it takes to be out of the defender's box, with no extra losses; those pinning stay on their front. */
const PLAYER='blue',CALL_KM=1.5; // (both sides can still be given orders, for testing)
function callOff(id){
  const b=activeB().find(x=>x.id===id);if(!b)return;
  if(b.side!==PLAYER){flash(`Only your own attacks can be called off: ${sideName(b.side)} is attacking here.`);return}
  commit();const D=byId(b.def),pins=new Set(b.pins||[]),As=b.att.map(byId).filter(Boolean);
  b.done={t:clockH,result:`The attack on ${bName(b,b.def)} was called off.`};
  for(const A of As){if(pins.has(A.id))dropPin(A);else if(!A.retreat)stepBack(A,D)}
  renderAll();battlesUi();save();flash(b.done.result);
}
function stepBack(A,D){
  const p0=A.pos,W=toW(p0),k=kAt(W),db=D&&boxOf(D);A.order=null;A.exec=false;A.going=false;if(!db)return;
  const v=unit(sub(W,toW(contact(A,D).at)).map(x=>x||1e-9)),clear=q=>{A.pos=fromW(q);const ab=boxOf(A);A.pos=p0;return!ab||!boxesTouch(ab,db)};
  // straight back if it can; otherwise the way off to a side that takes it clear soonest
  // (not over the enemy's ground, unless there's no other way out)
  for(const any of[false,true])for(let d=CALL_KM*1000;d<=6000;d+=100)for(const t of[0,15,-15,30,-30,45,-45,60,-60]){const c=Math.cos(t*D2R),s=Math.sin(t*D2R),q=add(W,[v[0]*c-v[1]*s,v[0]*s+v[1]*c],d*k);
    if(clear(q)&&!shutLL(fromW(q),A)&&!mountWay(W,q,A)&&(any||!ontoEnemy(A.side,W,q))){A.retreat=true;A.exec=true;A.order=[p0.slice(),fromW(q)];return}}
}
/* an attacker that came off a front (h: the sector it held) and lost goes back and holds it again. The front may have
   moved or been redrawn: the nearest one of its side within 8 km. False if it's gone, or others have taken the stretch. */
function backHome(A,h){
  let f=feats.find(x=>x.id===h.front&&x.side===A.side);const a=toW(h.a),b=toW(h.b),m=[(a[0]+b[0])/2,(a[1]+b[1])/2],lim=8000*kAt(m);
  if(f&&projW(f.pts.map(toW),m).d>lim)f=null;
  if(!f&&h.line)feats.push(f=h.line);
  if(!f){let bd=lim;for(const x of feats){if(x.type!=='front'||x.side!==A.side)continue;const d=projW(x.pts.map(toW),m).d;if(d<bd){bd=d;f=x}}}
  if(!f)return false;
  const P=f.pts.map(toW),ab=q=>projW(P,q),sp=(p,q)=>p.s<q.s?[p,q]:[q,p];let[x,y]=sp(ab(a),ab(b)),s0=x.s,s1=y.s;const L0=s1-s0,k=kAt(m);
  // what others hold now stays theirs
  for(const o of secUnits(f)){if(o===A)continue;const[c,d]=sp(ab(toW(o.sector.a)),ab(toW(o.sector.b)));if(d.s<=s0||c.s>=s1)continue;
    if(c.s-s0>s1-d.s){if(c.s<s1){s1=c.s;y=c}}else if(d.s>s0){s0=d.s;x=d}}
  const old=A.sector;
  if(s1-s0>=Math.min(1500*k,L0*.9)){A.sector={front:f.id,a:fromW(x.q),b:fromW(y.q)};const to=frontSpot(A);
    if(to){toSector(A,A.pos,to);A.retreat=true;return true}}
  A.sector=old;if(f===h.line)feats=feats.filter(x=>x!==f);return false;
}
// is a point (mercator) in no-man's land: in the theater, held or taken by neither side?
function grayTest(){const b=heldTest('blue'),r=heldTest('red');
  return q=>{const th=TH&&TH.tiles[keyAt(q)],g=fromW(q);return!!th&&inMP(q,th)&&!b(g[1],g[0])&&!r(g[1],g[0])}}
/* the spot HOME_KM inside a side's own ground (not what it has taken) nearest to W, reached in a straight line that doesn't
   cross the enemy's; further in if ok(q) says it isn't clear yet, or it's in water. Null if there's none within 30 km */
const HOME_KM=1;
function homeSpot(side,W,ok,u){
  const k=kAt(W),foe=heldTest(other(side)),inM=mtLL(fromW(W),u),hit=q=>{const g=fromW(q);return foe(g[1],g[0])},st=200*k;
  let ways=[];for(let i=0;i<72;i++){const t=i/36*Math.PI;ways.push([Math.cos(t),Math.sin(t)])}
  for(let r=0;r<=30000*k&&ways.length;r+=st){
    ways=ways.filter(w=>{const q=add(W,w,r);return!hit(q)&&(inM||!mtLL(fromW(q),u))});
    // of the ways that get there first, the one straightest into its ground (it holds the most on both sides of the spot)
    const own=ways.filter(w=>holds(side,add(W,w,r)));if(!own.length)continue;
    const m=own.reduce((t,w)=>add(t,w),[0,0]),w=own.reduce((x,y)=>y[0]*m[0]+y[1]*m[1]>x[0]*m[0]+x[1]*m[1]?y:x);let far=null;
    for(let x=HOME_KM*1000*k;x<=8000*k;x+=st){const q=add(W,w,r+x);if(!holds(side,q))break;if(!ok(q)||mtLL(fromW(q),u))continue;far=far||q;if(!wetLL(fromW(q)))return q}
    if(far)return far;
    ways=ways.filter(w=>!own.includes(w)); // too thin a strip there: look on
  }
  return null;
}
function combatUpdate(){
  let over=null;
  for(const b of activeB()){resolve(b);
    if(b.done&&b.pins?.length){over=b;for(const id of b.pins){const u=byId(id);if(u&&u.pin===b.def)dropPin(u)}}
    if(b.done?.gone){over=b;for(const id of[].concat(b.done.gone))removeUnit(id)}}
  const busy=inBattle();
  for(const u of units)if(!busy.has(u.id))for(const br of u.brigs||[])br.org=Math.min(100,br.org+BAL.rec);
  if(over){renderAll();flash(over.done.result)}
  battlesUi();
}
/* ---------- battle panel ---------- */
const bName=(b,id)=>{const u=byId(id);return u?uName(u):b.names[id]||'a unit gone'};
const hhmm=h=>clockText(h+6);
const cNm=(c,id)=>`<span style="color:${COL[id===c.a?'blue':'red']}">${esc(bName(c,id))}</span>`;
// how a battle is going: each side's organisation, the attacker's share of the two (the bar), and in words
function tide(b){
  const last=b.log[b.log.length-1],oA=last?last.orgA:100,oD=last?last.orgD:100,share=oA+oD?oA/(oA+oD)*100:50;
  const status=b.done?b.done.result:!last?'Contact made: the first update comes on the next full hour.':last.orgD<35?(holdOnly(b)?'The defender is wearing down.':'The defender is wavering.'):last.orgA<35?'The attack is faltering.':last.odds>1.15?'The attacker has the upper hand.':last.odds<.87?'The defender is holding well.':'Evenly matched.';
  return{last,oA,oD,share,status};
}
/* battles on the map: crossed swords where the two sides met, over a bar of who is ahead (the attacker's colour from the
   left, as in the battle panel). A click opens that battle. Each marker is kept and updated, not remade. */
const bMarks=new Map();
const SWORDS='<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 4 17.5 17.5M19 4 6.5 17.5"/><path d="M14.5 19.5 19.5 14.5M9.5 19.5 4.5 14.5M18 18l2 2M6 18l-2 2" stroke-width="2"/></g></svg>';
function battleMarks(){
  const on=activeB().filter(b=>b.at),ids=new Set(on.map(b=>b.id));
  for(const[id,m]of bMarks)if(!ids.has(id)){m.remove();bMarks.delete(id)}
  if(!on.length)return;
  // set beside the point of contact, along the line, where that keeps it clear of unit symbols and other battles
  const c=map.getContainer().classList,s=c.contains('far')?.4:c.contains('mid')?.55:c.contains('near')?.75:1,U=units.map(u=>lp(u.pos)),put=[];
  for(const b of on){
    const P=lp(b.at),D=byId(b.def),A=byId(b.att[0]);let ax=[0,1];
    if(A&&D){const p=lp(A.pos),q=lp(D.pos),l=Math.hypot(q.x-p.x,q.y-p.y);if(l>1)ax=[(q.x-p.x)/l,(q.y-p.y)/l]}
    const free=q=>U.every(v=>Math.abs(v.x-q.x)>54*s||Math.abs(v.y-q.y)>44*s)&&put.every(v=>Math.abs(v.x-q.x)>50*s||Math.abs(v.y-q.y)>40*s);
    const at=[0,30,-30,60,-60,90,-90].map(d=>L.point(P.x-ax[1]*d*s,P.y+ax[0]*d*s)).find(free)||P;put.push(at);
    const t=tide(b),cA=COL[b.side],cD=COL[other(b.side)],txt=`${b.att.map(id=>bName(b,id)).join(', ')} vs ${bName(b,b.def)}${holdOnly(b)?' (holding attack)':''}\n${t.status}\nOrganisation ${t.oA} / ${t.oD}. Click for the battle.${b.side===PLAYER?' Shift-click with the Move tool to call off the attack.':''}`;
    let m=bMarks.get(b.id);
    if(!m){m=L.marker(b.at,{keyboard:false,zIndexOffset:2000,icon:L.divIcon({className:'bmk',iconSize:[46,38],iconAnchor:[23,19],html:`<div>${SWORDS}<span><i></i><i></i></span></div>`})}).addTo(map);
      m.getElement().dataset.bm=b.id;bMarks.set(b.id,m)}
    m.setLatLng(ll(at));const e=m.getElement(),[x,y]=e.querySelectorAll('i');
    x.style.cssText=`width:${t.share}%;background:${cA}`;y.style.cssText=`width:${100-t.share}%;background:${cD}`;if(e.title!==txt)e.title=txt;
  }
}
map.on('zoomend',battleMarks);
// a press on a marker is the marker's alone: caught on the way down, before the map's own tools (it often sits on a front)
for(const ev of['pointerdown','mousedown','dblclick','click'])document.addEventListener(ev,e=>{
  const m=e.button===0&&e.target.closest?.('.bmk');if(!m)return;e.stopPropagation();if(ev==='click'){if(e.shiftKey&&tool==='pan')callOff(m.dataset.bm);else openBattle(m.dataset.bm)}},true);
function battlesUi(){
  battleMarks();
  const ent=battles.flatMap(b=>b.log.map(l=>({b,l}))).sort((x,y)=>y.l.t-x.l.t).slice(0,80);
  const ends=battles.filter(b=>b.done);
  $('cloglist').innerHTML=ent.length||ends.length||contacts.length?[...ends.map(b=>({b,t:b.done.t,end:1})),...ent.map(e=>({b:e.b,t:e.l.t,l:e.l})),...contacts.map(c=>({c,t:c.t}))].sort((x,y)=>y.t-x.t||(y.end||0)-(x.end||0)).slice(0,80).map(e=>e.c?
    `<button class="clrow" data-contact="${e.c.id}"><b>${hhmm(e.t)}</b> Contact: ${cNm(e.c,e.c.a)} and ${cNm(e.c,e.c.b)}`+(e.c.battle?' · a battle in the open':e.c.stopped.length?` · ${e.c.stopped.map(id=>cNm(e.c,id)).join(' and ')} stopped`:' · neither was moving')+'</button>':
    `<button class="clrow" data-battle="${e.b.id}"><b>${hhmm(e.t)}</b> ${esc(bName(e.b,e.b.att[0]))} vs ${esc(bName(e.b,e.b.def))}: `+(e.end?esc(e.b.done.result):`odds ${e.l.odds.toFixed(2)}, lost ${e.l.lossA} / ${e.l.lossD}, org ${e.l.orgA} / ${e.l.orgD}`)+'</button>').join('')
    :'<p class="rempty">No contacts yet. When two enemy units\u2019 boxes touch, it is listed here.</p>';
  const n=activeB().length;$('battlesBtn').textContent=`Battles${battles.length?` (${n} on${battles.length>n?`, ${battles.length-n} over`:''})`:''}`;
  if(!$('battle').classList.contains('show'))return;
  const all=battleView==='all';$('bList').textContent=all?'Back':'All battles';$('bTitle').textContent=all?'Battles':'Battle';$('bSel').style.display=all?'none':'';
  if(all)return battleList();
  const sel=$('bSel'),b=battles.find(x=>x.id===battleSel)||activeB()[0]||battles[battles.length-1];
  if(!b){$('bBody').innerHTML='<p class="note">No battles yet. A unit attacks an enemy holding a front once its contact box reaches that unit\'s stretch of front.</p>';sel.innerHTML='';return}
  battleSel=b.id;
  sel.innerHTML=battles.slice().reverse().map(x=>`<option value="${x.id}"${x.id===b.id?' selected':''}>${x.done?'Over':'On'} · ${esc(bName(x,x.att[0]))} vs ${esc(bName(x,x.def))}</option>`).join('');
  const D=byId(b.def),{last,oA,oD,share,status}=tide(b),dur=((b.done?b.done.t:clockH)-b.start);
  const totA=b.log.reduce((t,l)=>t+l.lossA,0),totD=b.log.reduce((t,l)=>t+l.lossD,0);
  const cA=COL[b.side],cD=COL[other(b.side)];
  const card=(u,rows,c)=>!u?'<p class="note">Gone.</p>':`<div class="bcard"><div class="bch">${unitSVG(u.kind,u.size,u.side)}<b>${esc(uName(u))}</b></div>`+
    rows.map(([br,f])=>{const t=bT(br);return `<div class="bbr"><span>${esc(brigName(u,br))}${br.bn?`<em>+ ${battTxt(br.bn)}</em>`:''}${f!=null?`<em>${Math.round(f*100)}% engaged</em>`:''}</span><span>${num(br.mp)} <small>${pct(br.mp,t.mp)}%</small></span><span class="bar"><i style="width:${br.org}%;background:${c}"></i></span><span>Org ${br.org} · Sup ${pct(br.sup,t.sup)}%</span></div>`}).join('')+'</div>';
  const atkCards=b.att.map(id=>{const A=byId(id);if(!A)return '';const p=last&&last.atk.find(x=>x.u===id);return card(A,(A.brigs.length?A.brigs:brigsOf(A)).map(br=>[br,p?p.eng:null]),cA)}).join('');
  const dRows=D?(D.brigs.length?D.brigs:brigsOf(D)).map((br,k)=>[br,last?last.dEng[k]:null]):[];
  let br='';
  if(last){const L=last;
    br=`<div class="bcalc"><h3>Last update · ${hhmm(L.t)}</h3>`+
      L.atk.map(a=>`<div><span>Attack · ${esc(bName(b,a.u))}</span><b>(${a.atk}${a.ga?` × ${a.ga}`:''}${a.brk?` + ${a.brk}${a.gb?` × ${a.gb}`:''} breakthrough`:''}) × ${a.str} strength = ${a.power}</b></div>`).join('')+
      `<div><span>Defense · ${esc(bName(b,b.def))}</span><b>${L.def.d} × ${L.def.str} strength${L.def.front?` × ${1+L.def.front/100} front`:''}${L.def.over<1?` × ${L.def.over} overstretched (${dk(L.def.held)} of ${dkm(L.def.w)})`:''}${L.def.gd?` × ${L.def.gd} ground`:''} = ${L.defP}</b></div>`+
(L.def.on||L.atk.some(a=>a.on||a.up)?`<div><span>Ground (attacker / defender)</span><b>${L.atk.map(a=>groundTxt((a.on||'').split(',').filter(Boolean))+(a.up?` (${a.up} m higher)`:'')).join('; ')} / ${groundTxt((L.def.on||'').split(',').filter(Boolean))}</b></div>`:'')+
      `<div><span>Engaged manpower</span><b>${num(L.atkMP)} vs ${num(L.defMP)} → ratio ${L.ratio}, √ = ${Math.sqrt(L.ratio).toFixed(2)}</b></div>`+
      `<div class="hi"><span>Odds</span><b>${L.atkP} ÷ ${L.defP} × ${Math.sqrt(L.ratio).toFixed(2)} = ${L.odds.toFixed(2)}</b></div>`+
      `<div><span>Rolls (attacker / defender)</span><b>${L.rA} / ${L.rD}</b></div>`+
      `<div><span>Losses (attacker / defender)</span><b>${L.lossA} / ${L.lossD} men</b></div>`+
      `<div><span>Engaged organisation (attacker / defender)</span><b>${L.orgA} / ${L.orgD} · ${L.hold?'ends':'breaks'} at ${L.brk0??BAL.breakOrg}</b></div>${L.hold?`<div><span>Holding attack</span><b>losses, drain and supply use × ${L.hold/100}</b></div>`:''}</div>`;
  }
  const hist=b.log.length?`<table class="bhist"><tr><th>Time</th><th>Odds</th><th>Rolls A/D</th><th>Losses A/D</th><th>Org A/D</th></tr>`+
    b.log.slice().reverse().map(l=>`<tr><td>${hhmm(l.t)}</td><td>${l.odds.toFixed(2)}</td><td>${l.rA} / ${l.rD}</td><td>${l.lossA} / ${l.lossD}</td><td>${l.orgA} / ${l.orgD}</td></tr>`).join('')+'</table>':'';
  $('bBody').innerHTML=`<p class="bstat"><b>${esc(status)}</b><br>Began ${hhmm(b.start)} · ${dur<1?Math.round(dur*60)+' min':dur.toFixed(1)+' h'} · ${b.log.length} update${b.log.length===1?'':'s'}${b.front?` · on ${esc(frontName(feats.find(f=>f.id===b.front)||{}))}`:' · in the open'}${holdOnly(b)?' · holding attack: nobody gives ground':''}</p>`+
    `<div class="bprog"><span style="color:${cA}">Attacker · org ${oA} · lost ${num(totA)}</span><span style="color:${cD}">Defender · org ${oD} · lost ${num(totD)}</span></div>`+
    `<div class="btug"><i style="width:${share}%;background:${cA}"></i><i style="width:${100-share}%;background:${cD}"></i></div>`+
    `<div class="bsides"><div><div class="lbl">Attacking · ${sideName(b.side)}</div>${atkCards||'<p class="note">None left.</p>'}</div><div><div class="lbl">Defending · ${sideName(other(b.side))}</div>${card(D,dRows,cD)}</div></div>`+br+hist;
}
// every battle, newest first, in short: who, how long, men lost, attack and defense at the start and the end
let battleView='one';
function battleList(){
  if(!battles.length){$('bBody').innerHTML='<p class="note">No battles yet.</p>';return}
  const lost={blue:0,red:0},dur=h=>h<1?Math.round(h*60)+' min':h.toFixed(1)+' h';
  const rows=battles.slice().reverse().map(b=>{
    const f=b.log[0],l=b.log[b.log.length-1],aS=b.side,dS=other(aS),cA=COL[aS],cD=COL[dS];
    const tA=b.log.reduce((t,x)=>t+x.lossA,0),tD=b.log.reduce((t,x)=>t+x.lossD,0);lost[aS]+=tA;lost[dS]+=tD;
    const ft=(v,d=1)=>v==null?'–':(+v).toFixed(d),span=(a,z,d)=>a==null?'–':a===z?ft(a,d):`${ft(a,d)} → ${ft(z,d)}`,end=b.done?b.done.t:clockH;
    const fr=b.front&&feats.find(x=>x.id===b.front);
    return `<button class="bsum${b.done?'':' going'}" data-bsum="${b.id}"><div class="bsh"><span>${b.done?'Over':'<b class="live">On</b>'}</span> `+
      `<span style="color:${cA}">${b.att.map(id=>esc(bName(b,id))).join(', ')||esc(Object.values(b.names)[0]||'')}</span> vs <span style="color:${cD}">${esc(bName(b,b.def))}</span></div>`+
      `<div class="bsr">${b.done?esc(b.done.result):'Still going.'}</div>`+
      `<div class="bsm">Began ${hhmm(b.start)} · ${b.done?'lasted':'so far'} ${dur(end-b.start)} · ${b.log.length} update${b.log.length===1?'':'s'}${fr?' · '+esc(frontName(fr)):b.front?'':' · in the open'}${holdOnly(b)?' · holding attack':''}</div>`+
      `<table class="bst"><tr><th></th><th style="color:${cA}">Attacker</th><th style="color:${cD}">Defender</th></tr>`+
      `<tr><td>Men lost</td><td>${num(tA)}</td><td>${num(tD)}</td></tr>`+
      `<tr><td>Attack / defense${l&&l!==f?' (start → end)':''}</td><td>${span(f&&f.atkP,l&&l.atkP)}</td><td>${span(f&&f.defP,l&&l.defP)}</td></tr>`+
      `<tr><td>Odds${l&&l!==f?' (start → end)':''}</td><td colspan="2">${f?span(f.odds,l.odds,2):'–'}</td></tr>`+
      `<tr><td>Organisation at the end</td><td>${l?l.orgA:'–'}</td><td>${l?l.orgD:'–'}</td></tr></table></button>`});
  $('bBody').innerHTML=`<p class="bstat">${battles.length} battle${battles.length===1?'':'s'} (${activeB().length} still going) · men lost: <span style="color:${COL.blue}">Blue ${num(lost.blue)}</span> · <span style="color:${COL.red}">Red ${num(lost.red)}</span></p>`+rows.join('');
}
$('bList').onclick=()=>{battleView=battleView==='all'?'one':'all';battlesUi()};
$('bBody').addEventListener('click',e=>{const r=e.target.closest('[data-bsum]');if(!r)return;battleView='one';battleSel=r.dataset.bsum;battlesUi()});
function openBattle(id){if(id){battleSel=id;battleView='one'}$('battle').classList.add('show');battlesUi()}
$('battlesBtn').onclick=()=>{$('battle').classList.contains('show')?$('battle').classList.remove('show'):openBattle()};
$('bClose').onclick=()=>$('battle').classList.remove('show');
$('bSel').onchange=e=>{battleSel=e.target.value;battlesUi()};
// step the whole simulation by hand: movement, ground and combat, in 3-minute slices
function stepSim(h){
  if(running)setRunning(false);
  commit();const done=[];
  for(let t=0;t<h-1e-9;t+=.05)done.push(...simulate(.05));
  renderAll();showClock();battlesUi();save();
  flash(`Stepped ${h<1?h*60+' min':h+' h'} to ${hhmm(clockH)}.`+(done.length?` ${done.map(uName).join(', ')} arrived.`:''));
}
$('bStep').onclick=()=>stepSim(1);$('bStep2').onclick=()=>stepSim(4);
$('bPlay').onclick=()=>{$('play').click();$('bPlay').textContent=running?'Pause':'Run'};
// balance: tune while watching
const BAL_UI=[['loss','Losses at even odds','% of engaged men / update',0,10,.1],['org','Organisation drain at even odds','/ update',0,50,1],['frontDef','Defense bonus holding a front','%',0,100,1],
  ['breakOrg','Breaks at organisation','',0,90,1],['rec','Organisation recovery out of battle','/ update',0,50,1],['hold','Holding attack: intensity, both sides','% of a full battle',5,100,5],['holdOrg','Holding attack ends at organisation','',0,90,1],['engAtk0','Attacker: brigades engaged at the start (straight off a front against a front: all)','%',5,100,5],['engAtk','Attacker: brigades join by','% / hour',0,100,5],['engDef','Defender in the open: brigades join by (on a front: all at once)','% / hour',0,100,5],['trapMin','Surrounded and beaten: men lost, at least','%',0,100,1],['trapMax','Surrounded and beaten: men lost, at most','%',0,100,1],['trapSup','Surrounded and beaten: supply lost','%',0,100,1],['trapStr','Surrounded and beaten: destroyed at strength','% or less',0,100,1],['lostMin','Beaten: men lost, at least','%',0,100,1],['lostMax','Beaten: men lost, at most','%',0,100,1],['lostSup','Beaten: supply lost','%',0,100,1],['supRec','Support battalion: supply recovery in battle','a battalion / hour',0,50,1],['fuelKm','Fuel: range on a full tank (set by the scenario)','km',10,1000,10],['fuelAtk','Fuel used attacking','% of a tank / hour',0,50,.5],['supMove','Supply used moving','% per 100 km',0,100,1],['supIdle','Supply used out of battle when cut off from supply','% of use in battle',0,200,1],['supSlow','Infantry slowdown with no supply left','%',0,90,1],['riverSpd','Crossing a river without a bridge: speed','%',-98,0,1],['riverWait2','River 50 to 100 m wide, no bridge: wait on each bank','h',0,24,.25],['riverWait','River over 100 m wide, no bridge: wait on each bank','h',0,24,.25],['bridgeSpd','Crossing a river by a bridge: speed','%',-98,0,1],['contact','Contact distance','km',.2,10,.1]];
$('bBal').innerHTML=BAL_UI.map(([k,l,u,mn,mx,st])=>`<label class="num">${l} <input type="number" data-bal="${k}" min="${mn}" max="${mx}" step="${st}"> ${u}</label>`).join('');
const GCOL=[['Spd','Speed %'],['Def','Defense %'],['Atk','Attack %'],['Brk','Break\u00adthrough %'],['Use','Supply in battle'],['Idle','Supply out of battle']];
$('bBal').insertAdjacentHTML('beforeend','<table class="gtab"><caption>Ground a unit stands on (under its symbol). Supply is per brigade, on top of what it uses anyway. Main roads halve the slowdown. Mountains are closed, like water: units only go through by road, where they count as in hills.</caption><tr><th></th>'+GCOL.map(c=>`<th>${c[1]}</th>`).join('')+'</tr>'+
  GK.filter(g=>g!=='mount').map(g=>`<tr><th>${GROUND[g]}</th>${GCOL.map(([w,n])=>`<td><input type="number" data-bal="${g+w}" ${w==='Use'||w==='Idle'?'min="0" max="50" step="1"':'min="-95" max="200" step="5"'} aria-label="${GROUND[g]}: ${n.replace('\u00ad','').toLowerCase()}"></td>`).join('')}</tr>`).join('')+'</table>'+
  '<label class="num">Hills give no defense against an attacker standing higher by <input type="number" data-bal="highM" min="0" max="500" step="5"> m or more</label>');
const balShow=()=>document.querySelectorAll('[data-bal]').forEach(i=>i.value=BAL[i.dataset.bal]);
$('bBal').addEventListener('change',e=>{const k=e.target.dataset.bal;if(!k)return;const d=BAL_UI.find(x=>x[0]===k)||[k,,,+e.target.min,+e.target.max];BAL[k]=Math.max(d[3],Math.min(d[4],+e.target.value||0));e.target.value=BAL[k];save();renderAll();battlesUi()});
$('cloglist').addEventListener('click',e=>{const r=e.target.closest('[data-battle]');if(r)openBattle(r.dataset.battle);const c=e.target.closest('[data-contact]'),x=c&&contacts.find(k=>k.id===c.dataset.contact);if(x)map.panTo(x.at)});

