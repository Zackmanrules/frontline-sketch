/* ---------- terrain overlay: heavy forest, hills and marsh ----------
   Drawn from terrain/<lon>_<lat>.png (3 x 3 degrees, 250 x 250 cells of about 1.3 km; made by tools/terrain/build.py):
   red is the share of a cell under trees, green the share that is marsh, blue the relief round it (metres / 4). Each kind
   shows where its value, smoothed between cells, is over a threshold. Display only: nothing in the game uses it yet. */
const TV={forest:.72,hill:90,mount:300,marsh:.6}; // share under trees; metres between the highest and lowest ground within 2 km; share marsh
const TV_COL={forest:[34,148,66],marsh:[38,186,200]};
const TV_LINE={hill:[204,122,40],mount:[186,78,44]};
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
// tiles are painted a few at a time, about 8 ms a frame, so a pan or zoom doesn't stutter
const tvJobs=[];let tvBusy=false;
function tvRun(){const t=performance.now();while(tvJobs.length&&performance.now()-t<8)tvJobs.shift()();tvBusy=tvJobs.length>0;if(tvBusy)setTimeout(tvRun,document.hidden?0:12)}
const TerrainLayer=L.GridLayer.extend({
  createTile(c,done){
    const el=document.createElement('canvas'),S=128,n=2**c.z;el.width=el.height=S*2;el.className='tv'; // (worked out at half resolution: the shapes are soft anyway)
    const lon=x=>(c.x+x/S)/n*360-180,lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*(c.y+y/S)/n)))/D2M;
    const cx=x=>(lon(x)+180)/3*TV_N-.5,cy=y=>(90-lat(y))/3*TV_N-.5,need=[];
    for(let a=Math.floor(cx(0)/TV_N);a<=Math.floor((cx(S)+1)/TV_N);a++)for(let b=Math.floor(cy(0)/TV_N);b<=Math.floor((cy(S)+1)/TV_N);b++)need.push(tvTile(a*3-180,87-b*3).p);
    Promise.all(need).then(()=>{tvJobs.push(()=>{if(!terrOn)return;try{this.paint(el,S,cx,cy)}catch(e){console.error(e)}done(null,el)});if(!tvBusy){tvBusy=true;setTimeout(tvRun)}});
    return el;
  },
  paint(el,S,cx,cy){
    // smoothed values on the cells the tile covers (each averaged with its neighbours), then between them
    const x0=Math.floor(cx(0)),x1=Math.floor(cx(S))+2,y0=Math.floor(cy(0)),y1=Math.floor(cy(S))+2,far=(x1-x0)/S;
    const W=x1-x0+1,H=y1-y0+1,V=[new Float32Array(W*H),new Float32Array(W*H),new Float32Array(W*H)];
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){let w=0,f=0,m=0,r=0;
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const q=tvAt(x0+x+i,y0+y+j);if(!q)continue;const k=(i?1:2)*(j?1:2);w+=k;f+=k*q[0][q[1]];m+=k*q[0][q[1]+1];r+=k*q[0][q[1]+2]}
      if(w){const o=y*W+x;V[0][o]=f/w/255;V[1][o]=m/w/255;V[2][o]=r/w*4}}
    const g=el.getContext('2d'),im=g.createImageData(S*2,S*2),D=im.data,XS=[];
    for(let x=0;x<S;x++){const q=cx(x+.5)-x0,i=Math.floor(q);XS.push([i,q-i])}
    const over=(v,t,s)=>v<=t-s?0:v>=t+s?1:(v-t+s)/2/s; // soft edge
    for(let y=0;y<S;y++){const q=cy(y+.5)-y0,j=Math.floor(q),v=q-j;
      for(let x=0;x<S;x++){const[i,u]=XS[x],o=j*W+i,a=(1-u)*(1-v),b=u*(1-v),c=(1-u)*v,d=u*v,get=A=>A[o]*a+A[o+1]*b+A[o+W]*c+A[o+W+1]*d;
        const s=1+far*2,m=over(get(V[1]),TV.marsh,.05*s),rel=get(V[2]),mt=over(rel,TV.mount,14*s),hl=over(rel,TV.hill,6*s),f=over(get(V[0]),TV.forest,.025*s);
        // hills are only stripes (closer together for mountains), with no tint of their own: forest is the same green on them as off them
        const st=(x+y)&15,line=(st===0||mt>.5&&st===8)?hl:0;
        let A=0,R=0,G=0,B=0;const lay=(C,al)=>{if(al<=0)return;const n=al+A*(1-al);R=(C[0]*al+R*A*(1-al))/n;G=(C[1]*al+G*A*(1-al))/n;B=(C[2]*al+B*A*(1-al))/n;A=n};
        lay(TV_COL.forest,f*.45);lay(TV_COL.marsh,m*.62);const a0=[R,G,B,A];lay(mt>.5?TV_LINE.mount:TV_LINE.hill,line*.8);
        // each value fills 2 x 2 pixels, except that a stripe is cut fine along its diagonal
        for(let k=0;k<4;k++){const p=((y*2+(k>>1))*S*2+x*2+(k&1))*4,on=line&&k!==3;if(on){D[p]=R;D[p+1]=G;D[p+2]=B;D[p+3]=A*255}else{D[p]=a0[0];D[p+1]=a0[1];D[p+2]=a0[2];D[p+3]=a0[3]*255}}}}
    g.putImageData(im,0,0);
  }});
{const p=map.createPane('terrain');p.style.zIndex=347;p.style.pointerEvents='none'} // over the territory's shading, under the gray zone, fronts and units
const terrLayer=new TerrainLayer({pane:'terrain',minZoom:5,maxZoom:17,keepBuffer:2,updateWhenZooming:false,attribution:TV_ATTR});
function setTerrOn(on){
  const was=terrOn!==on||on&&!terrShown;terrOn=on;terrShown=on;const b=$('terrTog');b.textContent='Terrain overlay: '+(on?'on':'off');b.setAttribute('aria-pressed',on);b.classList.toggle('on',on);
  document.body.classList.toggle('tvOn',on);$('terrLegend').hidden=!on;on?terrLayer.addTo(map):terrLayer.remove();
  if(was&&map.hasLayer(BASES.topo[1]))BASES.topo[1].redraw(); // with or without its own land colours
}
$('terrLegend').innerHTML=[['forest','Heavy forest','.7'],['marsh','Marsh, swamp','.8'],['hill','Hills','.7'],['mount','Mountains','.8']].map(([k,n,a])=>`<span><i style="background:${TV_LINE[k]?`repeating-linear-gradient(135deg,rgb(${TV_LINE[k]}) 0 2px,transparent 2px ${k==='hill'?7:4}px)`:`rgba(${TV_COL[k]},${a})`}"></i>${n}</span>`).join('')+'<small>Only large areas: over about 70% trees or 60% marsh. Hills rise 90 m or more within about 2 km, mountains 300 m. Present-day land.</small>';
$('terrTog').onclick=()=>{setTerrOn(!terrOn);save()};
