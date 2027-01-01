/* ---------- boot ---------- */
function boot(){
let fresh=true;
try{const s=JSON.parse(localStorage.getItem(KEY)||'null');
  if(s&&s.ground===2&&SCENARIO_DATA[s.theater]){fresh=false;useTheater(s.theater);if(s.terrD)terr=terrFromDiff(s.theater,s.terrD);else{terr=s.terr;markAllMod(s.theater)}marks=s.marks||marks;claims=s.claims||claims;ogroups=Array.isArray(s.ogroups)?s.ogroups:[];
    setTemplates(s.templates);feats=(s.feats||[]).filter(f=>f.type!=='front'&&f.type!=='zone');units=normalize(s.mpV===2?s.units||[]:oldMen(s.units||[]));side=s.side||side;base=s.baseV===2&&BASES[s.base]?s.base:base;
    kind=KINDS[s.kind]?s.kind:kind;clockH=+s.clockH||0;gains=normGains(s.gains);epoch=typeof s.epoch==='number'?s.epoch:null;rate=s.rateV===2&&[.0833,.1667,.5,1].includes(s.rate)?s.rate:rate;dark=s.dark!==false;optJoin=s.optJoin!==false;omode=s.omode==='roads'?'roads':'draw';mmode=s.mmode==='order'?'order':'instant';fmode=s.fmode==='trace'?'trace':'draw';roadsOn=s.roadsOn===true;supplyOn=s.supplyOn===true;setTV(s.terrTV&&{forest:s.terrTV.forest,hill:s.terrTV.slope,mount:s.terrTV.mount});terrOn=s.terrOn===true;imperial=s.unitsV===2&&s.imperial===true;optJump=s.optJump===true;optBoxes=s.optBoxes!==false;optSupHov=s.optSupHov!==false;optSupBr=s.optSupBr===true;for(const x of['blue','red'])for(const k in BRIG){const p=s.tplSel&&s.tplSel[x]&&s.tplSel[x][k];if(typeof p==='string')tplSel[x][k]=p;
      else if(s.battNew&&battOk(s.battNew[k],k))tplSel[x][k]=tplFor(x,k,s.battNew[k]).id} // (battNew: saves from before templates)
    shadeOn=s.shadeOn!==false;contacts=Array.isArray(s.contacts)?s.contacts:[];touching=new Set(Array.isArray(s.touching)?s.touching:[]);depots=Array.isArray(s.depots)?s.depots:structuredClone(SCENARIOS.find(x=>x.data===s.theater)?.depots||[]);size=s.sizeV===2&&SIZES[s.size]?s.size:size;
    if(typeof s.catchup==='number')CATCHUP_H=s.catchup;CATCHUP_ON=s.catchupOn===true;if(typeof s.standoff==='number')STANDOFF_KM=s.standoff;if(typeof s.breakMi==='number')BREAK_MI=s.breakMi;if(typeof s.maxSlope==='number')MAX_SLOPE=s.maxSlope;if(Array.isArray(s.battles))battles=s.battles;if(typeof s.rng==='number')rng=s.rng;nextCombatH=typeof s.nextCombatH==='number'?s.nextCombatH:null;if(s.bal&&s.mpV!==2&&s.bal.supRec===4)delete s.bal.supRec;BAL.fuelKm=scenFuel(s.theater);if(s.bal)for(const k in BAL)if(typeof s.bal[k]==='number')BAL[k]=s.bal[k];
    resetGround(); // fronts first: anything that redraws before they exist would drop every unit's sector
    if(s.view)map.setView([s.view[0],s.view[1]],s.view[2])}}catch(e){fresh=true;console.error(e)}
// a save we couldn't use (its map data didn't load, or it's broken): keep a copy rather than overwrite it
if(fresh&&localStorage.getItem(KEY)){holdSave=true;try{localStorage.setItem(KEY+'.backup',localStorage.getItem(KEY))}catch(e){}
  setTimeout(()=>flash('Your last game could not be restored, so a new one started. It is kept until you change something: reload to try again.'),800)}
$('optJoin').checked=optJoin;$('optJump').checked=optJump;$('optBoxes').checked=optBoxes;$('optSupHov').checked=optSupHov;$('optSupBr').checked=optSupBr;$('optSlope').value=MAX_SLOPE;$('optCatch').value=CATCHUP_H;$('optCatchOn').checked=CATCHUP_ON;$('catchOpts').style.opacity=CATCHUP_ON?'':.45;unitsUi();balShow();battlesUi();$('rate').value=String(rate);showClock();setBase(base);setDark(dark);setSide(side);setKind(kind);setSize(size);setOmode(omode);setMmode(mmode);setFmode(fmode);setRoadsOn(roadsOn);setTerrOn(terrOn);setShade(shadeOn);setSupplyOn(supplyOn);drawDepots();setTool('pan');
if(fresh)loadScenario(SCENARIOS.find(x=>x.data===DEFAULT_SCEN)||SCENARIOS[0],true); // first visit (or a save we can't use): start on the default scenario
else{resetGround();cleanSectors();tidyFronts();renderAll()}
}
// a save on a scenario whose ground isn't loaded yet: load it first
let saved0=null;try{saved0=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){}
if(saved0&&saved0.ground===2&&SCEN_FILES[saved0.theater]&&!SCENARIO_DATA[saved0.theater])ensureData(saved0.theater).then(boot,()=>ensureData(saved0.theater).then(boot,boot));else boot(); // one retry if its map data didn't load
