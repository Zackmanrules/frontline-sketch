/* ---------- ground height: AWS Terrain Tiles (Terrarium PNGs; EU-DEM over Europe, about 30 m), read in the browser ---------- */
const ELEV_ATTR='Heights: AWS Terrain Tiles (EU-DEM, SRTM)',ELEV_URL='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/',elevCache=new Map();
function elevTile(z,x,y){
  const k=z+'/'+x+'/'+y;let t=elevCache.get(k);
  if(t){elevCache.delete(k);elevCache.set(k,t);return t}
  t=new Promise((ok,no)=>{const im=new Image();im.crossOrigin='anonymous';
    im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);ok(g.getImageData(0,0,256,256).data)};
    im.onerror=()=>{elevCache.delete(k);no(new Error('no elevation tile'))};im.src=ELEV_URL+k+'.png'});
  elevCache.set(k,t);if(elevCache.size>60)elevCache.delete(elevCache.keys().next().value);
  return t;
}
// metres above sea level at a point, bilinear between the tile's pixels
async function heightAt(q,z0){
  const z=z0||Math.min(13,Math.max(7,Math.round(map.getZoom())+2)),n=2**z,lat=q.lat*Math.PI/180;
  const fx=(q.lng+180)/360*n*256-.5,fy=(1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n*256-.5;
  const px=Math.floor(fx),py=Math.floor(fy),tx=fx-px,ty=fy-py,need=new Map();
  const pix=[[px,py],[px+1,py],[px,py+1],[px+1,py+1]];
  for(const[x,y]of pix){const k=Math.floor(x/256)+','+Math.floor(y/256);if(!need.has(k))need.set(k,elevTile(z,((Math.floor(x/256)%n)+n)%n,Math.floor(y/256)))}
  const v=[];for(const[x,y]of pix){const d=await need.get(Math.floor(x/256)+','+Math.floor(y/256)),i=((y&255)*256+(x&255))*4;v.push(d[i]*256+d[i+1]+d[i+2]/256-32768)}
  return (v[0]*(1-tx)+v[1]*tx)*(1-ty)+(v[2]*(1-tx)+v[3]*tx)*ty;
}
const fmtHeight=h=>h<.5?'sea level<small> · 0 m</small>':`${Math.round(h)} m<small> · ${Math.round(h*3.28084)} ft</small>`;
const hLayer=L.layerGroup().addTo(map);let hHover=null,hSeq=0,hPins=[];
const hLabel=(q,html,cls)=>L.marker(q,{icon:L.divIcon({className:'mlbl '+cls,html,iconSize:null}),interactive:false,keyboard:false,zIndexOffset:3000}).addTo(hLayer);
// slope from the previous pin: rise over the ground distance between them
function fmtSlope(a,b){
  const d=map.distance(a.q,b.q),dh=Math.max(0,b.h)-Math.max(0,a.h);if(d<1)return'';
  const g=dh/d*100,deg=Math.atan2(Math.abs(dh),d)*180/Math.PI;
  return `<em>${dh>=0?'\u2197':'\u2198'} ${Math.abs(g).toFixed(1)}% (${deg.toFixed(1)}\u00b0) \u00b7 ${dh>=0?'+':'\u2212'}${Math.abs(Math.round(dh))} m over ${fmtDist(d)}</em>`;
}
function drawHeights(){
  hLayer.clearLayers();
  const line=P=>{L.polyline(P,{color:'#111',weight:5,opacity:.5,interactive:false}).addTo(hLayer);L.polyline(P,{color:'#7fd3c4',weight:2.5,dashArray:'7 6',interactive:false}).addTo(hLayer)};
  if(hPins.length>1)line(hPins.map(p=>p.q));
  const last=hPins[hPins.length-1];
  if(hHover&&last)line([last.q,hHover.q]);
  hPins.forEach((p,i)=>{hLabel(p.q,'<i></i>','pin');hLabel(p.q,fmtHeight(p.h)+(i?fmtSlope(hPins[i-1],p):''),'ht')});
  if(hHover)hLabel(hHover.q,hHover.h==null?'\u2026':fmtHeight(hHover.h)+(last?fmtSlope(last,hHover):''),'ht');
}
function readHeight(q,pin){
  const s=++hSeq;if(!pin){hHover={q,h:hHover&&hHover.h};drawHeights()}
  heightAt(q).then(h=>{if(pin){hPins.push({q,h});drawHeights();return}if(s===hSeq&&tool==='height'){hHover={q,h};drawHeights()}},
    ()=>{if(s===hSeq||pin)flash('Could not read the ground height here (no connection to the elevation data?).')});
}
function clearHeights(){hPins=[];hHover=null;hSeq++;drawHeights()}
map.on('mousemove',e=>{if(tool==='height'&&!stroke)readHeight(e.latlng,false)});
map.on('mouseout',()=>{if(hHover){hHover=null;hSeq++;drawHeights()}});
map.on('click',e=>{if(tool==='height')readHeight(e.latlng,true)});
