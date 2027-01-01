const KEY='frontline.v1';
const COL={blue:'#2f6fd6',red:'#d23b2f'},TINT={blue:'#bcd4f6',red:'#f6c0ba'},DARK={blue:'#173f80',red:'#7e1a12'};
const ico=d=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const TOOLS=[
  {id:'pan',name:'Move',key:'V',icon:'<path d="M5 3l14 8-6 2-2 6z"/>',hint:'Drag units to move them (onto a front, or the edge of taken ground, to hold it), and supply depots. Drag an arrow or zone to bend it (Shift = tight bend; fronts bend with the Frontline tool); drag an arrow\u2019s end to extend it. D toggles the dark map. Drag empty ground, or middle-drag anywhere, to pan.'},
  {id:'unit',name:'Unit',key:'U',icon:'<rect x="3" y="6" width="18" height="12"/><path d="M3 6l18 12M21 6L3 18"/>',hint:'Click empty ground to place a unit (type and size above). Drag a unit to move it.'},
  {id:'order',name:'Order',key:'O',icon:'<rect x="2" y="14" width="7" height="6"/><path d="M9 16c5-1 8-5 10-10"/><path d="M15 5l4 1 1 4"/>',hint:'Drag from a unit to where it should go. Shift-drag from a unit on a front to an enemy sector for a holding attack. Drag an order\u2019s end to move or extend it. Right-drag from a unit works in any tool. Click an order group first and the orders you draw join it.'},
  {id:'front',name:'Frontline',key:'F',icon:'<path d="M3 17c4-8 8 2 18-8"/><path d="M7 12l-2-3M12 12l-1-4M17 10l-2-3"/>',hint:'A front is the edge of a side\u2019s ground. Drag a front to bend it (the ground between changes hands). Draw a loop to add ground for the side below, or inside its ground to cut some away. Right-click a front to split it.'},
  {id:'arrow',name:'Arrow',key:'A',icon:'<path d="M4 19C8 9 13 7 19 6"/><path d="M14 4l5 2-3 5"/>',hint:'Hold and drag to draw a free arrow. It points where you finish.'},
  {id:'zone',name:'Zone',key:'Z',icon:'<path d="M5 7l7-4 8 5-2 10-11 2z"/>',hint:'Draw a loop to mark ground a side controls.'},
  {id:'measure',name:'Measure',key:'M',icon:'<path d="M3 16L16 3l5 5L8 21z"/><path d="M7 12l2 2M10 9l2 2M13 6l2 2"/>',hint:'Click to measure a path, point by point (drag to pan). Double-click or Enter finishes; Backspace removes the last point; Esc clears.'},
  {id:'height',name:'Height',key:'H',icon:'<path d="M2 20l7-12 4 6 3-4 6 10z"/>',hint:'Hover for the ground height under the mouse. Click to pin a reading; from the second pin on, the slope from the last one shows too. Backspace removes a pin, Esc clears.'},
  {id:'erase',name:'Erase',key:'E',icon:'<path d="M20 20H8l-5-5 10-10 8 8-6 7"/>',hint:'Click a drawing or unit to delete it.'}
];
// road-march speed off the line, km/h
const SPEED={inf:5,mech:16,arm:16};
// off friendly ground (no-man's land or enemy territory) units slow down: armour and mechanised, feeling their way
// off the roads, to 9 km/h; infantry to 0.75x
const ENEMY_F={inf:.75,mech:.5625,arm:.5625};
const friendlyAt=u=>!TH||holds(u.side,toW(u.pos));
/* fuel: armoured and mechanized brigades have a tank, b.fuel in %, that lasts BAL.fuelKm of driving; attacking uses some
   too, defending none. Stopped, out of battle and linked to supply it fills in REFUEL_H hours. A unit that runs dry on the
   move halts to fill up if it can (u.refuel); if not it crawls on at DRY_SPEED. Dry, attack and breakthrough are cut to
   DRY_ATK; defense, supply and organisation aren't touched. */
