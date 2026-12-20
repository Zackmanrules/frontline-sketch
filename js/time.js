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
function eta(u){const h=kmLeft(u)/speedNow(u);return h<1?`${Math.round(h*60)} min to go`:`${h.toFixed(1)} h to go`}
function setRunning(on){running=on;last=0;showClock();if(on)requestAnimationFrame(tick)}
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
/* one slice of game time: units move (not those in a battle), ground changes, contacts, combat on the hour */
function simulate(dh){
  clockH+=dh;if(nextCombatH==null||nextCombatH>clockH+1)nextCombatH=Math.floor(clockH)+1;
  const done=[],pushed=new Set(),busy=inBattle(),movers=[];
  for(const u of units){
    if(!u.exec||!u.order||(udrag&&udrag.u===u)||busy.has(u.id))continue;
    const prev=u.pos;
    if(advance(u,speedNow(u)*1000*dh)){done.push(u);delete u.retreat;delete u.going}
    if(!u.retreat){if(push(u,prev)){pushed.add(other(u.side));pocketDue[u.side].push(toW(u.pos))}movers.push({u,prev});if(u.order&&u.order.length>1){const a=toW(u.pos),b=toW(u.order[1]);if(a[0]!==b[0]||a[1]!==b[1])u.face=Math.atan2(b[1]-a[1],b[0]-a[0])}}
    moveUnit(u);
  }
  for(const s of fillGaps(movers))pushed.add(s);
  if(!checkContacts(movers))drawBoxes(new Set(movers.map(m=>m.u.id)));
  if(movers.length&&supConns.size)supFollow(movers.map(m=>m.u));
  while(nextCombatH<=clockH){combatUpdate();nextCombatH+=1}
  resupply(dh,inBattle());
  for(const s of consolidate())pushed.add(s);
  for(const s of pocketTick())pushed.add(s);
  if(pushed.size)groundChanged([...pushed]);
  return done;
}
$('play').onclick=()=>{setRunning(!running);save();$('bPlay').textContent=running?'Pause':'Run'};
$('rate').onchange=e=>{rate=+e.target.value;save()};
function execute(go,what){
  if(!go.length){flash(what?`${what} has no new orders to execute.`:'No new orders to execute. Draw one with the Order tool first.');return}
  commit();
  for(const u of go){u.exec=true;u.sector=null;delete u.going;delete u.pen;delete u.penAt;delete u.broke;delete u.cutAt} // a unit moving out leaves its sector
  flash(`${go.length} unit${go.length>1?'s':''} moving out.`+(go.some(u=>u.kind==='inf')?` Infantry marches at ${imperial?'5 mph':'8 km/h'}.`:''));
  renderAll();save();if(!running)setRunning(true);else showClock();
}
$('exec').onclick=()=>execute(units.filter(u=>u.order&&!u.exec));
