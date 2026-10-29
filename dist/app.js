import {scoreRound, seededShuffle, bearing, validatePack} from './core.js';
import {landscape} from './landscape.js';

const $ = id => document.getElementById(id);
const escape = v => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format = n => Math.round(n).toLocaleString('en-GB');
const state = {turbines:[], byId:new Map(), pack:[], active:false, mode:'practice', rounds:[], index:0, results:[], guess:null, submitted:false, google:false, candidate:null, busy:false, viewToken:0, packKey:'', seed:'', team:''};
let map, guessMarker, resultLayers=[], panorama, lockedPano=null, googlePromise, toastTimer;
let panX=0, panY=0, demoZoom=1, drag=null;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5500);}
function readStorage(key, fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function saveStorage(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{toast('Browser storage is unavailable. Export your pack or scores to keep them.');return false;}}
function showMessage(message){$('viewer-message').textContent=message;$('viewer-message').hidden=!message;}
function setBusy(busy){state.busy=busy;$('find-candidate').disabled=busy||!state.google;$('connect-google').disabled=busy;}
function updatePack(){ $('pack-count').textContent=`${state.pack.length} checked scene${state.pack.length===1?'':'s'}`;$('export-pack').disabled=!state.pack.length; }
function current(){return state.rounds[state.index]?.turbine;}
function setFieldsDisabled(value){for(const id of ['oem','model','power','blade'])$(id).disabled=value;}
function updateScores(){const totals=state.results.reduce((a,r)=>({location:a.location+r.score.location,knowledge:a.knowledge+r.score.knowledge,total:a.total+r.score.total}),{location:0,knowledge:0,total:0});for(const key of ['location','knowledge','total'])$(key+'-score').innerHTML=`${format(totals[key])} <em>pts</em>`;}
function updateDots(){ $('round-dots').innerHTML=Array.from({length:state.rounds.length||5},(_,i)=>`<span class="${i<state.results.length?'done':i===state.index&&state.active?'current':''}"></span>`).join(''); }
function setDemo(turbine,index=0){state.viewToken++;lockedPano=null;if(panorama)panorama.setVisible(false);$('pano').hidden=true;$('viewer').classList.remove('google');$('scene').hidden=false;$('scene').innerHTML=landscape(turbine,index);$('practice-badge').hidden=false;$('target-label').hidden=false;$('view-mode').textContent='ILLUSTRATED PRACTICE';$('scene-note').textContent='Illustration only: no real location or model-identification clues.';showMessage('');resetView();}
function transformDemo(){$('scene').style.transform=`translate(${panX}px,${panY}px) scale(${demoZoom})`;$('target-label').hidden=panX!==0||panY!==0||demoZoom!==1;$('compass').style.transform=`rotate(${-panX/8}deg)`;}
function resetView(){if(state.google&&lockedPano&&panorama&& !$('pano').hidden){const r=state.candidate?.camera??state.rounds[state.index]?.scene;if(r){panorama.setPov({heading:r.heading,pitch:r.pitch});panorama.setZoom(r.zoom);}return;}panX=panY=0;demoZoom=1;transformDemo();}
function changeZoom(amount){if(!$('pano').hidden&&panorama){panorama.setZoom(Math.max(0,Math.min(5,panorama.getZoom()+amount)));}else{demoZoom=Math.max(1,Math.min(2.6,demoZoom+amount*.2));transformDemo();}}
function initMap(){
  if(!window.L){$('map').textContent='Map library unavailable. Reload the page.';return;}
  map=L.map('map',{worldCopyJump:true,minZoom:2,maxZoom:19}).setView([56.15,10.5],6);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  map.on('click',e=>{if(!state.active||state.submitted||state.busy)return;state.guess={lat:e.latlng.lat,lng:((e.latlng.lng+180)%360+360)%360-180};if(guessMarker)guessMarker.setLatLng(e.latlng);else guessMarker=L.marker(e.latlng,{icon:L.divIcon({className:'guess-pin',iconSize:[19,19],iconAnchor:[9,9]})}).addTo(map);$('map-hint').textContent='Pin placed. Click again to adjust your guess.';});
}
function clearMap(){if(!map)return;if(guessMarker){map.removeLayer(guessMarker);guessMarker=null;}resultLayers.forEach(l=>map.removeLayer(l));resultLayers=[];map.setView([56.15,10.5],6);$('map-hint').textContent='⌖ Click the map to place your guess';}
function startGame(mode){
  if(!state.turbines.length)return toast('The turbine register has not loaded yet.');
  if(state.active&&!state.submitted&&!confirm('Start a new game and discard this unfinished game?'))return;
  if(mode==='street'&&(!state.google||!state.pack.length)){$('host-dialog').showModal();$('host-status').textContent='Connect Google Maps and save or import checked scenes before playing.';return;}
  state.viewToken++;state.candidate=null;$('save-candidate').disabled=true;
  state.mode=mode;state.seed=$('seed').value.trim()||'JULEFROKOST26';state.team=$('team').value.trim()||'Anonymous wind nerds';
  state.packKey=mode==='practice'?'register-2025-01':state.pack.map(r=>`${r.turbineId}:${r.panoId}:${r.heading}:${r.pitch}:${r.zoom}`).sort().join('|');
  const choices=mode==='practice'?state.turbines.map(turbine=>({turbine})):state.pack.map(scene=>({scene,turbine:state.byId.get(scene.turbineId)}));
  state.rounds=seededShuffle(choices,state.seed).slice(0,5);state.index=0;state.results=[];state.active=true;state.submitted=false;
  $('seed').disabled=$('team').disabled=true;updateScores();loadRound();
}
async function loadRound(){
  state.submitted=false;state.guess=null;clearMap();$('guess-form').reset();setFieldsDisabled(false);$('result').hidden=true;$('skip-scene').hidden=true;$('submit-guess').disabled=true;
  $('round-label').textContent=`Round ${state.index+1} of ${state.rounds.length}`;$('mode-label').textContent=state.mode==='practice'?'Illustrated practice · real register data':`Street View · ${state.team}`;
  const t=current();const exact=t.bladeLengthM!==null&&t.bladeLengthM!==undefined;
  $('blade-label').firstChild.textContent=exact?'BLADE LENGTH ':'BLADE LENGTH ≈ ';
  $('blade-note').textContent=exact?'Scored against a verified physical blade length.':'≈ Scored against rotor radius (diameter ÷ 2), not physical blade length.';
  updateDots();
  if(state.mode==='practice'){setDemo(t,state.index);$('submit-guess').disabled=false;}
  else{const ok=await showStreet(state.rounds[state.index].scene);if(ok&&state.active&&!state.submitted)$('submit-guess').disabled=false;else if(!ok)$('skip-scene').hidden=false;}
}
function revealMap(t){if(!map)return;resultLayers.push(L.marker([t.lat,t.lng],{icon:L.divIcon({className:'answer-pin',iconSize:[19,19],iconAnchor:[9,9]})}).addTo(map).bindTooltip('Actual turbine',{direction:'top'}));if(state.guess){resultLayers.push(L.polyline([[state.guess.lat,state.guess.lng],[t.lat,t.lng]],{color:'#dc8053',weight:2,dashArray:'6 6'}).addTo(map));map.fitBounds([[state.guess.lat,state.guess.lng],[t.lat,t.lng]],{padding:[35,35],maxZoom:13});}else map.setView([t.lat,t.lng],12);}
function submitGuess(event){
  event.preventDefault();if(!state.active||state.submitted||state.busy)return;
  const t=current(),guess={position:state.guess,oem:$('oem').value,model:$('model').value,power:$('power').value,blade:$('blade').value};
  state.submitted=true;const score=scoreRound(t,guess);state.results.push({turbineId:t.id,score,guess});setFieldsDisabled(true);$('submit-guess').disabled=true;revealMap(t);updateScores();updateDots();
  const final=state.index===state.rounds.length-1;const blade=t.bladeLengthM??t.bladeRadiusProxyM;
  $('result').innerHTML=`<div class="result-top"><div><p class="eyebrow">${final?'GAME COMPLETE':'THE REVEAL'} · ROUND ${state.index+1}</p><h2>${escape(t.oem)} ${escape(t.model)}</h2><p>${escape(t.municipality)}, Denmark · ${score.distance===null?'No map pin placed':`${score.distance<1?`${Math.round(score.distance*1000)} m`:`${score.distance.toFixed(1)} km`} from your guess`} · <b>${format(score.total)} / 10,000 pts</b></p></div><button class="dark-button" id="next-round">${final?'Play again':'Next turbine'} ↗</button></div><div class="result-breakdown">${[['OEM',t.oem,guess.oem,score.parts.oem],['Model',t.model,guess.model,score.parts.model],['Rated power',`${format(t.powerKw)} kW`,guess.power?`${guess.power} kW`:'',score.parts.power],[t.bladeLengthM!=null?'Blade length':'Approx. rotor radius',`${blade.toLocaleString('en-GB')} m`,guess.blade?`${guess.blade} m`:'',score.parts.blade]].map(([label,answer,g,points])=>`<div>${escape(label)}<strong>${escape(answer)}</strong><small>Your guess: ${escape(g||'—')}</small><small>${format(points)} / 1,250 pts</small></div>`).join('')}</div><p class="field-note">Register row ${t.sourceRow} · GSRN ${escape(t.id)} · January 2025 snapshot.${t.bladeLengthM==null?' Approximate blade answer uses half the recorded rotor diameter.':''}</p>`;
  $('result').hidden=false;$('next-round').onclick=()=>{if(final)startGame(state.mode);else{state.index++;loadRound();$('viewer').scrollIntoView({behavior:'smooth',block:'center'});}};
  if(final){state.active=false;$('seed').disabled=$('team').disabled=false;saveFinishedGame();}
  $('result').scrollIntoView({behavior:'smooth',block:'nearest'});
}
function saveFinishedGame(){const entries=readStorage('tg-scores',[]);entries.push({team:state.team,seed:state.seed,mode:state.mode,pack:state.packKey,rounds:state.rounds.length,location:state.results.reduce((s,r)=>s+r.score.location,0),knowledge:state.results.reduce((s,r)=>s+r.score.knowledge,0),date:new Date().toISOString()});saveStorage('tg-scores',entries.slice(-100));toast(`Game complete. ${state.team} added to this device's leaderboard.`);}
function showLeaderboard(){const entries=readStorage('tg-scores',[]).sort((a,b)=>(b.location+b.knowledge)-(a.location+a.knowledge));$('leaderboard-content').innerHTML=entries.length?`<table><thead><tr><th>TEAM / GAME</th><th>LOCATION</th><th>KNOWLEDGE</th><th>TOTAL</th></tr></thead><tbody>${entries.map(e=>`<tr><td>${escape(e.team)}<small>${escape(e.seed)} · ${e.mode==='practice'?'Practice':'Street View'} · ${e.rounds} rounds</small></td><td>${format(e.location)}</td><td>${format(e.knowledge)}</td><td><b>${format(e.location+e.knowledge)}</b></td></tr>`).join('')}</tbody></table>`:'<p>No scores yet. Finish a game to claim the first spot.</p>';$('leaderboard-dialog').showModal();}
function download(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function connectGoogle(){
  const key=$('api-key').value.trim();if(!key)return toast('Add a Google Maps browser API key first.');
  if(state.google)return toast('Street View is already connected in this tab.');
  setBusy(true);$('google-status').textContent='Connecting…';
  try{
    if(!googlePromise){googlePromise=new Promise((resolve,reject)=>{const script=document.createElement('script');const timeout=setTimeout(()=>reject(new Error('Google Maps did not respond. Check your connection and reload to retry.')),20000);window.__tgGoogleReady=()=>{clearTimeout(timeout);resolve();};window.gm_authFailure=()=>{state.google=false;lockedPano=null;showMessage('Google Maps authorization failed. Check API activation, billing and allowed website URLs.');$('google-status').textContent='Authorization failed';$('submit-guess').disabled=true;clearTimeout(timeout);reject(new Error('Google Maps rejected this key. Check billing, Maps JavaScript API and website restrictions.'));};script.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__tgGoogleReady`;script.async=true;script.onerror=()=>{clearTimeout(timeout);reject(new Error('Could not load Google Maps. Check your connection, then reload.'));};document.head.appendChild(script);});}
    await googlePromise;state.google=true;try{sessionStorage.setItem('tg-google-key',key);}catch{}$('google-status').textContent='Connected · ready to find scenes';toast('Street View connected. Find a candidate to build your round pack.');
  }catch(error){$('google-status').textContent=error.message;toast(error.message);}finally{setBusy(false);}
}
function ensurePanorama(){
  if(panorama)return;
  panorama=new google.maps.StreetViewPanorama($('pano'),{visible:false,disableDefaultUI:true,linksControl:false,clickToGo:false,showRoadLabels:false,addressControl:false,enableCloseButton:false,fullscreenControl:false,zoomControl:true,panControl:true,motionTracking:false,motionTrackingControl:false,scrollwheel:true});
  // Enforce the fixed panorama even if another Google navigation input is added.
  panorama.addListener('pano_changed',()=>{if(lockedPano&&panorama.getPano()!==lockedPano)panorama.setPano(lockedPano);});
}
function getPanorama(request){return new Promise((resolve,reject)=>{new google.maps.StreetViewService().getPanorama(request,(data,status)=>status==='OK'?resolve(data):reject(new Error(status)));});}
async function showStreet(scene){
  const token=++state.viewToken;showMessage('Loading your fixed viewpoint…');
  try{ensurePanorama();await getPanorama({pano:scene.panoId});if(token!==state.viewToken)return false;lockedPano=scene.panoId;$('pano').hidden=false;$('scene').hidden=true;$('viewer').classList.add('google');$('practice-badge').hidden=true;$('target-label').hidden=true;panorama.setPano(lockedPano);panorama.setPov({heading:scene.heading,pitch:scene.pitch});panorama.setZoom(scene.zoom);panorama.setVisible(true);$('view-mode').textContent=state.candidate?'HOST SCENE PREVIEW':'STREET VIEW';$('scene-note').textContent=state.candidate?'Check the correct turbine is visible. Pan and zoom, then save in Host setup.':'Checked host scene · drag to look around · movement disabled';showMessage('');return true;}
  catch{if(token!==state.viewToken)return false;showMessage('This panorama is unavailable. The host can find and save a replacement scene. No score has been recorded.');return false;}
}
async function findCandidate(){
  if(!state.google)return toast('Connect Google Maps first.');
  if(state.active&&!confirm('End the current game to preview host scenes?'))return;
  state.active=false;state.submitted=false;$('seed').disabled=$('team').disabled=false;$('submit-guess').disabled=true;setFieldsDisabled(true);$('result').hidden=true;$('skip-scene').hidden=true;state.candidate=null;$('save-candidate').disabled=true;setBusy(true);$('host-status').textContent='Searching nearby outdoor Street View coverage…';
  try{
    const id=$('candidate-id').value.trim();if(id&&!state.byId.has(id))throw new Error('That GSRN is not in the playable register.');
    const options=id?[state.byId.get(id)]:seededShuffle(state.turbines.filter(t=>!state.pack.some(r=>r.turbineId===t.id)),String(Date.now())).slice(0,15);
    let found;
    for(const t of options){try{const data=await getPanorama({location:{lat:t.lat,lng:t.lng},radius:350,preference:google.maps.StreetViewPreference.NEAREST,source:google.maps.StreetViewSource.OUTDOOR});found={t,data};break;}catch(error){if(error.message!=='ZERO_RESULTS')throw new Error(`Google Street View search failed (${error.message}). Check your key and API access.`);}}
    if(!found)throw new Error('No nearby outdoor imagery found. Try another turbine.');
    const {t,data}=found,position={lat:data.location.latLng.lat(),lng:data.location.latLng.lng()};
    const camera={turbineId:t.id,panoId:data.location.pano,heading:bearing(position,t),pitch:5,zoom:1};state.candidate={turbine:t,camera};
    const ok=await showStreet(camera);if(!ok)throw new Error('Candidate imagery could not load. Try another turbine.');
    $('round-label').textContent='Host scene preview';$('mode-label').textContent=`${t.oem} ${t.model} · ${t.municipality}`;
    $('candidate-details').textContent=`Target: ${t.oem} ${t.model}, ${format(t.powerKw)} kW · ${t.municipality}. GSRN ${t.id}. Compare the turbine at ${t.lat}, ${t.lng} with the scene. Close this panel to inspect it; reopen to save your framing.`;$('candidate-details').hidden=false;
    clearMap();revealMap(t);$('save-candidate').disabled=false;$('host-status').textContent='Candidate ready. Close this panel, inspect the scene, then reopen to save. Visibility must be checked by you.';
    toast('Candidate loaded behind this panel. Close it to inspect the turbine.');
  }catch(error){$('host-status').textContent=error.message;toast(error.message);}finally{setBusy(false);}
}
function saveCandidate(){
  if(!state.candidate||!panorama||state.busy)return;
  const camera={...state.candidate.camera,...panorama.getPov(),zoom:panorama.getZoom()};
  state.pack=state.pack.filter(r=>r.turbineId!==camera.turbineId);state.pack.push(camera);saveStorage('tg-pack',state.pack);updatePack();$('save-candidate').disabled=true;$('host-status').textContent='Scene saved. Find another candidate or close setup and play Street View.';toast('Checked scene saved with your current camera framing.');
}
async function boot(){
  initMap();updateDots();setFieldsDisabled(true);
  try{const response=await fetch('./data/turbines.json');if(!response.ok)throw new Error('Register request failed.');const data=await response.json();state.turbines=data.turbines;state.byId=new Map(data.turbines.map(t=>[t.id,t]));
    $('data-summary').textContent=`${format(data.turbines.length)} TURBINES · REGISTER JAN 2025`;
    $('oem-options').replaceChildren(...[...new Set(data.turbines.map(t=>t.oem))].sort().map(oem=>{const option=document.createElement('option');option.value=oem;return option;}));
    const saved=readStorage('tg-pack',[]);if(saved.length){try{state.pack=validatePack({version:1,rounds:saved},new Set(state.byId.keys()));}catch{toast('Saved pack could not be read. Import a valid pack in Host setup.');}}
    setDemo(data.turbines.find(t=>t.oem==='Vestas'&&t.rotorDiameterM>=80)||data.turbines[0]);updatePack();
  }catch(error){showMessage('The turbine register could not load. Start the local server and open http://localhost:5173, rather than opening index.html directly.');toast(error.message);}
  try{$('api-key').value=sessionStorage.getItem('tg-google-key')||'';}catch{}
  // The optional local server supplies a key from process memory. Static hosting
  // has no runtime config; it deliberately never bundles a credential.
  if(!$('api-key').value){try{const response=await fetch('./runtime-config.json',{cache:'no-store'});if(response.ok){const config=await response.json();if(typeof config.googleMapsKey==='string')$('api-key').value=config.googleMapsKey;}}catch{}}
  $('find-candidate').disabled=true;
}
$('practice-button').onclick=()=>startGame('practice');$('street-button').onclick=()=>startGame('street');$('guess-form').onsubmit=submitGuess;
$('host-button').onclick=()=>$('host-dialog').showModal();$('help-button').onclick=()=>$('help-dialog').showModal();$('leaderboard-button').onclick=showLeaderboard;
document.querySelectorAll('.close-dialog').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('connect-google').onclick=connectGoogle;$('find-candidate').onclick=findCandidate;$('save-candidate').onclick=saveCandidate;
$('export-pack').onclick=()=>download('turbine-guessr-rounds.json',{version:1,sourceSnapshot:'2025-01',rounds:state.pack});
$('export-scores').onclick=()=>download('turbine-guessr-scores.json',readStorage('tg-scores',[]));
$('clear-pack').onclick=()=>{if(state.active)return toast('Finish the active game before changing its pack.');if(!state.pack.length||!confirm('Clear all saved scenes from this browser? Export first to keep a copy.'))return;state.pack=[];saveStorage('tg-pack',[]);updatePack();toast('Round pack cleared.');};
$('import-pack').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{if(state.active)throw new Error('Finish the current game before importing a new pack.');if(file.size>200000)throw new Error('Round pack file is too large.');const pack=validatePack(JSON.parse(await file.text()),new Set(state.byId.keys()));state.pack=pack;saveStorage('tg-pack',pack);updatePack();toast(`Imported ${pack.length} checked scenes.`);}catch(error){toast(`Import failed: ${error.message}`);}finally{event.target.value='';}};
$('skip-scene').onclick=()=>{$('host-dialog').showModal();$('host-status').textContent='This saved panorama is unavailable. Find and save a replacement for this turbine, then start a new game.';$('candidate-id').value=current()?.id||'';};
$('zoom-in').onclick=()=>changeZoom(1);$('zoom-out').onclick=()=>changeZoom(-1);$('reset-view').onclick=resetView;
$('viewer').addEventListener('pointerdown',e=>{if(!$('pano').hidden||e.target.closest('button'))return;drag={x:e.clientX,y:e.clientY,px:panX,py:panY};$('viewer').setPointerCapture(e.pointerId);});
$('viewer').addEventListener('pointermove',e=>{if(!drag)return;panX=Math.max(-180,Math.min(180,drag.px+(e.clientX-drag.x)*.5));panY=Math.max(-60,Math.min(60,drag.py+(e.clientY-drag.y)*.3));transformDemo();});
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('viewer').addEventListener(event,()=>drag=null);
$('viewer').addEventListener('wheel',e=>{if(!$('pano').hidden)return;e.preventDefault();changeZoom(e.deltaY>0?-1:1);},{passive:false});
$('viewer').addEventListener('keydown',e=>{if(!$('pano').hidden)return;const keys={ArrowLeft:[20,0],ArrowRight:[-20,0],ArrowUp:[0,10],ArrowDown:[0,-10]};if(keys[e.key]){e.preventDefault();panX=Math.max(-180,Math.min(180,panX+keys[e.key][0]));panY=Math.max(-60,Math.min(60,panY+keys[e.key][1]));transformDemo();}else if(e.key==='+'||e.key==='=')changeZoom(1);else if(e.key==='-')changeZoom(-1);});
boot();