const FUELED={mech:1,arm:1},REFUEL_H=12,DRY_SPEED=.25,DRY_ATK=.5;
// the emptier the tank the slower: full speed when full, half at half a tank, DRY_SPEED when dry
const fuelF=f=>f>=50?f/100:DRY_SPEED+(.5-DRY_SPEED)*f/50;
const dry=b=>!!FUELED[b.kind]&&b.fuel<=0;
const fuelBs=u=>(u.brigs||[]).filter(b=>FUELED[b.kind]);
const scenFuel=id=>id==='normandy'||id==='barbarossa'?90:150; // range on a full tank, km: shorter in the 1940s
// what a brigade makes in the open: infantry short of supply is slower (BAL.supSlow % at none), tanks slow as their fuel runs down (not in a retreat)
const brigSpeed=(u,b,home)=>SPEED[b.kind]*groundSpeed(u)*(home?1:ENEMY_F[b.kind])*(FUELED[b.kind]?u.retreat?1:fuelF(b.fuel):1-BAL.supSlow/100*(1-Math.min(1,b.sup/bT(b).sup)));
// a unit moves at the pace of its slowest brigade; retreating: 15% faster
const speedNow=u=>{const home=friendlyAt(u),B=u.brigs||[];return(B.length?Math.min(...B.map(b=>brigSpeed(u,b,home))):SPEED[u.kind]*groundSpeed(u)*(home?1:ENEMY_F[u.kind]))*(u.retreat?1.15:1)*roadF(u)};
// driving km kilometres: fuel, and a little supply for everyone
function wear(u,km){for(const b of u.brigs||[]){if(FUELED[b.kind])b.fuel=Math.max(0,b.fuel-km*100/BAL.fuelKm);b.sup=Math.max(0,b.sup-km*BAL.supMove/1e4*bT(b).sup)}}
// on a road: motorways and highways 1.5x, rural highways and main roads 1.25x (the road within 40 m of the unit;
// worked out again every 50 m or so it moves)
const ROAD_F=[1.5,1.5,1.25,1.25],roadAt=new WeakMap();
function roadsNearMovers(){
  roadIndex().then(()=>{for(const u of units)if(u.exec)for(const k of tilesIn('d',u.pos[1]-.2,u.pos[0]-.2,u.pos[1]+.2,u.pos[0]+.2))loadTile('d',k).catch(()=>{})}).catch(()=>{});
}
function roadF(u){
  if(!RG.E.length)return 1;
  const c=roadAt.get(u);if(c&&Math.abs(c.lat-u.pos[0])<.0004&&Math.abs(c.lon-u.pos[1])<.0005)return c.f;
  let f=1,cl=null;for(const r of nearRoads(u.pos[1],u.pos[0],40))if(ROAD_F[RG.E[r.e].c]>f){f=ROAD_F[RG.E[r.e].c];cl=RG.E[r.e].c}
  roadAt.set(u,{lat:u.pos[0],lon:u.pos[1],f,cl});return f;
}
const KINDS={inf:'Infantry',arm:'Armor',mech:'Mech'},KIND_ADJ={inf:'infantry',arm:'armored',mech:'mechanized'};
const SIZES={X:'brigade',XX:'division',XXX:'corps'},RANK={X:1,XX:2,XXX:3};
const KIND_NAME={inf:'Infantry',arm:'Armored',mech:'Mechanized'},KIND_SHORT={inf:'Inf',arm:'Arm',mech:'Mech'};
const ord=n=>{const t=['th','st','nd','rd'],v=n%100;return n+(t[(v-20)%10]||t[v]||t[0])};
const cap=w=>w[0].toUpperCase()+w.slice(1);
// (a scenario's units can carry their own names: nm, and sh for the map label)
const uName=u=>u.nm||`${ord(u.num)} ${KIND_NAME[u.kind]} ${cap(SIZES[u.size])}`;
const uShort=u=>u.sh||`${ord(u.num)} ${KIND_SHORT[u.kind]}`;
const kids=u=>units.filter(c=>c.parent===u.id);
/* ---------- brigades: a unit's real numbers live in its brigades ----------
   A brigade unit is one brigade; a division carries three (no markers of their own, they move with it);
   a corps is a headquarters with none, commanding divisions and brigades. Values are per brigade at full establishment:
   mp manpower, sup supply, use supply used per combat update, atk attack, def defense, brk breakthrough, w front width (km),
   cw combat frontage (km): the width it fights on when manoeuvring, which sets its contact box. */
const BRIG={
  inf:{mp:3600,sup:300,use:4,atk:100,def:100,brk:10,w:6,cw:1},
  mech:{mp:3450,sup:400,use:6,atk:110,def:100,brk:25,w:6,cw:1},
  arm:{mp:2600,sup:500,use:8,atk:120,def:90,brk:40,w:6,cw:1}};
const BRIGS_PER={X:1,XX:3,XXX:0};
/* battalions attached to a brigade, on top of its own (b.bn: {art:1,...}). Each adds to the brigade's establishment:
   use supply per combat update, atk, def, brk, mp; front: extra defense while the unit holds a front; rec: supply it
   recovers an hour out of battle; inBattle: it also recovers BAL.supRec an hour in battle; box: how much further forward
   the unit's contact box reaches (once per unit); only: the kinds of brigade it can join (any, if not given). */
const BATT={
  art:{n:'Field artillery',s:'Art',use:2,atk:5,def:5,front:5,mp:200},
  eng:{n:'Engineer',s:'Eng',use:2,def:15,mp:250},
  sup:{n:'Support',s:'Spt',use:1,atk:5,def:5,mp:375,rec:3,inBattle:true},
  rec:{n:'Recon',s:'Rec',use:1,atk:5,brk:7,mp:400,box:.1,only:['mech','arm']}};
