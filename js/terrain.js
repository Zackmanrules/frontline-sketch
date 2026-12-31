/* ---------- terrain overlay: heavy forest, hills and marsh ----------
   Drawn from terrain/<lon>_<lat>.png (3 x 3 degrees, 250 x 250 cells of about 1.3 km; made by tools/terrain/build.py):
   red is the share of a cell under trees, green the share that is marsh, blue its average slope (% x 4). Each kind
   shows where its value, smoothed between cells, is over a threshold. What it shows is what battles and movement use (groundAt, below). */
const TV={forest:.72,hill:8,mount:20,marsh:.6}; // share under trees; average slope, %; share marsh
const TV0={...TV}; // the starting values; the forest and hill ones have sliders in the testing options
const TV_COL={forest:[34,148,66],marsh:[38,186,200]};
const TV_LINES={light:{hill:[158,74,8],mount:[142,26,18]},dark:{hill:[255,170,64],mount:[255,112,78]}},tvLine=()=>TV_LINES[dark?'dark':'light']; // to stand out from the green on either map
const TV_N=250,TV_ATTR='Land cover: &copy; ESA WorldCover 2021, OpenStreetMap via Overture';
let terrShown=false,tvHave=null;const tvTiles=new Map(),tvIndex=()=>tvHave||(tvHave=fetch('terrain/index.json?v='+BUILD).then(r=>r.json()).then(a=>new Set(a),()=>{tvHave=null;return new Set()}));
function tvTile(lon,lat){
  const k=lon+'_'+lat;let t=tvTiles.get(k);if(t)return t;
  t={d:null};tvTiles.set(k,t);
  t.p=tvIndex().then(have=>new Promise(ok=>{if(!have.has(k)){t.done=have.size>0;ok(t);return}const im=new Image();im.onerror=()=>{tvTiles.delete(k);ok(t)}; // (no file: open sea, or outside the scenarios)
    im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=TV_N;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);t.d=g.getImageData(0,0,TV_N,TV_N).data;ok(t)};
    im.fetchPriority='high';im.src=`terrain/${k}.png?v=${BUILD}`}));
  return t;
}
// the values round a tile's corner cells are looked up often: cell (x east, y south) counted from 180 W, 90 N
const tvAt=(x,y)=>{const a=Math.floor(x/TV_N),b=Math.floor(y/TV_N),t=tvTiles.get((a*3-180)+'_'+(87-b*3));return t&&t.d?[t.d,((y-b*TV_N)*TV_N+x-a*TV_N)*4]:null};
// tiles are painted a few at a time, about 8 ms a frame, so a pan or zoom doesn't stutter: the ones in view first, and
// ones already off the map (left behind by a jump or zoom) not at all
const tvJobs=[];let tvBusy=false;
function tvNext(){
  const T=terrLayer._tiles||{},z=terrLayer._tileZoom;let spare=-1;
  for(let i=0;i<tvJobs.length;i++){const j=tvJobs[i],t=T[j.k];if(!terrOn||!t||t.el!==j.el){tvJobs.splice(i--,1);continue}
    if(j.z===z&&t.current)return tvJobs.splice(i,1)[0];if(spare<0)spare=i}
  return spare<0?null:tvJobs.splice(spare,1)[0];
}
function tvRun(){const t=performance.now();let j;while(performance.now()-t<8&&(j=tvNext()))j.run();tvBusy=tvJobs.length>0;if(tvBusy)setTimeout(tvRun,document.hidden?0:12)}
const TerrainLayer=L.GridLayer.extend({
  createTile(c,done){
    const el=document.createElement('canvas'),S=128,n=2**c.z;el.width=el.height=S*2;el.className='tv'; // (worked out at half resolution: the shapes are soft anyway)
    const lon=x=>(c.x+x/S)/n*360-180,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*(c.y+y/S)/n)))/D2M;
    const cx=x=>(lon(x)+180)/3*TV_N-.5,cy=y=>(90-lat(y))/3*TV_N-.5,need=[];
    for(let a=Math.floor(cx(0)/TV_N);a<=Math.floor((cx(S)+1)/TV_N);a++)for(let b=Math.floor(cy(0)/TV_N);b<=Math.floor((cy(S)+1)/TV_N);b++)need.push(tvTile(a*3-180,87-b*3).p);
    el.again=()=>{try{this.paint(el,S,cx,cy)}catch(e){console.error(e)}};
    Promise.all(need).then(()=>{tvJobs.push({el,z:c.z,k:this._tileCoordsToKey(c),run:()=>{el.again();done(null,el)}});if(!tvBusy){tvBusy=true;setTimeout(tvRun)}});
    return el;
  },
  paint(el,S,cx,cy){
    // smoothed values on the cells the tile covers (each averaged with its neighbours), then between them
    const x0=Math.floor(cx(0)),x1=Math.floor(cx(S))+2,y0=Math.floor(cy(0)),y1=Math.floor(cy(S))+2,far=(x1-x0)/S;
    const W=x1-x0+1,H=y1-y0+1,V=[new Float32Array(W*H),new Float32Array(W*H),new Float32Array(W*H)];
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){let w=0,f=0,m=0,r=0;
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const q=tvAt(x0+x+i,y0+y+j);if(!q)continue;const k=(i?1:2)*(j?1:2);w+=k;f+=k*q[0][q[1]];m+=k*q[0][q[1]+1];r+=k*q[0][q[1]+2]}
      if(w){const o=y*W+x;V[0][o]=f/w/255;V[1][o]=m/w/255;V[2][o]=r/w/4}}
    const g=el.getContext('2d'),im=g.createImageData(S*2,S*2),D=im.data,XS=[],LN=tvLine();
    for(let x=0;x<S;x++){const q=cx(x+.5)-x0,i=Math.floor(q);XS.push([i,q-i])}
    const over=(v,t,s)=>v<=t-s?0:v>=t+s?1:(v-t+s)/2/s; // soft edge
    const F=TV_COL.forest,K=TV_COL.marsh,N=S*2,se=1+far*2;
    for(let y=0;y<S;y++){const q=cy(y+.5)-y0,j=Math.floor(q),v=q-j;
      for(let x=0;x<S;x++){const i=XS[x][0],u=XS[x][1],o=j*W+i,a=(1-u)*(1-v),b=u*(1-v),c=(1-u)*v,d=u*v;
        const P=V[0],Q=V[1],Z=V[2],rel=Z[o]*a+Z[o+1]*b+Z[o+W]*c+Z[o+W+1]*d,hl=over(rel,TV.hill,.5*se);
        const f=.45*over(P[o]*a+P[o+1]*b+P[o+W]*c+P[o+W+1]*d,TV.forest,.025*se),m=.62*over(Q[o]*a+Q[o+1]*b+Q[o+W]*c+Q[o+W+1]*d,TV.marsh,.05*se);
        if(!f&&!m&&!hl)continue;
        // marsh over forest. Hills are only stripes on top (closer together for mountains), with no tint of their own: forest
        // is the same green on them as off them
        const A=m+f*(1-m),w=A?m/A:0,R=F[0]+(K[0]-F[0])*w,G=F[1]+(K[1]-F[1])*w,B=F[2]+(K[2]-F[2])*w;
        const mt=rel>TV.mount,C=mt?LN.mount:LN.hill,every=mt?15:31;
        // each value fills 2 x 2 pixels; the stripes (4 pixels across, soft-edged) are worked out for each
        for(let k=0;k<4;k++){const X=x*2+(k&1),Y=y*2+(k>>1),p=(Y*N+X)*4,e=(X+Y)&every;
          if(hl&&e<4){const l=hl*(e===0||e===3?.5:.95),n=l+A*(1-l),h=l/n;D[p]=R+(C[0]-R)*h;D[p+1]=G+(C[1]-G)*h;D[p+2]=B+(C[2]-B)*h;D[p+3]=n*255}
          else{D[p]=R;D[p+1]=G;D[p+2]=B;D[p+3]=A*255}}}}
    g.putImageData(im,0,0);
  }});
{const p=map.createPane('terrain');p.style.zIndex=347;p.style.pointerEvents='none'} // over the territory's shading, under the gray zone, fronts and units
const terrLayer=new TerrainLayer({pane:'terrain',minZoom:5,maxZoom:17,keepBuffer:2,updateWhenZooming:false,attribution:TV_ATTR});
function setTerrOn(on){
  const was=terrOn!==on||on&&!terrShown;terrOn=on;terrShown=on;const b=$('terrTog');b.textContent='Terrain overlay: '+(on?'on':'off');b.setAttribute('aria-pressed',on);b.classList.toggle('on',on);
  document.body.classList.toggle('tvOn',on);$('terrLegend').hidden=!on;on?terrLayer.addTo(map):terrLayer.remove();
  if(was&&map.hasLayer(BASES.topo[1]))BASES.topo[1].redraw(); // with or without its own land colours
}
function terrLegend(){$('terrLegend').innerHTML=[['forest','Heavy forest','.7'],['marsh','Marsh, swamp','.8'],['hill','Hills','.7'],['mount','Mountains','.8']].map(([k,n,a])=>`<span><i style="background:${tvLine()[k]?`repeating-linear-gradient(135deg,rgb(${tvLine()[k]}) 0 2px,transparent 2px ${k==='hill'?7:4}px)`:`rgba(${TV_COL[k]},${a})`}"></i>${n}</span>`).join('')+'<small>Only large areas: over '+Math.round(TV.forest*100)+'% trees or 60% marsh. Hills: ground '+TV.hill+'% steep or more on average, mountains '+TV.mount+'%. They slow attacks and movement (numbers under Balance in the battle panel). Present-day land.</small>'}
terrLegend();
// the lines' colour goes with the map: light or dark
function terrDark(){terrLegend();if(terrOn)terrLayer.redraw()}
// new thresholds: tiles already up are painted over where they are, so the shapes shift without a blink
function setTV(o){
  if(o&&o.forest>=.3&&o.forest<=.95)TV.forest=+o.forest;if(o&&o.hill>=3&&o.hill<=TV.mount)TV.hill=+o.hill;
  $('tvForest').value=Math.round(TV.forest*100);$('tvForestV').textContent=Math.round(TV.forest*100)+'%';$('tvHill').value=TV.hill;$('tvHillV').textContent=TV.hill+'%';
  terrLegend();const s=units.length&&getSel();if(s&&s.pos)panel();if(!terrOn)return;
  const due=new Set(tvJobs.map(j=>j.el)),T=terrLayer._tiles||{};
  for(const k in T){const t=T[k];if(t.loaded&&!due.has(t.el))tvJobs.push({el:t.el,z:t.coords.z,k,run:t.el.again})}
  if(tvJobs.length&&!tvBusy){tvBusy=true;setTimeout(tvRun)}
}
setTV();
{const go=()=>{if(!terrOn)setTerrOn(true);setTV({forest:$('tvForest').value/100,hill:+$('tvHill').value})}; // (moving one shows the overlay)
 for(const i of['tvForest','tvHill']){$(i).oninput=go;$(i).onchange=()=>{go();save()}}
 $('tvReset').onclick=()=>{setTV(TV0);save()}}
