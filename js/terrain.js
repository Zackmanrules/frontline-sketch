/* ---------- terrain overlay: heavy forest, hills and marsh ----------
   Drawn from terrain/<lon>_<lat>.png (3 x 3 degrees, 250 x 250 cells of about 1.3 km; made by tools/terrain/build.py):
   red is the share of a cell under trees, green the share that is marsh, blue the relief round it (metres / 4). Each kind
   shows where its value, smoothed between cells, is over a threshold. Display only: nothing in the game uses it yet. */
const TV={forest:.72,hill:90,mount:300,marsh:.6}; // share under trees; metres between the highest and lowest ground within 2 km; share marsh
const TV0={...TV}; // the starting values; the forest and hill ones have sliders in the testing options
const TV_COL={forest:[34,148,66],marsh:[38,186,200]};
const TV_LINES={light:{hill:[158,74,8],mount:[142,26,18]},dark:{hill:[255,170,64],mount:[255,112,78]}},tvLine=()=>TV_LINES[dark?'dark':'light']; // to stand out from the green on either map
const TV_N=250,TV_ATTR='Land cover: &copy; ESA WorldCover 2021, OpenStreetMap via Overture';
let terrShown=false,tvHave=null;const tvTiles=new Map(),tvIndex=()=>tvHave||(tvHave=fetch('terrain/index.json?v='+BUILD).then(r=>r.json()).then(a=>new Set(a),()=>{tvHave=null;return new Set()}));
function tvTile(lon,lat){
  const k=lon+'_'+lat;let t=tvTiles.get(k);if(t)return t;
  t={d:null};tvTiles.set(k,t);
  t.p=tvIndex().then(have=>new Promise(ok=>{if(!have.has(k)){ok(t);return}const im=new Image();im.onerror=()=>{tvTiles.delete(k);ok(t)}; // (no file: open sea, or outside the scenarios)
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
      if(w){const o=y*W+x;V[0][o]=f/w/255;V[1][o]=m/w/255;V[2][o]=r/w*4}}
    const g=el.getContext('2d'),im=g.createImageData(S*2,S*2),D=im.data,XS=[],LN=tvLine();
    for(let x=0;x<S;x++){const q=cx(x+.5)-x0,i=Math.floor(q);XS.push([i,q-i])}
    const over=(v,t,s)=>v<=t-s?0:v>=t+s?1:(v-t+s)/2/s; // soft edge
    const F=TV_COL.forest,K=TV_COL.marsh,N=S*2,se=1+far*2;
    for(let y=0;y<S;y++){const q=cy(y+.5)-y0,j=Math.floor(q),v=q-j;
      for(let x=0;x<S;x++){const i=XS[x][0],u=XS[x][1],o=j*W+i,a=(1-u)*(1-v),b=u*(1-v),c=(1-u)*v,d=u*v;
        const P=V[0],Q=V[1],Z=V[2],rel=Z[o]*a+Z[o+1]*b+Z[o+W]*c+Z[o+W+1]*d,hl=over(rel,TV.hill,6*se);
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
function terrLegend(){$('terrLegend').innerHTML=[['forest','Heavy forest','.7'],['marsh','Marsh, swamp','.8'],['hill','Hills','.7'],['mount','Mountains','.8']].map(([k,n,a])=>`<span><i style="background:${tvLine()[k]?`repeating-linear-gradient(135deg,rgb(${tvLine()[k]}) 0 2px,transparent 2px ${k==='hill'?7:4}px)`:`rgba(${TV_COL[k]},${a})`}"></i>${n}</span>`).join('')+'<small>Only large areas: over '+Math.round(TV.forest*100)+'% trees or 60% marsh. Hills rise '+TV.hill+' m or more within about 2 km, mountains 300 m. Present-day land.</small>'}
terrLegend();
// the lines' colour goes with the map: light or dark
function terrDark(){terrLegend();if(terrOn)terrLayer.redraw()}
// new thresholds: tiles already up are painted over where they are, so the shapes shift without a blink
function setTV(o){
  if(o&&o.forest>=.3&&o.forest<=.95)TV.forest=+o.forest;if(o&&o.hill>=20&&o.hill<=300)TV.hill=+o.hill;
  $('tvForest').value=Math.round(TV.forest*100);$('tvForestV').textContent=Math.round(TV.forest*100)+'%';$('tvHill').value=TV.hill;$('tvHillV').textContent=TV.hill+' m';
  terrLegend();if(!terrOn)return;
  const due=new Set(tvJobs.map(j=>j.el)),T=terrLayer._tiles||{};
  for(const k in T){const t=T[k];if(t.loaded&&!due.has(t.el))tvJobs.push({el:t.el,z:t.coords.z,k,run:t.el.again})}
  if(tvJobs.length&&!tvBusy){tvBusy=true;setTimeout(tvRun)}
}
setTV();
{const go=()=>{if(!terrOn)setTerrOn(true);setTV({forest:$('tvForest').value/100,hill:+$('tvHill').value})}; // (moving one shows the overlay)
 for(const i of['tvForest','tvHill']){$(i).oninput=go;$(i).onchange=()=>{go();save()}}
 $('tvReset').onclick=()=>{setTV(TV0);save()}}
$('terrTog').onclick=()=>{setTerrOn(!terrOn);save()};