const MAX_BATT=4; // attached battalions a brigade can have
const battN=bn=>Object.values(bn||{}).reduce((t,n)=>t+n,0),battTxt=bn=>Object.keys(BATT).filter(k=>bn&&bn[k]).map(k=>`${bn[k]>1?bn[k]+' ':''}${BATT[k].s}`).join(', ');
// a valid set of battalions for a kind of brigade, or null for none
function battOk(bn,kind){const o={};let left=MAX_BATT;
  if(bn&&typeof bn==='object')for(const k in BATT){const n=Math.min(left,Math.max(0,Math.floor(+bn[k])||0));if(n&&(!BATT[k].only||BATT[k].only.includes(kind))){o[k]=n;left-=n}}
  return left<MAX_BATT?o:null}
// a brigade's full-strength numbers, with its battalions (front, rec and inBattle: what they add there)
const bStats=new Map();
function bT(b){
  if(!b.bn)return BRIG[b.kind];
  const key=b.kind+Object.keys(BATT).map(k=>b.bn[k]||0).join();let t=bStats.get(key);
  if(!t){t={...BRIG[b.kind],front:0,rec:0,inBattle:0,box:0};
    for(const k in b.bn){const B=BATT[k],n=b.bn[k];for(const s of['use','atk','def','brk','mp','front','rec'])t[s]+=(B[s]||0)*n;if(B.inBattle)t.inBattle+=n;if(B.box)t.box=Math.max(t.box,B.box)}
    bStats.set(key,t)}
  return t;
}
// change a brigade's battalions: a new one arrives at full strength, one that leaves takes its share of the men
function setBatt(b,bn){const m0=bT(b).mp;bn=battOk(bn,b.kind);if(bn)b.bn=bn;else delete b.bn;const m1=bT(b).mp;b.mp=m1>=m0?b.mp+m1-m0:Math.round(b.mp*m1/m0)}
/* brigade templates, each side its own: {id,side,kind,name,bn}. A brigade belongs to one (b.tp) and has its battalions, so
   editing a template changes every brigade in the field that uses it. Each side always has a standard one of each kind
   (id 'blue-inf' and so on), which can be edited but not deleted. b.bn is the brigade's own copy of its template's. */
let templates=[],tplSel={blue:{},red:{}}; // tplSel: the one new brigades get, by side and kind
const tplStd=(side,kind)=>({id:side+'-'+kind,side,kind,name:`Standard ${KIND_NAME[kind].toLowerCase()}`,bn:null});
const isStd=t=>t.id===t.side+'-'+t.kind;
const tplBy=id=>templates.find(t=>t.id===id);
const tplNow=(side,kind)=>{const t=tplBy(tplSel[side][kind]);return t&&t.side===side&&t.kind===kind?t:tplBy(side+'-'+kind)};
// take over a saved list, dropping anything invalid; the standard ones are always there
function setTemplates(list){
  templates=['blue','red'].flatMap(s=>Object.keys(BRIG).map(k=>tplStd(s,k)));
  for(const t of Array.isArray(list)?list:[]){if(!t||typeof t.id!=='string'||!BRIG[t.kind]||!tplSel[t.side])continue;
    const o={id:t.id,side:t.side,kind:t.kind,name:String(t.name||'Template').slice(0,40),bn:battOk(t.bn,t.kind)},old=tplBy(o.id);
    if(!old)templates.push(o);else if(isStd(old)&&isStd(o))Object.assign(old,o)}
}
setTemplates();
// a side's template with exactly these battalions, made if there is none
function tplFor(side,kind,bn,name){
  bn=battOk(bn,kind);const k=JSON.stringify(bn),t=templates.find(t=>t.side===side&&t.kind===kind&&JSON.stringify(t.bn)===k);if(t)return t;
  const n={id:newId(),side,kind,name:(name||`${KIND_NAME[kind]} + ${battTxt(bn)||'none'}`).slice(0,40),bn};templates.push(n);return n;
}
const setTpl=(b,t)=>{b.tp=t.id;setBatt(b,t.bn)};
// combat balance, tunable in the battle panel: losses (% of engaged men per update at even odds), organisation drain
// per update at even odds, defense bonus holding a front (%), organisation a side breaks at, recovery per update out of battle, contact (km)
const BAL={loss:.6,org:8,frontDef:15,breakOrg:10,rec:3,contact:1.5,hold:35,holdOrg:5,supRec:2,fuelKm:150,fuelAtk:2,supMove:15,supSlow:25,supIdle:67,trapMin:5,trapMax:8,trapSup:10,trapStr:50,lostMin:3,lostMax:5,lostSup:5,riverSpd:-90,riverWait:1,riverWait2:.5,bridgeSpd:-50,
  // ground under a unit: % on its speed, defense, attack, breakthrough; supply a brigade uses on top, in and out of battle
  forestSpd:-25,forestDef:5,forestAtk:-5,forestBrk:-10,forestUse:0,forestIdle:0,marshSpd:-50,marshDef:-5,marshAtk:-10,marshBrk:-15,marshUse:3,marshIdle:1,
  hillSpd:-25,hillDef:10,hillAtk:-5,hillBrk:-15,hillUse:0,hillIdle:0,highM:10}; // highM: metres an attacker has to stand higher