$('terrTog').onclick=()=>{setTerrOn(!terrOn);save()};
/* ---------- what the ground does ----------
   Heavy forest, marsh, hills and mountains slow an attack into them and slow movement, by BAL's percentages: infantry (I)
   and vehicles (V, armoured and mechanized). Ground can be two of them at once (wooded hills): both count. The attacker
   pays for the ground the defender stands on; its own doesn't matter. */
const GROUND={forest:'Heavy forest',marsh:'Marsh',hill:'Hills',mount:'Mountains'},GK=Object.keys(GROUND),tvSm=new Map();
// a cell averaged with its neighbours, as the overlay draws it: [trees, marsh, slope]
function tvCell(x,y){
  const id=y*30000+x;let s=tvSm.get(id);if(s)return s;let w=0;s=[0,0,0];
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const q=tvAt(x+i,y+j);if(!q)continue;const k=(i?1:2)*(j?1:2);w+=k;for(let c=0;c<3;c++)s[c]+=k*q[0][q[1]+c]}
  if(w){s[0]/=w*255;s[1]/=w*255;s[2]/=w*4}
  if(w===16){if(tvSm.size>50000)tvSm.clear();tvSm.set(id,s)}return s;
}
// the kinds of ground at a spot, e.g. ['forest','hill']; [] is open. Null while its data loads
const OPEN=[];
function groundAt(lat,lon){
  const t=tvTile(Math.floor(lon/3)*3,Math.floor(lat/3)*3);if(!t.d)return t.done?OPEN:null;
  const x=(lon+180)/3*TV_N-.5,y=(90-lat)/3*TV_N-.5,i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,A=tvCell(i,j),B=tvCell(i+1,j),C=tvCell(i,j+1),D=tvCell(i+1,j+1);
  const g=c=>(A[c]*(1-u)+B[c]*u)*(1-v)+(C[c]*(1-u)+D[c]*u)*v,o=[],r=g(2);
  if(g(0)>=TV.forest)o.push('forest');if(g(1)>=TV.marsh)o.push('marsh');if(r>=TV.mount)o.push('mount');else if(r>=TV.hill)o.push('hill');return o;
}
const groundF=(G,what,kind)=>G.reduce((f,g)=>f*(1-BAL[g+what+(FUELED[kind]?'V':'I')]/100),1);
// how fast a brigade gets over the ground where unit u is; a main road takes away half of the slowdown
const groundSpeed=(u,kind)=>{const G=u.pos&&groundAt(u.pos[0],u.pos[1]);if(!G||!G.length)return 1;const f=groundF(G,'S',kind);return roadF(u)>1?(1+f)/2:f};
// the ground along a line (mercator points), from the share s0 to s1 of its length, looked at every 500 m or so
function groundLine(P,s0=0,s1=1){
  const S=[0];for(let i=1;i<P.length;i++)S.push(S[i-1]+len(sub(P[i],P[i-1])));
  const T=S[S.length-1],n=Math.max(1,Math.min(60,Math.ceil(T*(s1-s0)/kAt(P[0])/500))),o=[];
  for(let k=0,i=1;k<n;k++){const d=T*(s0+(s1-s0)*(k+.5)/n);while(i<P.length-1&&S[i]<d)i++;
    const W=P.length>1?add(P[i-1],sub(P[i],P[i-1]),(d-S[i-1])/((S[i]-S[i-1])||1)):P[0],q=fromW(W);o.push(groundAt(q[0],q[1])||OPEN)}
  return o;
}
const groundMean=(G,what,kind)=>G.reduce((t,g)=>t+groundF(g,what,kind),0)/G.length;
const groundShare=G=>{const o={};for(const k of GK){const n=G.filter(g=>g.includes(k)).length;if(n)o[k]=Math.round(100*n/G.length)}return o};
const groundTxt=o=>GK.filter(k=>o[k]).map((k,i)=>(i?GROUND[k].toLowerCase():GROUND[k])+(o[k]<100?` ${o[k]}%`:'')).join(', ')||'Open';
// the line a unit defends: its sector, or in the open its front width across the way it faces
function defLine(u){
  if(onSector(u))return secLine(u);
  const W=toW(u.pos),a=faceOf(u),n=[-Math.sin(a),Math.cos(a)],h=frontageKm(u)*500*kAt(W);return[add(W,n,-h),add(W,n,h)];
}
// for the unit panel
function groundInfo(u){
  const here=groundAt(u.pos[0],u.pos[1]);if(!here){tvTile(Math.floor(u.pos[1]/3)*3,Math.floor(u.pos[0]/3)*3).p.then(()=>{if(selId===u.id)panel()});return'Ground: \u2026'}
  const mv=u.exec&&u.order&&!u.pin,G=mv?[here]:groundLine(defLine(u)),pc=(w,k)=>{const v=Math.round(100*(1-groundMean(G,w,k)));return v?`\u2212${v}%`:'no change'};
  return`Ground: <b style="color:var(--ink)">${groundTxt(groundShare(G))}</b>`+(G.some(g=>g.length)?(mv?`. Off the main roads: infantry ${pc('S','inf')}, vehicles ${pc('S','arm')} speed.`:`. Enemy attacks here: infantry ${pc('A','inf')}, vehicles ${pc('A','arm')}.`):'');
}
// the data under every unit, loaded before it's needed
const groundLoad=()=>{for(const u of units)if(u.pos)groundAt(u.pos[0],u.pos[1])};
