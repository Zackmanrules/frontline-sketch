/* ---------- the brigade editor: battalions attached to brigades ----------
   Opened from the Unit tool it sets what new brigades of each kind come with (battNew); opened from a unit's panel it
   edits that unit's own brigades. */
let brigEd=null; // null: closed; 'new': what new brigades get; 'unit': the selected unit's brigades
function openBrigEd(mode){brigEd=mode;$('brigEd').dataset.k='';brigEdUi()}
// the numbers of one battalion, in words
function battHint(k){const B=BATT[k],o=[];
  if(B.atk)o.push(`+${B.atk} attack`);if(B.def)o.push(`+${B.def} defense${B.front?` (+${B.def+B.front} holding a front)`:''}`);if(B.brk)o.push(`+${B.brk} breakthrough`);
  if(B.rec)o.push(`+${B.rec} supply an hour out of battle, +${BAL.supRec} in battle`);if(B.box)o.push(`contact box reaches ${Math.round(B.box*100)}% further forward (once per unit)`);
  o.push(`+${num(B.mp)} men`,`+${B.use} supply use`);return o.join(' · ')}
function brigEdUi(){
  const p=$('brigEd'),u=brigEd==='unit'?getSel():null;
  if(brigEd==='unit'&&(!u||u.type||!(u.brigs||[]).length))brigEd=null;
  p.classList.toggle('show',!!brigEd);if(!brigEd)return;
  const rows=brigEd==='new'?Object.keys(BRIG).map(k=>({id:k,name:`${KIND_NAME[k]} brigade`,kind:k,bn:battNew[k]})):u.brigs.map(b=>({id:b.id,name:brigName(u,b),kind:b.kind,bn:b.bn}));
  const key=JSON.stringify([brigEd,u&&uName(u),rows,BAL.supRec]);if(p.dataset.k===key)return;p.dataset.k=key; // unchanged: leave the buttons alone
  $('beTitle').textContent=u?uName(u):'New brigades';
  $('beNote').textContent=(u?'Battalions attached to this unit\u2019s brigades.':'Brigades you place from now on come with these. To change a unit already on the map, select it and press Edit in its panel.')+` Up to ${MAX_BATT} a brigade.`;
  const st=(l,v,b)=>`<span>${l} <b>${num(v)}</b>${v!==b?`<i>+${num(v-b)}</i>`:''}</span>`;
  $('beBody').innerHTML=rows.map(r=>{const t=bT(r),B=BRIG[r.kind],n=battN(r.bn);
    return`<section class="be" data-be="${esc(r.id)}"><div class="beh"><b>${esc(r.name)}</b><small>${n} of ${MAX_BATT} battalions attached</small>`+
      (n?'<button data-beclear>Remove all</button>':'')+(u&&rows.length>1?'<button data-becopy title="Give every brigade in this unit the same battalions">Copy to the others</button>':'')+'</div>'+
      `<div class="bes">${st('Attack',t.atk,B.atk)}${st('Defense',t.def,B.def)}${t.front?`<span>on a front <b>${t.def+t.front}</b></span>`:''}${st('Breakthrough',t.brk,B.brk)}${st('Men',t.mp,B.mp)}${st('Supply use',t.use,B.use)}</div>`+
      Object.keys(BATT).filter(k=>!BATT[k].only||BATT[k].only.includes(r.kind)).map(k=>{const c=r.bn&&r.bn[k]||0;
        return`<div class="ber${c?' on':''}"><span><b>${BATT[k].n}</b><small>${battHint(k)}</small></span><button data-bn="${k}" data-by="-1" aria-label="Remove a ${BATT[k].n.toLowerCase()} battalion"${c?'':' disabled'}>−</button><em>${c}</em><button data-bn="${k}" data-by="1" aria-label="Add a ${BATT[k].n.toLowerCase()} battalion"${n<MAX_BATT?'':' disabled'}>+</button></div>`}).join('')+'</section>'}).join('');
}
$('brigEdBtn').onclick=()=>brigEd==='new'?openBrigEd(null):openBrigEd('new');
$('beClose').onclick=()=>openBrigEd(null);
$('unitPanel').addEventListener('click',e=>{if(e.target.closest('[data-brigedit]'))openBrigEd(brigEd==='unit'?null:'unit')});
$('beBody').addEventListener('click',e=>{
  const s=e.target.closest('[data-be]'),b=e.target.closest('button');if(!s||!b)return;const id=s.dataset.be,k=b.dataset.bn;
  const next=bn=>'beclear'in b.dataset?null:{...bn,[k]:((bn&&bn[k])||0)+ +b.dataset.by};
  if(brigEd==='new'){if(id in battNew){battNew[id]=battOk(next(battNew[id]),id);brigEdUi();save()}return}
  const u=getSel(),x=u&&(u.brigs||[]).find(y=>y.id===id);if(!x)return;commit();
  if('becopy'in b.dataset){for(const y of u.brigs)if(y!==x)setBatt(y,x.bn)}else setBatt(x,next(x.bn));
  renderAll();battlesUi();save();
});