const STR_MP=.65,STR_SUP=.35; // strength: manpower and supply, weighted
// (without a template it is a plain one, for normalize to place)
const newBrig=(kind,i,t)=>{const b={id:newId(),kind,i,mp:BRIG[kind].mp,sup:BRIG[kind].sup,org:100,...(FUELED[kind]?{fuel:100}:{})};if(t)setTpl(b,t);return b};
const brigStr=b=>STR_MP*b.mp/bT(b).mp+STR_SUP*b.sup/bT(b).sup;
// below 65% strength a brigade covers less front, down to half its width at 30%
const widthF=st=>st>=.65?1:st<=.3?.5:.5+.5*(st-.3)/.35;
// the brigades a unit's numbers come from: its own, or for a headquarters everything it commands
const brigsOf=u=>RANK[u.size]>1&&!(u.brigs||[]).length?kids(u).flatMap(brigsOf):(u.brigs||[]);
function agg(u){
  const B=brigsOf(u),o={n:B.length,mp:0,mpM:0,sup:0,supM:0,use:0,org:0,str:0,atk:0,def:0,brk:0,atkB:0,brkB:0,fuel:0,fuelM:0,w:0,ws:[]};
  o.onFront=!!(u.sector&&!u.going&&feats.some(f=>f.id===u.sector.front));
  if(!B.length)return o;
  for(const b of B){const t=bT(b),st=brigStr(b),wb=t.w*widthF(st);
    o.mp+=b.mp;o.mpM+=t.mp;o.sup+=b.sup;o.supM+=t.sup;o.use+=t.use;o.org+=b.org*t.mp;o.str+=st*t.mp;
    const p=dry(b)?DRY_ATK:1;if(FUELED[b.kind]){o.fuel+=b.fuel*t.mp;o.fuelM+=t.mp}
    o.atkB+=t.atk*t.mp;o.brkB+=t.brk*t.mp;o.atk+=t.atk*p*t.mp;o.def+=(t.def+(o.onFront&&t.front||0))*t.mp;o.brk+=t.brk*p*t.mp;o.w+=wb;o.ws.push([b,wb,st])}
  o.fuel=o.fuelM?o.fuel/o.fuelM:null; // (null: nothing that needs any)
  for(const k of['org','str','atk','def','brk','atkB','brkB'])o[k]/=o.mpM; // weighted by establishment
  const own=(u.brigs||[]).length>0;o.gA=own?groundF(u,'Atk'):1;o.gB=own?groundF(u,'Brk'):1;o.gD=own?groundF(u,'Def'):1; // the ground it stands on
  o.atkE=o.atk*o.str*o.gA;o.brkE=o.brk*o.str*o.gB;o.defE=o.def*o.str*(o.onFront?1+BAL.frontDef/100:1)*o.gD;
  return o;
}
// front a unit can hold, km; a headquarters with nothing under it still takes a token stretch
const frontageKm=u=>{const w=agg(u).w;return w?Math.round(w*10)/10:2};
const attackKm=u=>Math.round(frontageKm(u)*5)/10; // an attack goes in on half its front width
const frontName=f=>f.name||'Front';
const byId=id=>units.find(u=>u.id===id);
const uSort=(a,b)=>RANK[b.size]-RANK[a.size]||Object.keys(KINDS).indexOf(a.kind)-Object.keys(KINDS).indexOf(b.kind)||a.num-b.num;
// saves from before the establishments were cut (mpV 2): each brigade keeps its share of its men. Call before normalize.
const MP_OLD={inf:4400,mech:3800,arm:3000,art:400,eng:500,sup:750,rec:800};
function oldMen(list){for(const u of list)for(const b of Array.isArray(u.brigs)?u.brigs:[]){if(!b||!MP_OLD[b.kind])continue;const bn=battOk(b.bn,b.kind);
  b.mp=b.mp/Object.entries(bn||{}).reduce((t,[k,n])=>t+MP_OLD[k]*n,MP_OLD[b.kind])*bT({kind:b.kind,bn}).mp}
  return list}
