/* ---------- time ---------- */
// clockH counts game hours from 00:00 on day 1; play starts at 06:00. A scenario can pin day 1 to a real date (epoch).
const pad=n=>String(n).padStart(2,'0');
function clockText(h){
  if(epoch!=null){const d=new Date(epoch+h*3600e3);return `${d.getUTCDate()} ${d.toLocaleString('en-GB',{month:'short',timeZone:'UTC'})} ${d.getUTCFullYear()} · ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`}
  const m=Math.floor(h*60);return `Day ${Math.floor(m/1440)+1} · ${pad(Math.floor(m/60)%24)}:${pad(m%60)}`;
}
function showClock(){
  $('clockTxt').textContent=clockText(clockH+6);
  $('clockState').textContent=running?'running':'paused';$('clockState').className=running?'run':'';
  $('play').textContent=running?'Pause':'Start';$('play').classList.toggle('on',running);
  const n=units.filter(u=>u.order&&!u.exec).length;
  $('exec').textContent=n?`Execute orders (${n})`:'Execute orders';
}
const kmLeft=u=>u.order?pathKm([u.pos,...u.order.slice(1)]):0;
// (with the stops to refuel, or the crawl once dry where there is no supply)
function etaH(u){const v=speedNow(u);return marchH(u)+(u.order?riverH(u,v):0)}
function marchH(u){
  const km=kmLeft(u),v=u.join&&u.join.f&&joinOf(u)?speedNow(u)/roadF(u)/u.join.f:speedNow(u),F=fuelBs(u);if(!F.length||u.retreat)return km/v;
  const k=fuelRate(u),R=BAL.fuelKm/100;let f=Math.min(...F.map(b=>b.fuel)),left=km,h=0;const full=v/fuelF(f);
  if(u.refuel&&k){h=(100-f)/k;f=100}
  for(let i=0;i<200&&left>1e-6;i++){
    if(f<=0){if(!k)return h+left/(full*DRY_SPEED);h+=100/k;f=100}
    const d=Math.min(left,2,f*R),g=f-d/R/2;h+=d/(full*fuelF(g));f-=d/R;if(f<1e-6)f=0;left-=d; // 2 km at a time
  }
  return h+(left>1e-6?left/full*(k?2:4):0); // (past 400 km a rough figure will do)
}
const moveWord=u=>u.exec&&fording(u)?`${u.ford.far?'over the river, forming up':'at the river, getting ready to cross'} (${Math.ceil((u.ford.t-clockH)*60)} min),`:u.exec&&inRiver(u)?inRiver(u)[2]===2?'crossing a bridge,':'crossing a river,':u.exec&&u.refuel?'refueling,':u.exec&&fuelBs(u).some(dry)?'out of fuel, crawling':joinOf(u)?`rejoining ${uShort(joinOf(u))},`:'moving';
function eta(u){const h=etaH(u);return h<1?`${Math.round(h*60)} min to go`:`${h.toFixed(1)} h to go`}
function setRunning(on){running=on;last=0;if(on)groundLoad();showClock();if(on)requestAnimationFrame(tick)}
/* walk a unit d metres along its order; returns true when it arrives */
function advance(u,d){
  const P=[u.pos,...u.order.slice(1)];
  for(let i=1;i<P.length;i++){
    const seg=map.distance(P[i-1],P[i]);
    if(d<seg){const t=d/seg,q=[P[i-1][0]+(P[i][0]-P[i-1][0])*t,P[i-1][1]+(P[i][1]-P[i-1][1])*t].map(v=>+v.toFixed(6));
      u.pos=q;u.order=[q,...P.slice(i)];return false}
    d-=seg;
  }
  u.pos=P[P.length-1].slice();u.order=null;u.exec=false;return true;
}
let last=0,lastUi=0,lastSave=0;
function tick(now){
  if(!running)return;
  if(!last){last=now;requestAnimationFrame(tick);return}
  const dh=Math.min(.25,(now-last)/1000)*rate;last=now;
  const done=simulate(dh);
  if(done.length){renderAll();flash(`${done.map(uName).join(', ')} reached ${done.length>1?'their objectives':'its objective'}.`)}
  if(now-lastUi>500){lastUi=now;showClock();if(units.some(u=>u.exec)){roster();ordersPanel();tally();roadsNearMovers()}{const s=getSel();if(s&&s.kind)panel()}if(activeB().length)battlesUi();supplyTick()}
  if(now-lastSave>2000){lastSave=now;save()}
  requestAnimationFrame(tick);
}
/* ground changes while the clock runs are redrawn (fronts rebuilt, edges tidied, territory redrawn) at most every
   GROUND_MS; paused, at once */
