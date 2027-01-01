/* ---------- terrain overlay: heavy forest, hills and marsh ----------
   Drawn from terrain/<lon>_<lat>.png (3 x 3 degrees, 250 x 250 cells of about 1.3 km; made by tools/terrain/build.py):
   red is the share of a cell under trees (upper 4 bits) and how built up it is (lower 4: n is 20 + 5n %, and part of a
   patch of 10 km2 or more; tools/terrain/urban.py), green the share that is marsh, blue its average slope (% x 4). Each kind
   shows where its value, smoothed between cells, is over a threshold. What it shows is what battles and movement use (groundAt, below). */
const TV={forest:.72,hill:8,mount:20,marsh:.6,urban:null}; // share under trees; average slope, %; share marsh
const TV0={...TV}; // the starting values; the forest and hill ones have sliders in the testing options
// share built up; where the slider hasn't been moved (null), higher on the 1940s maps: today's cities are much bigger
const urbCut=()=>TV.urban??(typeof theaterId==='undefined'||!theaterId||theaterId==='us'?.5:.6);
const TV_COL={forest:[34,148,66],marsh:[38,186,200],urban:[196,72,214]};
const TV_LINES={light:{hill:[158,74,8],mount:[142,26,18]},dark:{hill:[255,170,64],mount:[255,112,78]}},tvLine=()=>TV_LINES[dark?'dark':'light']; // to stand out from the green on either map
const RV_COL='rgb(24,96,214)'; // rivers at least 50 m wide (js/rivers.js), from zoom 7
const TV_N=250,TV_ATTR='Land cover: &copy; ESA WorldCover 2021, OpenStreetMap via Overture';
let terrShown=false,tvHave=null;const tvTiles=new Map(),tvIndex=()=>tvHave||(tvHave=fetch('terrain/index.json?v='+BUILD).then(r=>r.json()).then(a=>new Set(a),()=>{tvHave=null;return new Set()}));
function tvTile(lon,lat){
  const k=lon+'_'+lat;let t=tvTiles.get(k);if(t)return t;
  t={d:null};tvTiles.set(k,t);
  t.p=tvIndex().then(have=>new Promise(ok=>{if(!have.has(k)){t.done=have.size>0;ok(t);return}const im=new Image();im.onerror=()=>{tvTiles.delete(k);ok(t)}; // (no file: open sea, or outside the scenarios)
    im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=TV_N;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);const d=g.getImageData(0,0,TV_N,TV_N).data;for(let i=0;i<d.length;i+=4){const r=d[i];d[i]=(r>>4)*17;d[i+3]=(r&15)*17}t.d=d;ok(t)};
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
    if(c.z>=7){const p=riverLoad([[lat(0),lon(0)],[lat(S),lon(S)]]);if(p)need.push(p)}
    el.again=()=>{try{this.paint(el,S,cx,cy);if(c.z>=7)paintRivers(el,c)}catch(e){console.error(e)}};
    Promise.all(need).then(()=>{tvJobs.push({el,z:c.z,k:this._tileCoordsToKey(c),run:()=>{el.again();done(null,el)}});if(!tvBusy){tvBusy=true;setTimeout(tvRun)}});
    return el;
  },
  paint(el,S,cx,cy){
    // smoothed values on the cells the tile covers (each averaged with its neighbours), then between them
    const x0=Math.floor(cx(0)),x1=Math.floor(cx(S))+2,y0=Math.floor(cy(0)),y1=Math.floor(cy(S))+2,far=(x1-x0)/S;
    const W=x1-x0+1,H=y1-y0+1,V=[new Float32Array(W*H),new Float32Array(W*H),new Float32Array(W*H)],U=new Float32Array(W*H),uc=(urbCut()-.225)/.05; // (U: built-up level, already averaged)
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){let w=0,f=0,m=0,r=0;{const q=tvAt(x0+x,y0+y);if(q)U[y*W+x]=q[0][q[1]+3]/17}
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const q=tvAt(x0+x+i,y0+y+j);if(!q)continue;const k=(i?1:2)*(j?1:2);w+=k;f+=k*q[0][q[1]];m+=k*q[0][q[1]+1];r+=k*q[0][q[1]+2]}
      if(w){const o=y*W+x;V[0][o]=f/w/255;V[1][o]=m/w/255;V[2][o]=r/w/4}}
    const g=el.getContext('2d'),im=g.createImageData(S*2,S*2),D=im.data,XS=[],LN=tvLine();
    for(let x=0;x<S;x++){const q=cx(x+.5)-x0,i=Math.floor(q);XS.push([i,q-i])}
    const over=(v,t,s)=>v<=t-s?0:v>=t+s?1:(v-t+s)/2/s; // soft edge
    const F=TV_COL.forest,K=TV_COL.marsh,X_=TV_COL.urban,N=S*2,se=1+far*2;
    for(let y=0;y<S;y++){const q=cy(y+.5)-y0,j=Math.floor(q),v=q-j;
      for(let x=0;x<S;x++){const i=XS[x][0],u=XS[x][1],o=j*W+i,a=(1-u)*(1-v),b=u*(1-v),c=(1-u)*v,d=u*v;
        const P=V[0],Q=V[1],Z=V[2],rel=Z[o]*a+Z[o+1]*b+Z[o+W]*c+Z[o+W+1]*d,hl=over(rel,TV.hill,.5*se);
        const f=.45*over(P[o]*a+P[o+1]*b+P[o+W]*c+P[o+W+1]*d,TV.forest,.025*se),m=.62*over(Q[o]*a+Q[o+1]*b+Q[o+W]*c+Q[o+W+1]*d,TV.marsh,.05*se);
        const ub=.62*over(U[o]*a+U[o+1]*b+U[o+W]*c+U[o+W+1]*d,uc,.3*se);
        if(!f&&!m&&!hl&&!ub)continue;
        // marsh over forest. Hills are only stripes on top (closer together for mountains), with no tint of their own: forest
        // is the same green on them as off them
        const A0=m+f*(1-m),w=A0?m/A0:0,A=ub+A0*(1-ub),z=A?ub/A:0,mix=i=>{const v=F[i]+(K[i]-F[i])*w;return v+(X_[i]-v)*z},R=mix(0),G=mix(1),B=mix(2); // (cities over the rest)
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
function terrLegend(){$('terrLegend').innerHTML=[['forest','Heavy forest','.7'],['marsh','Marsh, swamp','.8'],['urban','Urban','.8'],['hill','Hills','.7'],['mount','Mountains','.8']].map(([k,n,a])=>`<span><i style="background:${tvLine()[k]?`repeating-linear-gradient(135deg,rgb(${tvLine()[k]}) 0 2px,transparent 2px ${k==='hill'?7:4}px)`:`rgba(${TV_COL[k]},${a})`}"></i>${n}</span>`).join('')+`<span><i style="background:${RV_COL}"></i>River, 50 m wide or more</span>`+'<small>Only large areas: over '+Math.round(TV.forest*100)+'% trees or 60% marsh. Urban: '+Math.round(urbCut()*100)+'% built up or more, 10 km\u00b2 at least; no effect yet. Hills: ground '+TV.hill+'% steep or more on average, mountains '+TV.mount+'%, closed like water except by road and to mountain troops. A unit is in the ground under its symbol; what that does is under Balance in the battle panel. Present-day land.</small>'}
terrLegend();
// the lines' colour goes with the map: light or dark
function terrDark(){terrLegend();if(terrOn)terrLayer.redraw()}
// new thresholds: tiles already up are painted over where they are, so the shapes shift without a blink
function setTV(o){
  if(o&&o.forest>=.3&&o.forest<=.95)TV.forest=+o.forest;if(o&&o.mount>=12&&o.mount<=50)TV.mount=+o.mount;if(o&&o.hill>=3&&o.hill<=20)TV.hill=+o.hill;TV.mount=Math.max(TV.mount,TV.hill);if(o&&'urban'in o)TV.urban=o.urban>=.3&&o.urban<=.95?+o.urban:null;
  $('tvForest').value=Math.round(TV.forest*100);$('tvForestV').textContent=Math.round(TV.forest*100)+'%';$('tvHill').value=TV.hill;$('tvHillV').textContent=TV.hill+'%';$('tvMount').value=TV.mount;$('tvMountV').textContent=TV.mount+'%';$('tvUrban').value=Math.round(urbCut()*100);$('tvUrbanV').textContent=Math.round(urbCut()*100)+'%';
  terrLegend();const s=units.length&&getSel();if(s&&s.pos)panel();if(!terrOn)return;
  const due=new Set(tvJobs.map(j=>j.el)),T=terrLayer._tiles||{};
  for(const k in T){const t=T[k];if(t.loaded&&!due.has(t.el))tvJobs.push({el:t.el,z:t.coords.z,k,run:t.el.again})}
  if(tvJobs.length&&!tvBusy){tvBusy=true;setTimeout(tvRun)}
}
setTV();
{const go=e=>{if(!terrOn)setTerrOn(true);setTV({...(e&&e.target.id==='tvUrban'?{urban:$('tvUrban').value/100}:{}),forest:$('tvForest').value/100,hill:+$('tvHill').value,mount:+$('tvMount').value})}; // (moving one shows the overlay)
 for(const i of['tvForest','tvHill','tvMount','tvUrban']){$(i).oninput=go;$(i).onchange=e=>{go(e);save()}}
 $('tvReset').onclick=()=>{setTV(TV0);save()}}
$('terrTog').onclick=()=>{setTerrOn(!terrOn);save()};
/* ---------- what the ground does ----------
   A unit is in whatever ground lies under its symbol: that one spot, nothing about its box or its brigades' places. The
   ground changes that unit's own speed, defense, attack and breakthrough (Spd, Def, Atk, Brk: %) and what each of its
   brigades uses of supply in and out of battle (Use, Idle: added), by the numbers in BAL. Ground can be two kinds at once
   (wooded hills): both count. Mountains are closed ground, like water (js/water.js). The defense hills give doesn't hold against an attacker standing higher. */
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
// mountains here? (false while the data loads)
function mountAt(lat,lon){
  const t=tvTile(Math.floor(lon/3)*3,Math.floor(lat/3)*3);if(!t.d)return false;
  const x=(lon+180)/3*TV_N-.5,y=(90-lat)/3*TV_N-.5,i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
  return(tvCell(i,j)[2]*(1-u)+tvCell(i+1,j)[2]*u)*(1-v)+(tvCell(i,j+1)[2]*(1-u)+tvCell(i+1,j+1)[2]*u)*v>=TV.mount;
}
const groundOf=u=>u.pos&&groundAt(u.pos[0],u.pos[1])||OPEN,HIGH={hill:1,mount:1},asG=g=>g==='mount'?'hill':g; // (a unit on a road through mountains counts as in hills)
// a unit's factor for one of its numbers; low: the share of those attacking it that don't stand higher
const groundF=(u,what,low=1)=>groundOf(u).reduce((f,g)=>{const v=BAL[asG(g)+what];return f*Math.max(0,1+v/100*(what==='Def'&&HIGH[g]&&v>0?low:1))},1);
const groundUse=(u,what)=>groundOf(u).reduce((t,g)=>t+BAL[asG(g)+what],0); // supply, a brigade
const groundSpeed=u=>{const f=groundF(u,'Spd');return f<1&&roadF(u)>1?(1+f)/2:f}; // a main road takes away half of the slowdown
const groundTxt=G=>G.length?G.map((k,i)=>i?GROUND[k].toLowerCase():GROUND[k]).join(', '):'Open';
/* the height under a unit's symbol, metres; undefined while it loads or if it can't be had */
const unitHs=new WeakMap();
function unitH(u){
  const c=unitHs.get(u);if(c&&c.a===u.pos[0]&&c.o===u.pos[1])return c.h;
  const n={a:u.pos[0],o:u.pos[1]};unitHs.set(u,n);
  heightAt(L.latLng(u.pos),12).then(h=>{n.h=h},()=>{if(unitHs.get(u)===n)unitHs.delete(u)});
}
const higher=(A,D)=>unitH(A)-unitH(D)>=BAL.highM; // (not known yet: no)
// for the unit panel
const sgn=v=>(v>0?'+':'\u2212')+Math.abs(v),pcF=f=>sgn(Math.round((f-1)*1000)/10)+'%';
function groundInfo(u){
  const G=groundAt(u.pos[0],u.pos[1]);if(!G){tvTile(Math.floor(u.pos[1]/3)*3,Math.floor(u.pos[0]/3)*3).p.then(()=>{if(selId===u.id)panel()});return'Ground: \u2026'}
  const o=[];for(const[k,n]of[['Spd','speed'],['Def','defense'],['Atk','attack'],['Brk','breakthrough']]){const f=k==='Spd'?groundSpeed(u):groundF(u,k);if(Math.abs(f-1)>.0005)o.push(`${n} ${pcF(f)}`)}
  const a=groundUse(u,'Use'),b=groundUse(u,'Idle');if(a||b)o.push(`supply use a brigade ${a?sgn(a)+' in battle':''}${a&&b?', ':''}${b?sgn(b)+' out of it':''}`);
  return`Ground: <b style="color:var(--ink)">${groundTxt(G)}</b>`+((u.brigs||[]).length&&o.length?`: ${o.join(', ')}`+(G.some(g=>HIGH[g]&&BAL[asG(g)+'Def']>0)?'. The hill part of the defense doesn\u2019t count against attackers standing higher':'')+'.':'');
}
// the data under every unit (and the heights of those in battle), loaded before it's needed
const groundLoad=()=>{for(const u of units)if(u.pos){groundAt(u.pos[0],u.pos[1]);if(u.exec)rvAhead(u)}for(const b of activeB())for(const id of[b.def,...b.att]){const u=byId(id);if(u)unitH(u)}};