/* make any loaded units valid: no battalions, a number in placement order, a parent that can command them */
// mountain troops: may stand and move in mountains (u.mtn). By name in the scenarios: those called that, and the others that
// start in the Carpathians
const MTN_NM=/\bMountain\b|^Hungarian Rapid Corps$|^[12]\w+ Hungarian Motorized Brigade$|^8th Hungarian Border Brigade$|^13th Rifle Corps$/;
function normalize(list){
  for(const u of list){if(!SIZES[u.size])u.size='X';if(!KINDS[u.kind])u.kind='inf';if(!Number.isInteger(u.num))u.num=0;u.parent=typeof u.parent==='string'?u.parent:null;delete u.name;for(const k of['nm','sh','grp'])if(typeof u[k]!=='string'||!u[k])delete u[k];else u[k]=u[k].slice(0,80)}
  for(const u of list)if(!u.num)u.num=list.filter(x=>x!==u&&x.side===u.side&&x.kind===u.kind&&x.size===u.size).reduce((m,x)=>Math.max(m,x.num),0)+1;
  for(const u of list){if(typeof u.face!=='number'||!isFinite(u.face))delete u.face;u.exec=!!(u.exec&&u.order);if(typeof u.pin!=='string'||!u.order)delete u.pin;const sc=u.sector;if(!(sc&&typeof sc.front==='string'&&Array.isArray(sc.a)&&Array.isArray(sc.b)))u.sector=null}
  for(const u of list){const j=u.join;if(j&&!(typeof j.d==='string'&&Array.isArray(j.end)&&typeof j.t==='number'&&u.size==='X'))delete u.join}
  for(const u of list){const p=list.find(x=>x.id===u.parent);if(!p||p.side!==u.side||RANK[p.size]<=RANK[u.size])u.parent=null}
  for(const u of list)if(u.mtn===undefined?MTN_NM.test(u.nm||''):u.mtn===true)u.mtn=true;else delete u.mtn;
  // brigades: units from before brigades get a full set; loaded ones are kept within bounds
  for(const u of list){delete u.stats;
    if(!Array.isArray(u.brigs))u.brigs=Array.from({length:BRIGS_PER[u.size]},(_,i)=>newBrig(u.kind,i+1));
    u.brigs=u.brigs.filter(b=>b&&typeof b==='object').map((b,i)=>{const kd=BRIG[b.kind]?b.kind:u.kind,tp0=tplBy(b.tp),tp=tp0&&tp0.side===u.side&&tp0.kind===kd?tp0:tplFor(u.side,kd,b.bn),bn=tp.bn,t=bT({kind:kd,bn}),n=(v,m)=>Math.max(0,Math.min(m,Math.round(+v)||0));
      return{id:typeof b.id==='string'?b.id:newId(),kind:kd,i:Number.isInteger(b.i)?b.i:i+1,mp:n(b.mp,t.mp),sup:n(b.sup,t.sup),org:n(b.org,100),...(FUELED[kd]?{fuel:typeof b.fuel==='number'&&b.fuel>=0?Math.min(100,b.fuel):100}:{}),tp:tp.id,...(bn?{bn:{...bn}}:{})}})}
  return list;
}
const PLACES=[
  ['Ardennes, Belgium',50.15,5.75,9],['Tennessee\u2013Kentucky line',36.6,-86.5,8],['Normandy coast, France',49.3,-0.6,9],['Golan Heights',33.0,35.75,10],
  ['Korean DMZ',38.15,127.2,9],['Alps, Switzerland',46.55,8.2,9],['Kursk region, Russia',51.7,36.2,8],
  ['Sinai Peninsula',29.8,33.6,7],['Gettysburg, USA',39.82,-77.23,12],['Falkland Islands',-51.7,-59.0,8]
];

const map=L.map('map',{zoomControl:false,maxZoom:17,boxZoom:false,fadeAnimation:false,renderer:L.svg({padding:1.5})}).setView([50.15,5.75],9);
L.control.zoom({position:'bottomright'}).addTo(map);
/* debug: the current zoom level, bottom right */
/* build number: goes up with every published change, so it's clear when a refresh has picked one up */
const BUILD=148;
{const z=()=>document.getElementById('dbgZoom').textContent='Zoom '+(+map.getZoom().toFixed(2))+' \u00b7 build '+BUILD;map.on('zoom zoomend',z);setTimeout(z)}
{const t=()=>document.body.style.setProperty('--topoTint',Math.min(.5,Math.max(.22,.5-(map.getZoom()-6)*.08)).toFixed(2));map.on('zoomend',t);t()}
map.createPane('grayzone').style.zIndex=350; // under the lines and units
// captured ground: shapes are solid, the pane itself is see-through, so overlapping gains don't stack darker
{const gp=map.createPane('ground');gp.style.zIndex=345;gp.style.pointerEvents='none'}
{const gp=map.createPane('gains');gp.style.zIndex=355;gp.style.pointerEvents='none'}
map.createPane('boxes').style.zIndex=358;map.getPane('boxes').style.pointerEvents='none';
const boxRenderer=L.canvas({pane:'boxes',padding:.3}),boxLayer=L.layerGroup().addTo(map),boxShown=new Map();
let contacts=[],touching=new Set(),boxNow=new Map();
const gzRenderer=L.svg({pane:'grayzone',padding:1.5}),gzLayer=L.layerGroup().addTo(map);
const SCENARIOS=[{name:"Normandy, 24 July 1944 (eve of Operation Cobra)",start:"1944-07-24T06:00",view:[49.17,-0.9,10],data:"normandy",units:[]},
  {name:"United States today: the South secedes, Virginia stays",start:"2026-06-01T06:00",view:[36.2,-86.5,6],data:"us",units:[],
   depots:[{side:"blue",name:"Richmond",pos:[37.5407,-77.436]},{side:"red",name:"Charlotte",pos:[35.2271,-80.8431]}]},
  {name:"Barbarossa, 22 June 1941",start:"1941-06-22T03:00",view:[51.6,24.5,6],data:"barbarossa",units:[]},
  {name:"Barbarossa with opening orders, 22 June 1941",start:"1941-06-22T03:00",view:[52.3,24.5,7],data:"barbarossa",units:[],orders:true}]; // its units and depots come with its data