const GROUND_MS=1000,PUSH_STEP=400; // PUSH_STEP: metres a unit moves between cuts into enemy ground
let gPend=new Set(),gLast=0,gTimer=null;
function groundSoon(sides){
  for(const s of sides)gPend.add(s);
  const run=()=>{gTimer=null;gLast=performance.now();const s=[...gPend];gPend.clear();if(s.length)groundChanged(s)};
  const staged=()=>{const s=[...gPend];gPend.clear();if(!s.length){gTimer=null;return}gTimer=true;groundChangedStaged(s,()=>{gTimer=null;gLast=performance.now();if(gPend.size&&!running)groundSoon([])})}; // (paused meanwhile: the rest at once)
  if(!running){if(gTimer&&gTimer!==true)clearTimeout(gTimer);if(gTimer!==true)run();return}
  if(gTimer)return;const w=GROUND_MS-(performance.now()-gLast);if(w<=0)staged();else gTimer=setTimeout(staged,w);
}
/* one slice of game time: units move (not those in a battle), ground changes, contacts, combat on the hour */
function simulate(dh){
  clockH+=dh;if(nextCombatH==null||nextCombatH>clockH+1)nextCombatH=Math.floor(clockH)+1;
  startPins();
  const done=[],pushed=new Set(),busy=inBattle(),movers=[],pushers=[];
  for(const u of units){
    if(u.fr&&!u.order)delete u.fr; // (stopped: no longer straight off its front)
    if(!u.exec||!u.order||u.pin||(udrag&&udrag.u===u)||busy.has(u.id)||refueling(u))continue;
    const prev=u.pos,going=!!u.going||!!u.retreat; // a unit taking up its sector doesn't cut into the enemy's ground on the way, nor one falling back (its last step included)
    const{km,arrived}=march(u,dh,speedNow(u));if(km)wear(u,km);if(arrived){done.push(u);delete u.retreat;delete u.going}
    if(!u.retreat&&going)movers.push({u,prev});
    else if(!u.retreat){
      // cut into enemy ground every PUSH_STEP metres (and on arrival), sweeping from where it last cut
      if(!u._pp||L.latLng(u._pp).distanceTo(prev)>3*PUSH_STEP)u._pp=prev.slice();
      if(arrived||L.latLng(u._pp).distanceTo(u.pos)>=PUSH_STEP){const from=u._pp;u._pp=u.pos.slice();
        if(push(u,from)){pushed.add(other(u.side));pocketDue[u.side].push(toW(u.pos))}pushers.push({u,prev:from})}
      movers.push({u,prev});if(u.order&&u.order.length>1){const a=toW(u.pos),b=toW(u.order[1]);if(a[0]!==b[0]||a[1]!==b[1])u.face=Math.atan2(b[1]-a[1],b[0]-a[0])}}
    moveUnit(u);
  }
  for(const s of fillGaps(pushers))pushed.add(s);
  // boxes and supply links follow a unit once it has moved a whole pixel on screen
  if(!checkContacts(movers)){const B=movers.filter(m=>movedPx(m.u,'b',1)).map(m=>m.u.id);if(B.length)drawBoxes(new Set(B))}
  if(movers.length&&supConns.size){const F=movers.filter(m=>movedPx(m.u,'s',1)).map(m=>m.u);if(F.length)supFollow(F)}
  while(nextCombatH<=clockH){combatUpdate();nextCombatH+=1}
  resupply(dh,inBattle());
  const jn=joinTick();
  for(const s of consolidate())pushed.add(s);
  for(const s of pocketTick())pushed.add(s);
  if(pushed.size)groundSoon([...pushed]);
  return done.filter(u=>!jn.has(u.id));
}
$('play').onclick=()=>{setRunning(!running);save();$('bPlay').textContent=running?'Pause':'Run'};
$('rate').onchange=e=>{rate=+e.target.value;save()};
function execute(go,what,noCommit){
  if(!go.length){flash(what?`${what} has no new orders to execute.`:'No new orders to execute. Draw one with the Order tool first.');return}
  if(!noCommit)commit();
  const pins=go.filter(isPin);for(const u of pins)u.exec=true;go=go.filter(u=>!isPin(u));
  for(const u of go){if(onSector(u)){const f=feats.find(x=>x.id===u.sector.front);u.fr={...u.sector,...(f.type==='dfront'?{line:f}:{})}} // (a line of its own goes when it leaves: kept, to come back to)
    u.exec=true;u.sector=null;delete u.going;delete u.pen;delete u.penAt;delete u.broke;delete u.cutAt} // a unit moving out leaves its sector
  if(go.length)flash(`${go.length} unit${go.length>1?'s':''} moving out.`+(pins.length?` ${pins.length} opening a holding attack.`:'')+(go.some(u=>u.kind==='inf')?` Infantry marches at ${imperial?'3 mph':'5 km/h'}.`:''));
  startPins();
  renderAll();save();if(!running)setRunning(true);else showClock();
}
$('exec').onclick=()=>execute(units.filter(u=>u.order&&!u.exec));