// scenario ground is loaded only when it's needed (the US one is about 2 MB)
const DEFAULT_SCEN='us';
// (fetched with the build number, like the scripts, so a browser never pairs new code with an old copy)
const SCEN_FILES={normandy:'scenarios/normandy.js',us:'scenarios/us.js',barbarossa:'scenarios/barbarossa.js'};
function ensureData(id){
  if(window.SCENARIO_DATA&&SCENARIO_DATA[id])return Promise.resolve();
  if(!SCEN_FILES[id])return Promise.reject(new Error('unknown scenario '+id));
  return new Promise((ok,no)=>{const s=document.createElement('script');s.src=SCEN_FILES[id]+'?v='+BUILD;s.onload=()=>SCENARIO_DATA[id]?ok():no(new Error('no data'));s.onerror=()=>no(new Error('could not load '+id));document.head.appendChild(s)});
}
/* OpenTopoMap without its wetlands, which it draws nearly everywhere: rows of dashes, one pixel high and pure blue, over a
   pale lavender. Each tile is cleaned as it loads; relief, contours, water, roads and buildings stay as they are. */
function dryTile(D,S){
  const N=S*S,mark=new Uint8Array(N),blue=i=>D[i]<48&&D[i+1]<54&&D[i+2]>225,bluish=i=>D[i]<80&&D[i+2]-D[i]>120;
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){
    if(!blue((y*S+x)*4))continue;let e=x;while(e+1<S&&blue((y*S+e+1)*4))e++;
    // a dash: a level run with nothing blue along most of it above or below (a river or a letter has some)
    let n=0;for(let k=x;k<=e;k++)if(y&&bluish(((y-1)*S+k)*4)||y<S-1&&bluish(((y+1)*S+k)*4))n++;
    if(e-x<3)for(const k of[x-1,e+1])if(k>=0&&k<S&&(y&&bluish(((y-1)*S+k)*4)||y<S-1&&bluish(((y+1)*S+k)*4)))n=9; // a short one has to stand alone
    if(n<=(e-x+1)*.4)for(let k=x;k<=e;k++)mark[y*S+k]=1;
    x=e}
  // its ends fade out over a pixel: those go too
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){const o=y*S+x;if(mark[o]!==1)continue;
    if(x&&!mark[o-1]&&D[o*4-2]-D[o*4-4]>25)mark[o-1]=2;if(x<S-1&&!mark[o+1]&&D[o*4+6]-D[o*4+4]>25)mark[o+1]=2}
  for(let o=0;o<N;o++){if(!mark[o])continue;const up=o>=S&&!mark[o-S]?o-S:-1,dn=o<N-S&&!mark[o+S]?o+S:-1,a=up<0?dn:up,b=dn<0?up:dn;if(a<0)continue;
    for(let k=0;k<3;k++)D[o*4+k]=(D[a*4+k]+D[b*4+k])>>1}
  for(let i=0;i<N*4;i+=4){const r=D[i],g=D[i+1],b=D[i+2];if(r>165&&b-r>5&&b-r<42&&g>=r-2&&g-r<17&&b-g>3)D[i]=D[i+1]=D[i+2]=b-3}
}
/* under the terrain overlay the map gives up its own land colours, so the only green is the overlay's: zoomed out it is
   coloured by height, darker the lower, which goes to one even grey with just the relief left in it; close in, only its
   woods are green. Water, roads and labels keep their colours. */
function plainTile(D,S,z){
  const N=S*S,B=16,M=S/B,sum=new Float32Array(M*M),cnt=new Float32Array(M*M),land=new Uint8Array(N),far=z<=10;
  for(let o=0;o<N;o++){const i=o*4,r=D[i],g=D[i+1],b=D[i+2];
    if(b>g+2&&b>r||b>r+25||r>205&&r-b>147&&g<r+4||Math.max(r,g,b)-Math.min(r,g,b)<14)continue; // water; roads; greys
    if(!far&&!(g>r&&g>b+8))continue;
    land[o]=1;const c=(o/S/B|0)*M+((o%S)/B|0);sum[c]+=.3*r+.59*g+.11*b;cnt[c]++}
  if(!far){for(let o=0;o<N;o++)if(land[o]){const i=o*4;D[i]=D[i+1]=D[i+2]=(.3*D[i]+.59*D[i+1]+.11*D[i+2])*1.07}return}
  // how bright the land is round about, smoothed: dividing by it takes out the height colouring and leaves the relief
  const m=new Float32Array(M*M);
  for(let y=0;y<M;y++)for(let x=0;x<M;x++){let s=0,n=0;for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++){const a=y+j,c=x+k;if(a<0||c<0||a>=M||c>=M)continue;s+=sum[a*M+c];n+=cnt[a*M+c]}m[y*M+x]=n>20?s/n:0}
  let all=0,q=0;for(const v of m)if(v){all+=v;q++}if(!q)return;for(let i=0;i<m.length;i++)if(!m[i])m[i]=all/q;
  for(let y=0;y<S;y++){const fy=Math.max(0,Math.min(M-1.001,(y+.5)/B-.5)),j=fy|0,v=fy-j;
    for(let x=0;x<S;x++){const o=y*S+x;if(!land[o])continue;const fx=Math.max(0,Math.min(M-1.001,(x+.5)/B-.5)),k=fx|0,u=fx-k,c=j*M+k,i=o*4;
      const near=(m[c]*(1-u)+m[c+1]*u)*(1-v)+(m[c+M]*(1-u)+m[c+M+1]*u)*v;D[i]=D[i+1]=D[i+2]=222*(.3*D[i]+.59*D[i+1]+.11*D[i+2])/near}}
}
let terrOn=false; // the terrain overlay (js/terrain.js)
const DryTopo=L.TileLayer.extend({createTile(c,done){
  const el=document.createElement('canvas'),S=256,im=new Image();el.width=el.height=S;el.setAttribute('role','presentation');im.crossOrigin='anonymous';
  im.onload=()=>{const g=el.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0,S,S);
    try{const d=g.getImageData(0,0,S,S);dryTile(d.data,S);if(terrOn)plainTile(d.data,S,c.z);g.putImageData(d,0,0)}catch(e){} // (can't be read: shown as it is)
    el.complete=true;done(null,el)}; // (complete: Leaflet drops tiles that aren't when zooming)
  im.onerror=()=>done(new Error('tile'),el);im.src=this.getTileUrl(c);return el}});
const BASES={
  map:['Map',L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,keepBuffer:4,attribution:'Map &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'})],
  sat:['Satellite',L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,keepBuffer:4,attribution:'Imagery &copy; Esri, Maxar, Earthstar Geographics'})],
  topo:['Terrain',new DryTopo('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{subdomains:'abc',maxZoom:17,keepBuffer:4,attribution:'&copy; OpenStreetMap contributors, SRTM | &copy; OpenTopoMap (CC-BY-SA), wetlands left out'})]
};

// units shown: miles (mph, square miles, feet) or kilometres; everything is kept in metric underneath
let imperial=false;
const KM_MI=1.609344,dk=(km,dp=1)=>(imperial?km/KM_MI:km).toFixed(dp),DU=()=>imperial?'mi':'km',dkm=(km,dp=1)=>`${dk(km,dp)} ${DU()}`,
  dArea=km2=>`${Math.round(imperial?km2/2.589988:km2).toLocaleString()} ${imperial?'mi²':'km²'}`;
let clockH=0,epoch=null,running=false,rate=.1667,gains={blue:[],red:[]};
let feats=[],units=[],tool='pan',side='blue',selId=null,base='map',kind='inf',size='XX',dark=true,optJoin=true,optJump=false,optBoxes=true,optSupHov=true,optSupBr=false,MAX_SLOPE=30,shadeOn=true;
const past=[],future=[];
let ogroups=[],activeOg=null,odrag=null; // order groups; the one orders are drawn into; the unit being dragged into one
const groups=new Map(),ugroups=new Map();
const $=id=>document.getElementById(id);
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let idSeq=0; // (counted, so a scenario making thousands at once never makes the same one twice)
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5)+(idSeq++).toString(36);
const sideName=s=>s==='blue'?'Blue':'Red';

/* ---------- persistence & history ---------- */
const userFeats=()=>feats.filter(f=>f.type!=='front');
const snap=()=>JSON.stringify({theater:theaterId,epoch,feats:userFeats(),units,clockH,gains,terr,marks,claims,ogroups,battles,rng,nextCombatH,contacts,touching:[...touching],depots,templates,fuelKm:BAL.fuelKm});
let saveWarned=false,holdSave=false; // holdSave: a save we couldn't restore is kept until the next real change
const saveObj=()=>({ground:2,terrTV:{forest:TV.forest,slope:TV.hill,mount:TV.mount},mpV:2,theater:theaterId,terrD:terrDiff(),marks,claims,ogroups,catchup:CATCHUP_H,catchupOn:CATCHUP_ON,standoff:STANDOFF_KM,breakMi:BREAK_MI,maxSlope:MAX_SLOPE,battles,rng,nextCombatH,bal:BAL,feats:userFeats(),units,side,base,baseV:2,sizeV:2,dark,optJoin,omode,mmode,fmode,roadsOn,terrOn,supplyOn,depots,imperial,unitsV:2,optJump,optBoxes,optSupHov,optSupBr,templates,tplSel,shadeOn,contacts:contacts.slice(-300),touching:[...touching],kind,size,clockH,epoch,rate,rateV:2,gains,view:[map.getCenter().lat,map.getCenter().lng,map.getZoom()]});
const save=()=>{if(holdSave)return;try{localStorage.setItem(KEY,JSON.stringify(saveObj()))}catch(e){if(!saveWarned){saveWarned=true;flash('Could not save: the browser refused ('+e.name+'). Use Save / load to keep a copy.')}}};
const commit=()=>{holdSave=false;past.push(snap());if(past.length>80)past.shift();future.length=0};
const restore=s=>{const d=JSON.parse(s);templates=d.templates;if(d.fuelKm&&d.fuelKm!==BAL.fuelKm){BAL.fuelKm=d.fuelKm;balShow()}if(d.theater&&d.theater!==theaterId&&SCENARIO_DATA[d.theater]){useTheater(d.theater);epoch=d.epoch??null;supRes={blue:null,red:null};supSig='';supSeq++} // (undoing a scenario load: back to that map)
  feats=d.feats;units=d.units;if(typeof d.clockH==='number')clockH=d.clockH;gains=normGains(d.gains);terr=d.terr;markAllMod(theaterId);marks=d.marks;claims=d.claims;ogroups=d.ogroups||[];battles=d.battles||[];contacts=d.contacts||[];touching=new Set(d.touching||[]);if(typeof d.rng==='number')rng=d.rng;nextCombatH=d.nextCombatH??null;if(Array.isArray(d.depots)){depots=d.depots;drawDepots()}if(!ogroups.some(g=>g.id===activeOg))activeOg=null;resetGround();battlesUi();showClock();if(!getSel())selId=null;renderAll();save()};
const getSel=()=>feats.find(f=>f.id===selId)||units.find(u=>u.id===selId);

/* ---------- geometry ---------- */
const lp=ll=>map.latLngToLayerPoint(ll);
const ll=p=>map.layerPointToLatLng(p);
const toLL=p=>{const q=ll(p);return[+q.lat.toFixed(5),+q.lng.toFixed(5)]};
function chaikin(pts,closed,n=2){
  for(let k=0;k<n;k++){
    const out=[],m=pts.length;
    if(!closed)out.push(pts[0]);
    for(let i=0;i<(closed?m:m-1);i++){
      const a=pts[i],b=pts[(i+1)%m];
      out.push(L.point(a.x*.75+b.x*.25,a.y*.75+b.y*.25),L.point(a.x*.25+b.x*.75,a.y*.25+b.y*.75));
    }
    if(!closed)out.push(pts[m-1]);
    pts=out;
  }
  return pts;
}
const pathKm=(pts,closed)=>{let d=0;for(let i=1;i<pts.length;i++)d+=map.distance(pts[i-1],pts[i]);if(closed)d+=map.distance(pts[pts.length-1],pts[0]);return d/1000};
const lengthKm=f=>pathKm(f.pts,f.type==='zone');
function areaKm2(f){
  const R=6371,lat0=f.pts[0][0]*Math.PI/180;let a=0;
  const xy=f.pts.map(([la,lo])=>[lo*Math.PI/180*R*Math.cos(lat0),la*Math.PI/180*R]);
  for(let i=0;i<xy.length;i++){const[p,q]=[xy[i],xy[(i+1)%xy.length]];a+=p[0]*q[1]-q[0]*p[1]}
  return Math.abs(a/2);
}
/* walk a polyline in screen space, calling cb(point, unitDir) every `step` px */
function walk(pts,step,start,cb){
  let carry=start;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(!len)continue;
    let t=carry;while(t<=len){cb(L.point(a.x+dx*t/len,a.y+dy*t/len),[dx/len,dy/len]);t+=step}
    carry=t-len;
  }
}
function resample(pts,step,closed){
  const P=closed?pts.concat([pts[0]]):pts,out=[P[0]];
  walk(P,step,step,p=>out.push(p));
  if(closed){if(out.length>2&&out[out.length-1].distanceTo(out[0])<step*.5)out.pop()}
  else{if(out.length>1&&out[out.length-1].distanceTo(P[P.length-1])<step*.5)out.pop();out.push(P[P.length-1])} // keep the exact end point
  return out;
}
const arcs=pts=>{const a=[0];for(let i=1;i<pts.length;i++)a.push(a[i-1]+pts[i].distanceTo(pts[i-1]));return a};
const falloff=(a,R)=>a<R?.5+.5*Math.cos(Math.PI*a/R):0;

