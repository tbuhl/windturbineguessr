import {scoreRound, seededShuffle, bearing, distanceKm, validatePack, candidateOrder, matchesScope, matchesOem, normalizeOem, locationLabel} from './core.js';
import {landscape} from './landscape.js';
import {GameSessions, randomId, newGameCode} from './sessions.js';
import {buildCatalogue} from './catalogue.js';
import {renderLeaderboard} from './leaderboard.js';

const $ = id => document.getElementById(id);
const escape = v => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format = n => Math.round(n).toLocaleString('en-GB');
const state = {turbines:[], byId:new Map(), sources:{}, scope:'DK', oemFilter:'', roundSeconds:180, deadline:null, revision:0, pack:[], active:false, mode:'practice', rounds:[], index:0, results:[], guess:null, submitted:false, google:false, candidate:null, busy:false, hostBusy:false, viewToken:0, packKey:'', seed:'', team:'', room:null, playerId:randomId(), confirmMissing:false};
const sessions = new GameSessions();
let map, guessMarker, resultLayers=[], reviewMap, reviewMapLayers=[], panorama, hostPanorama, reviewPanorama, reviewLockedPano=null, review=null, hostLockedPano=null, lockedPano=null, googlePromise, toastTimer, roundTimer, leaderboardTimer, leaderboardLoading=false;
let scoreQueue=Promise.resolve();
let panX=0, panY=0, demoZoom=1, drag=null;
let revealFit=null, consolePinned=false, collapseTimer, swallowClick=false;
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const turbineIcon='<svg viewBox="0 0 40 52" width="40" height="52"><path d="M18.6 14 16.5 50h7L21.4 14Z" fill="#fff" stroke="#183d35" stroke-width="1.5"/><g class="rotor" fill="#fff" stroke="#183d35" stroke-width="1.5" stroke-linejoin="round">'+[0,120,240].map(a=>`<path transform="rotate(${a} 20 14)" d="M20 14 17.8 1h4.4Z"/>`).join('')+'</g><circle cx="20" cy="14" r="3.2" fill="#ff8a4c" stroke="#183d35"/></svg>';
// Each answer: key, label for warnings, whether it is filled, and the box to outline.
const answers=[['pin','map pin',()=>!!state.guess,()=>$('map-wrap')],['oem','OEM',()=>!!$('oem').value.trim(),()=>$('oem').closest('label')],['power','rated power',()=>Number($('power').value)>0,()=>$('power').closest('label')],['rotor','rotor diameter',()=>Number($('rotor').value)>0,()=>$('rotor').closest('label')]];
function missingAnswers(){return answers.filter(answer=>!answer[2]());}
function updateAnswerState(nudge=false){
  const live=state.active&&!state.submitted,missing=missingAnswers();
  for(const [,,done,box] of answers){const el=box(),filled=done();el.classList.toggle('missing',live&&!filled);el.classList.toggle('answered',live&&filled);el.classList.remove('nudge');if(nudge&&!filled){void el.offsetWidth;el.classList.add('nudge');}}
  if(!missing.length)state.confirmMissing=false;
  $('answer-count').textContent=`${answers.length-missing.length} / ${answers.length}`;
  $('mini-status').innerHTML=`<span>⌖ ${missing.length?`${missing.length} unanswered`:'Ready to lock in'}</span><em>${answers.length-missing.length} / ${answers.length}</em>`;$('mini-status').classList.toggle('missing',missing.length>0);
  $('answer-status').hidden=!live;$('answer-status').classList.toggle('complete',!missing.length);
  $('answer-status').textContent=missing.length?`Not answered: ${missing.map(answer=>answer[1]).join(' · ')}`:'All four answered. Lock it in!';
  $('submit-guess').classList.toggle('confirm',live&&state.confirmMissing);
  $('submit-label').textContent=live&&state.confirmMissing?`Submit anyway · ${missing.length} unanswered`:'Lock in your guess';
}
function countTo(el,to,html=format,ms=900){
  const from=Number(el.dataset.value||0);el.dataset.value=to;
  if(from===to||calm()){el.innerHTML=html(to);return;}
  const start=performance.now();
  const step=now=>{if(Number(el.dataset.value)!==to)return;const p=Math.min(1,Math.max(0,(now-start)/ms));el.innerHTML=html(from+(to-from)*(1-(1-p)**3));if(p<1)requestAnimationFrame(step);};
  requestAnimationFrame(step);
}
function confetti(count=130){
  if(calm())return;
  const canvas=$('confetti'),ctx=canvas.getContext('2d'),w=canvas.width=canvas.offsetWidth,h=canvas.height=canvas.offsetHeight,colors=['#ff8a4c','#5eead4','#ffd166','#4ade80','#ffffff'];
  const bits=Array.from({length:count},()=>({x:w/2+(Math.random()-.5)*w*.3,y:h*.5,vx:(Math.random()-.5)*20,vy:-Math.random()*16-4,size:6+Math.random()*7,spin:Math.random()*6,color:colors[Math.floor(Math.random()*colors.length)]}));
  const start=performance.now();
  const frame=now=>{const t=(now-start)/1000;ctx.clearRect(0,0,w,h);if(t>3.2)return;for(const b of bits){b.vy+=.35;b.vx*=.99;b.x+=b.vx;b.y+=b.vy;b.spin+=.2;ctx.save();ctx.translate(b.x,b.y);ctx.rotate(b.spin);ctx.globalAlpha=Math.max(0,1-t/3.2);ctx.fillStyle=b.color;ctx.fillRect(-b.size/2,-b.size/4,b.size,b.size/2);ctx.restore();}requestAnimationFrame(frame);};
  requestAnimationFrame(frame);
}
function splash(text){const el=$('round-splash');el.textContent=text;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');}
function verdict(total){return total>=9000?'FULL RATED POWER':total>=7000?'STRONG GALE':total>=4500?'FRESH BREEZE':total>=2000?'LIGHT AIR':'DEAD CALM';}
function openLobby(){$('stage').classList.add('lobby-open');}
function closeLobby(){$('stage').classList.remove('lobby-open');}
function setMapSize(size){size=Math.max(1,Math.min(3,Number(size)||2));$('guess-console').dataset.size=size;$('map-smaller').disabled=size===1;$('map-larger').disabled=size===3;}
function collapseConsole(delay=450){clearTimeout(collapseTimer);collapseTimer=setTimeout(()=>{const box=$('guess-console');if(!consolePinned&&!box.matches(':hover')&&!$('guess-form').contains(document.activeElement))box.classList.remove('expanded');},delay);}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5500);}
function readStorage(key, fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function saveStorage(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{toast('Browser storage is unavailable. Export your pack or scores to keep them.');return false;}}
function showMessage(message){$('viewer-message').textContent=$('lobby-status').textContent=message;$('viewer-message').hidden=!message;}
function setBusy(busy){state.busy=busy;$('street-button').disabled=busy;$('join-button').disabled=busy;$('practice-button').disabled=busy;}
function setHostBusy(busy){state.hostBusy=busy;$('find-candidate').disabled=busy||!state.google;$('save-candidate').disabled=busy||!state.candidate;}
function updatePack(){ $('pack-count').textContent=`${state.pack.length} checked scene${state.pack.length===1?'':'s'}`;$('export-pack').disabled=!state.pack.length; }
function updateOemCount(){
  const count=state.turbines.filter(t=>matchesScope(t,$('pool').value)&&matchesOem(t,$('oem-filter').value)).length;
  $('oem-pool-count').textContent=`${format(count)} turbine candidates in this location pool${$('oem-filter').value?` for ${$('oem-filter').value}`:''}. Street View coverage still needs checking.`;
}
function stopRoundTimer(){clearInterval(roundTimer);roundTimer=null;state.deadline=null;document.body.classList.remove('urgent');}
function tickRoundTimer(){
  if(!state.active||state.submitted||state.deadline===null)return;
  const seconds=Math.max(0,Math.ceil((state.deadline-Date.now())/1000));
  $('timer-value').textContent=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  $('round-timer').classList.toggle('urgent',seconds<=20);document.body.classList.toggle('urgent',seconds<=20);
  $('round-timer').style.setProperty('--left',Math.max(0,(state.deadline-Date.now())/(state.roundSeconds*1000)));
  if(seconds<=20&&$('timer-warning').hidden){$('timer-warning').innerHTML='Time is running out! <strong id="warning-seconds" role="timer" aria-live="off">20</strong> seconds left. Lock in your guesses.';$('timer-warning').hidden=false;}
  if($('warning-seconds'))$('warning-seconds').textContent=seconds;
  if(seconds===0&&!state.busy)submitGuess({preventDefault(){}},true);
}
function startRoundTimer(){stopRoundTimer();state.deadline=Date.now()+state.roundSeconds*1000;$('round-timer').hidden=false;tickRoundTimer();roundTimer=setInterval(tickRoundTimer,250);}
function progressEntry(){return {playerId:state.playerId,team:state.team,seed:state.seed,mode:state.mode,pack:state.packKey,rounds:state.rounds.length,completedRounds:state.results.length,currentRound:state.submitted||!state.active?null:state.index+1,revision:++state.revision,location:state.results.reduce((s,r)=>s+r.score.location,0),knowledge:state.results.reduce((s,r)=>s+r.score.knowledge,0),date:new Date().toISOString()};}
function publishProgress(entry=progressEntry()){
  const room=state.room;if(!room)return Promise.resolve();
  scoreQueue=scoreQueue.catch(()=>{}).then(()=>sessions.saveScore(room,entry));
  scoreQueue.catch(error=>toast(`Shared score update failed: ${error.message}. The next update will retry your total.`));
  return scoreQueue;
}
function scoreboardUrl(){const url=new URL('scoreboard.html',location.href);const code=state.room?.code||$('seed').value.trim().toUpperCase();if(code)url.searchParams.set('game',code);return url.href;}
function current(){return state.rounds[state.index]?.turbine;}
function recentLocations(){return [...readStorage('tg-played',[]),...readStorage('tg-rejected',[])];}
function rememberLocations(key,turbines){const previous=readStorage(key,[]);const incoming=turbines.map(t=>({id:t.id,lat:t.lat,lng:t.lng,siteKey:t.siteKey}));saveStorage(key,[...previous.filter(t=>!incoming.some(n=>n.id===t.id)),...incoming].slice(-150));}
function resetMapView(){if(map)state.scope==='DK'?map.setView([56.15,10.5],6):map.setView([40,5],2);}
function sourceNote(t){const source=state.sources[t.sourceKey];return source?`${source.title} · ${t.upstream||''} · ${source.retrievedAt||''} · record ${t.sourceId}`:`Danish register · January 2025 · row ${t.sourceRow} · GSRN ${t.id}`;}
function saveRoundHistory(t,guess,score){
  const scene=state.rounds[state.index]?.scene;
  const camera=state.mode==='street'&&panorama?{panoId:panorama.getPano(),...panorama.getPov(),zoom:panorama.getZoom(),panoLat:scene?.panoLat,panoLng:scene?.panoLng}:null;
  const entry={date:new Date().toISOString(),gameCode:state.seed,round:state.index+1,mode:state.mode,turbine:{...t},source:sourceNote(t),camera,guess,score};
  saveStorage('tg-round-history',[entry,...readStorage('tg-round-history',[])].slice(0,100));
}
function showRoundHistory(){
  const entries=readStorage('tg-round-history',[]);
  $('history-content').innerHTML=entries.length?entries.map(e=>{
    const camera=e.camera;
    const link=camera?`https://www.google.com/maps/@?api=1&map_action=pano&pano=${encodeURIComponent(camera.panoId)}&heading=${encodeURIComponent(camera.heading)}&pitch=${encodeURIComponent(camera.pitch)}`:null;
    return `<details class="history-entry"><summary>${escape(e.gameCode)} · round ${e.round} · ${escape(e.turbine.oem)} · ${escape(locationLabel(e.turbine))}</summary><p><b>ID ${escape(e.turbine.id)}</b><br>${escape(e.date)}<br>${escape(e.source)}<br>Scored answers: ${escape(e.turbine.oem)}, ${format(e.turbine.powerKw)} kW, ${escape(e.turbine.rotorDiameterM)} m rotor.<br>Turbine coordinates: ${escape(e.turbine.lat)}, ${escape(e.turbine.lng)}.</p>${link?`<a href="${escape(link)}" target="_blank" rel="noreferrer">Open the played panorama ↗</a>`:''}</details>`;
  }).join(''):'<p>No saved rounds yet. Completed rounds will appear here, including the source ID and panorama link. Earlier rounds played before this update cannot be recovered.</p>';
  if(!$('history-dialog').open)$('history-dialog').showModal();
}
function setFieldsDisabled(value){for(const id of ['oem','power','rotor'])$(id).disabled=value;}
function updateScores(){const totals=state.results.reduce((a,r)=>({location:a.location+r.score.location,knowledge:a.knowledge+r.score.knowledge,total:a.total+r.score.total}),{location:0,knowledge:0,total:0});for(const key of ['location','knowledge','total'])countTo($(key+'-score'),totals[key],value=>`${format(value)} <em>pts</em>`);countTo($('hud-score'),totals.total);}
function updateDots(){ $('round-dots').innerHTML=Array.from({length:state.rounds.length||5},(_,i)=>`<span class="${i<state.results.length?'done':i===state.index&&state.active?'current':''}"></span>`).join(''); }
function setDemo(turbine,index=0){state.viewToken++;lockedPano=null;if(panorama)panorama.setVisible(false);$('pano').hidden=true;$('viewer').classList.remove('google');$('scene').hidden=false;$('scene').innerHTML=landscape(turbine,index);$('practice-badge').hidden=false;$('target-label').hidden=false;$('view-mode').textContent='ILLUSTRATED PRACTICE';$('scene-note').textContent='Illustration only: no real location or turbine-identification clues.';showMessage('');resetView();}
function transformDemo(){$('scene').style.transform=`translate(${panX}px,${panY}px) scale(${demoZoom})`;$('target-label').hidden=panX!==0||panY!==0||demoZoom!==1;$('compass').style.transform=`rotate(${-panX/8}deg)`;}
function resetView(){if(state.google&&lockedPano&&panorama&& !$('pano').hidden){const r=state.rounds[state.index]?.scene;if(r){panorama.setPov({heading:r.heading,pitch:r.pitch});panorama.setZoom(r.zoom);}return;}panX=panY=0;demoZoom=1;transformDemo();}
function changeZoom(amount){if(!$('pano').hidden&&panorama){panorama.setZoom(Math.max(0,Math.min(5,panorama.getZoom()+amount)));}else{demoZoom=Math.max(1,Math.min(2.6,demoZoom+amount*.2));transformDemo();}}
function initMap(){
  if(!window.L){$('map').textContent='Map library unavailable. Reload the page.';return;}
  map=L.map('map',{worldCopyJump:true,minZoom:2,maxZoom:19}).setView([40,5],2);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  // Keep the map centred while the console grows or shrinks around it.
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>{map.invalidateSize();revealFit?.();}).observe($('map'));
  map.on('click',e=>{if(!state.active||state.submitted||state.busy||swallowClick)return;state.guess={lat:e.latlng.lat,lng:((e.latlng.lng+180)%360+360)%360-180};if(guessMarker)map.removeLayer(guessMarker);guessMarker=L.marker(e.latlng,{icon:L.divIcon({className:'pin-wrap',html:'<span class="guess-pin"></span>',iconSize:[22,22],iconAnchor:[11,11]})}).addTo(map);$('map-hint').textContent='Pin placed. Click again to adjust your guess.';state.confirmMissing=false;updateAnswerState();});
}
function clearMap(){if(!map)return;if(guessMarker){map.removeLayer(guessMarker);guessMarker=null;}resultLayers.forEach(l=>map.removeLayer(l));resultLayers=[];revealFit=null;resetMapView();$('map-hint').textContent='⌖ Click the map to place your guess';}
async function startGame(mode, joinOnly=false){
  if(state.busy)return;
  if(!state.turbines.length)return toast('The turbine register has not loaded yet.');
  if(state.active&&!state.submitted&&!confirm('Start a new game and discard this unfinished game?'))return;
  let code=$('seed').value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,40);
  const routeSeed=randomId();
  const scope=$('pool').value, oemFilter=$('oem-filter').value, roundSeconds=Number($('round-minutes').value)*60;
  if(!joinOnly&&(!Number.isInteger(roundSeconds)||roundSeconds<30||roundSeconds>1800))return toast('Set a round time between 0.5 and 30 minutes in Host setup.');
  if(!joinOnly&&state.turbines.filter(t=>matchesScope(t,scope)&&matchesOem(t,oemFilter)).length<5)return toast('This OEM and location pool has fewer than five turbines. Choose another manufacturer or a wider location pool.');
  if(scope==='international'&&!state.turbines.some(t=>t.countryCode!=='DK'))return toast('International data is quarantined pending independent verification. Please use Denmark.');
  let room=null, rounds;
  setBusy(true);
  try {
    if(mode==='street'){
      if(joinOnly){if(!code)throw new Error('Enter the host’s game code to join.');room=await sessions.getRoom(code);if(!room)throw new Error('Game not found. Open the host’s Participants URL and wait for the host to approve all five locations and start the game.');}
      if(!state.google){const key=$('api-key').value.trim()||await sessions.getKey();if(key)$('api-key').value=key;const connected=await connectGoogle();if(!connected){$('host-status').textContent='The host connects Google Maps once here. Participants on the shared local server receive that connection automatically.';if(!$('host-dialog').open)$('host-dialog').showModal();return;}}
      // Starting always makes a new session. Only Join game reopens a room.
      if(!joinOnly){if(!code||await sessions.getRoom(code))code=newGameCode();$('seed').value=code;}
      if(!room){
        // Every new game is reviewed before its route is shared with players.
        const saved=readStorage('tg-pack',[]);if(saved.length)state.pack=validatePack({version:1,rounds:saved},new Set(state.byId.keys()));
        const prepared=$('use-pack').checked?seededShuffle(state.pack.filter(scene=>matchesScope(state.byId.get(scene.turbineId),scope)&&matchesOem(state.byId.get(scene.turbineId),oemFilter)),routeSeed).slice(0,5):[];
        const scenes=prepared.length===5?prepared:await generateScenes(routeSeed,prepared,scope,oemFilter);
        const approved=await reviewScenes(code,scenes,scope,oemFilter);
        if(!approved){showMessage('Game preparation cancelled. Choose New game when you are ready to check the locations.');if(!state.active)openLobby();return;}
        room=await sessions.createRoom(code,approved,scope,{roundSeconds,oemFilter});
      }
      if(room.rounds.some(scene=>!state.byId.has(scene.turbineId)))throw new Error('This game contains unverified international data. The host must create a new Denmark game.');
      const scenes=validatePack(room,new Set(state.byId.keys()));
      rounds=scenes.map(scene=>({scene,turbine:state.byId.get(scene.turbineId)}));
    }else{code=newGameCode();rounds=candidateOrder(state.turbines,routeSeed,{scope,oem:oemFilter,recent:recentLocations()}).slice(0,5).map(turbine=>({turbine}));}
    stopRoundTimer();state.revision=0;state.viewToken++;state.mode=mode;state.seed=code;state.team=$('team').value.trim()||'Anonymous wind nerds';state.room=room;
    state.packKey=room?.id||'register-2025-01';state.rounds=rounds;state.index=0;state.results=[];state.active=true;state.submitted=false;
    state.scope=room?.scope||scope;state.oemFilter=room?.oemFilter??oemFilter;state.roundSeconds=room?.roundSeconds??roundSeconds;
    $('oem-filter').value=state.oemFilter;$('round-minutes').value=state.roundSeconds/60;
    $('oem-filter').disabled=$('round-minutes').disabled=true;
    rememberLocations('tg-played',rounds.map(r=>r.turbine));
    $('seed').value=code;$('pool').value=state.scope;$('pool').disabled=$('seed').disabled=$('team').disabled=true;
    $('session-banner').hidden=!room;
    $('session-status').textContent=room?`Game ${code} · ${rounds.length} shared scenes · ${state.roundSeconds/60} min per round${state.oemFilter?` - ${state.oemFilter} only`:''} - each team plays at its own pace${sessions.server?'':' · same-browser mode; use the Python server for separate devices'}`:'';
    $('stage').classList.add('has-game');closeLobby();
    updateScores();await loadRound();
  }catch(error){toast(error.message);if(!state.active){showMessage(error.message);openLobby();}}finally{setBusy(false);}
}
async function loadRound(){
  stopRoundTimer();$('round-timer').hidden=true;$('timer-warning').hidden=true;
  $('stage').classList.remove('revealed');state.confirmMissing=false;
  state.submitted=false;state.guess=null;publishProgress();clearMap();$('guess-form').reset();setFieldsDisabled(false);updateAnswerState();$('result').hidden=true;$('skip-scene').hidden=true;$('submit-guess').disabled=true;
  $('round-label').textContent=`Round ${state.index+1} of ${state.rounds.length}`;$('mode-label').textContent=state.mode==='practice'?'Illustrated practice · real register data':`Street View · ${state.team}`;
  $('scene-tag').textContent=`${state.scope==='DK'?'DK':'WORLD'} / ${String(state.index+1).padStart(2,'0')}`;
  updateDots();splash(`Round ${state.index+1}`);
  const t=current();
  if(state.mode==='practice'){setDemo(t,state.index);$('submit-guess').disabled=false;startRoundTimer();}
  else{const ok=await showStreet(state.rounds[state.index].scene);if(ok&&state.active&&!state.submitted){$('submit-guess').disabled=false;startRoundTimer();}else if(!ok)$('skip-scene').hidden=false;}
}
function revealMap(t){
  if(!map)return;
  resultLayers.push(L.marker([t.lat,t.lng],{icon:L.divIcon({className:'answer-marker',html:turbineIcon,iconSize:[40,52],iconAnchor:[20,50]})}).addTo(map).bindTooltip('Actual turbine',{direction:'top',offset:[0,-48]}));
  if(state.guess){resultLayers.push(L.polyline([[state.guess.lat,state.guess.lng],[t.lat,t.lng]],{color:'#ff8a4c',weight:3,dashArray:'8 8',className:'guess-line'}).addTo(map));revealFit=()=>map.fitBounds([[state.guess.lat,state.guess.lng],[t.lat,t.lng]],{padding:[50,50],maxZoom:13,animate:false});}
  else revealFit=()=>map.setView([t.lat,t.lng],12,{animate:false});
  // Refitted by the map's ResizeObserver while the reveal panel grows.
  revealFit();
}
function submitGuess(event,timedOut=false,force=false){
  event.preventDefault();if(!state.active||state.submitted||state.busy)return;
  timedOut=timedOut||(state.deadline!==null&&Date.now()>=state.deadline);
  // A first press with blanks only warns; pressing again submits them for zero.
  const missing=missingAnswers();
  if(missing.length&&!timedOut&&!force&&!state.confirmMissing){state.confirmMissing=true;updateAnswerState(true);toast(`Not answered yet: ${missing.map(answer=>answer[1]).join(', ')}. Press again to lock in anyway; blanks score zero.`);return;}
  const t=current(),guess={position:state.guess,oem:$('oem').value,power:$('power').value,rotor:$('rotor').value};
  stopRoundTimer();$('toast').hidden=true;
  $('timer-warning').hidden=!timedOut;if(timedOut){$('timer-warning').textContent='Time is up. Your current answers have been submitted.';$('timer-value').textContent='0:00';}
  state.submitted=true;const score=scoreRound(t,guess,state.scope);state.results.push({turbineId:t.id,score,guess});setFieldsDisabled(true);$('submit-guess').disabled=true;updateAnswerState();$('stage').classList.add('revealed');revealMap(t);updateScores();updateDots();
  saveRoundHistory(t,guess,score);
  const final=state.index===state.rounds.length-1;
  const away=score.distance===null?'No map pin placed':`${score.distance<1?`${Math.round(score.distance*1000)} m`:`${score.distance.toFixed(1)} km`} away`;
  const tile=([label,answer,note,points,max])=>`<div class="${points>=max*.9?'great':points?'':'zero'}">${escape(label)}<strong>${escape(answer)}</strong><small>${escape(note)}</small><small>${format(points)} / ${format(max)} pts</small><div class="score-bar"><i style="--p:${Math.round(points/max*100)}%"></i></div></div>`;
  $('result').innerHTML=`<div class="result-top"><div><p class="eyebrow">${final?'GAME COMPLETE':'THE REVEAL'} · ROUND ${state.index+1} · <span class="result-verdict">${verdict(score.total)}</span></p><h2>${escape(t.oem)}</h2><p>${escape(locationLabel(t))}${final?` · <b>Game total ${format(state.results.reduce((sum,r)=>sum+r.score.total,0))} pts</b>`:''}</p></div><div class="result-total"><span id="result-total">0</span> <small>/ 10,000 pts</small></div></div><div class="result-breakdown">${[['Location',away,score.distance===null?'Your guess: —':'From your pin',score.location,5000],['OEM',t.oem,`Your guess: ${guess.oem||'—'}`,score.parts.oem,2000],['Rated power',`${format(t.powerKw)} kW`,`Your guess: ${guess.power?`${guess.power} kW`:'—'}`,score.parts.power,1500],['Rotor diameter',`${t.rotorDiameterM.toLocaleString('en-GB')} m`,`Your guess: ${guess.rotor?`${guess.rotor} m`:'—'}`,score.parts.rotor,1500]].map(tile).join('')}</div><div class="result-actions">${final?'<button class="outline-button" id="to-lobby">Back to lobby</button>':''}<button class="dark-button" id="next-round">${final?'Play again':'Next turbine'} ↗</button></div><p class="field-note">${escape(sourceNote(t))}${state.sources[t.sourceKey]?` <a href="${escape(state.sources[t.sourceKey].url)}" target="_blank" rel="noreferrer">Source</a>`:''}</p>`;
  $('result').hidden=false;countTo($('result-total'),score.total,format,1400);
  if(final||score.total>=7000)confetti(final?220:130);
  $('next-round').onclick=()=>{if(final)startGame(state.mode);else{state.index++;loadRound();$('viewer').scrollIntoView({behavior:'smooth',block:'center'});}};
  if(final){$('to-lobby').onclick=openLobby;state.active=false;$('pool').disabled=$('seed').disabled=$('team').disabled=$('oem-filter').disabled=$('round-minutes').disabled=false;saveFinishedGame();}
  if(!final)publishProgress();
  $('result').scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function saveFinishedGame(){
  const entry=progressEntry();
  const entries=readStorage('tg-scores',[]);entries.push(entry);saveStorage('tg-scores',entries.slice(-100));
  try{if(state.room)await publishProgress(entry);toast(`Game complete. ${state.team} added to ${state.room?'the game':'this device’s'} leaderboard.`);}catch(error){toast(`Score saved on this device, but shared leaderboard failed: ${error.message}`);}
}
async function refreshLeaderboard(){
  if(leaderboardLoading)return;leaderboardLoading=true;
  try{const room=state.room?await sessions.getRoom(state.room.code):null;
    if(state.room&&!room)throw new Error('Game not found. The server may have restarted.');
    $('leaderboard-content').innerHTML=renderLeaderboard(state.room?room.scores||[]:readStorage('tg-scores',[]));
    $('leaderboard-status').textContent=`${state.room?`Game ${state.room.code} - live scores`:'Scores on this device'} - updated ${new Date().toLocaleTimeString()}`;
  }catch(error){$('leaderboard-status').textContent=`Could not refresh scores: ${error.message}. Retrying...`;}finally{leaderboardLoading=false;}
}
function showLeaderboard(){
  if(!$('leaderboard-dialog').open)$('leaderboard-dialog').showModal();
  $('open-live-scores').href=scoreboardUrl();refreshLeaderboard();
  clearInterval(leaderboardTimer);leaderboardTimer=setInterval(refreshLeaderboard,2000);
}
function download(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function connectGoogle(){
  const key=$('api-key').value.trim();if(!key){toast('The host needs to connect a Google Maps browser API key once.');return false;}
  if(state.google){await sessions.configureKey(key);return true;}
  $('connect-google').disabled=true;$('google-status').textContent='Connecting…';
  try{
    if(!googlePromise){googlePromise=new Promise((resolve,reject)=>{const script=document.createElement('script');const timeout=setTimeout(()=>reject(new Error('Google Maps did not respond. Check your connection and reload to retry.')),20000);window.__tgGoogleReady=()=>{clearTimeout(timeout);resolve();};window.gm_authFailure=()=>{state.google=false;lockedPano=null;showMessage('Google Maps authorization failed. Check API activation, billing and allowed website URLs.');$('google-status').textContent='Authorization failed';$('submit-guess').disabled=true;clearTimeout(timeout);reject(new Error('Google Maps rejected this key. Check billing, Maps JavaScript API and website restrictions.'));};script.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__tgGoogleReady`;script.async=true;script.onerror=()=>{clearTimeout(timeout);reject(new Error('Could not load Google Maps. Check your connection, then reload.'));};document.head.appendChild(script);});}
    await googlePromise;
    await google.maps.importLibrary('streetView');
    state.google=true;try{sessionStorage.setItem('tg-google-key',key);}catch{}
    await sessions.configureKey(key);
    $('google-status').textContent=sessions.server?'Connected · shared with participants on this server':'Connected · use the Python server for separate devices';
    $('find-candidate').disabled=false;toast('Street View connected. Close setup and choose New game or Join game.');return true;
  }catch(error){state.google=false;$('google-status').textContent=error.message;toast(error.message);return false;}finally{$('connect-google').disabled=false;}
}
function createPanorama(element, getLocked){
  const view=new google.maps.StreetViewPanorama(element,{visible:true,disableDefaultUI:true,linksControl:false,clickToGo:false,showRoadLabels:false,addressControl:false,enableCloseButton:false,fullscreenControl:false,zoomControl:true,panControl:true,zoomControlOptions:{position:google.maps.ControlPosition.LEFT_BOTTOM},panControlOptions:{position:google.maps.ControlPosition.LEFT_BOTTOM},motionTracking:false,motionTrackingControl:false,scrollwheel:true});
  view.addListener('pano_changed',()=>{const locked=getLocked();if(locked&&view.getPano()!==locked)view.setPano(locked);});
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>google.maps.event.trigger(view,'resize')).observe(element);
  return view;
}
function getPanorama(request){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Street View lookup timed out. Check your network and API access.')),12000);new google.maps.StreetViewService().getPanorama(request,(data,status)=>{clearTimeout(timer);status==='OK'?resolve(data):reject(new Error(status));});});}
async function resolveScene(scene){
  try{const data=await getPanorama({pano:scene.panoId});return {...scene,panoId:data.location.pano};}
  catch(error){if(error.message!=='ZERO_RESULTS'||!Number.isFinite(scene.panoLat)||!Number.isFinite(scene.panoLng))throw error;const data=await getPanorama({location:{lat:scene.panoLat,lng:scene.panoLng},radius:30});return {...scene,panoId:data.location.pano};}
}
function renderPanorama(view,scene){
  return new Promise((resolve,reject)=>{
    let listener;
    const timer=setTimeout(()=>{listener?.remove?.();reject(new Error('Street View did not finish loading. Check Maps JavaScript API, billing and allowed website URLs.'));},18000);
    const finish=()=>{const status=view.getStatus();if(!status)return;clearTimeout(timer);listener?.remove?.();status==='OK'?resolve():reject(new Error(`Street View could not display this scene (${status}).`));};
    listener=view.addListener('status_changed',finish);
    const same=view.getPano()===scene.panoId;
    view.setPano(scene.panoId);view.setPov({heading:scene.heading,pitch:scene.pitch});view.setZoom(scene.zoom);view.setVisible(true);google.maps.event.trigger(view,'resize');
    if(same)finish();
  });
}
async function showStreet(scene){
  const token=++state.viewToken;showMessage('Loading your fixed viewpoint…');
  try{
    const resolved=await resolveScene(scene);if(token!==state.viewToken)return false;
    // Give Google a visible, sized container before constructing its viewer.
    $('pano').hidden=false;$('scene').hidden=true;$('viewer').classList.add('google');$('practice-badge').hidden=true;$('target-label').hidden=true;
    lockedPano=resolved.panoId;if(!panorama)panorama=createPanorama($('pano'),()=>lockedPano);
    await renderPanorama(panorama,resolved);if(token!==state.viewToken)return false;
    $('view-mode').textContent='STREET VIEW';$('scene-note').textContent=`${scene.checked===false?'Automatic scene · turbine visibility not checked':'Host-checked scene'} · pan and zoom only`;
    showMessage('');return true;
  }catch(error){if(token!==state.viewToken)return false;showMessage(`${error.message} You can skip this round for zero points; other teams’ games will continue.`);return false;}
}
async function sceneNear(t){
  const data=await getPanorama({location:{lat:t.lat,lng:t.lng},radius:350,preference:google.maps.StreetViewPreference.NEAREST,source:google.maps.StreetViewSource.OUTDOOR});
  const position={lat:data.location.latLng.lat(),lng:data.location.latLng.lng()};
  return {turbineId:t.id,panoId:data.location.pano,panoLat:position.lat,panoLng:position.lng,heading:bearing(position,t),pitch:5,zoom:1,checked:false};
}
async function generateScenes(code,prepared=[],scope='world',oem=''){
  const scenes=[...prepared],chosen=prepared.map(scene=>state.byId.get(scene.turbineId));
  for(const t of candidateOrder(state.turbines,code,{scope,oem,recent:recentLocations()}).slice(0,160)){
    if(chosen.some(other=>(other.siteKey&&other.siteKey===t.siteKey)||distanceKm(other,t)<5))continue;
    showMessage(`Finding Street View locations… ${scenes.length} of 5 ready. This happens once for the whole game.`);
    try{scenes.push(await sceneNear(t));chosen.push(t);if(scenes.length===5)break;}
    catch(error){if(error.message!=='ZERO_RESULTS')throw error;}
  }
  if(scenes.length<5)throw new Error('Could not find five nearby Street View locations. Try another game code or prepare checked scenes in Host setup.');
  return scenes;
}
function reviewScenes(code,scenes,scope,oem=''){
  return new Promise(resolve=>{
    review={code,scope,oem,scenes:scenes.map(scene=>({...scene,checked:false})),index:0,rejected:new Set(),replacements:0,loading:false,ready:false,resolve};
    $('review-dialog').showModal();
    renderReviewScene();
  });
}
function updateReviewButtons(draft){
  $('approve-location').disabled=draft.loading||!draft.ready;
  $('replace-location').disabled=draft.loading;
  $('approve-location').textContent=draft.index===draft.scenes.length-1?'Approve & start game':'Approve & next';
}
function showReviewTargetMap(scene,turbine){
  if(!window.L)return;
  if(!reviewMap){reviewMap=L.map('review-map',{minZoom:10,maxZoom:19});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(reviewMap);}
  reviewMapLayers.forEach(layer=>reviewMap.removeLayer(layer));reviewMapLayers=[];
  const marker=(position,label,className)=>{const layer=L.marker(position,{icon:L.divIcon({className,iconSize:[17,17],iconAnchor:[8,8]})}).addTo(reviewMap).bindTooltip(label);reviewMapLayers.push(layer);return layer;};
  for(const other of state.turbines){if(other.id!==turbine.id&&distanceKm(other,turbine)<1)marker([other.lat,other.lng],`Other turbine: ${other.oem}`,'nearby-turbine-pin');}
  marker([turbine.lat,turbine.lng],`SCORED TARGET: ${turbine.oem}`,'guess-pin').openTooltip?.();
  if(Number.isFinite(scene.panoLat)&&Number.isFinite(scene.panoLng)){
    marker([scene.panoLat,scene.panoLng],'Street View camera','camera-pin');
    reviewMapLayers.push(L.polyline([[scene.panoLat,scene.panoLng],[turbine.lat,turbine.lng]],{color:'#dc8053',weight:2,dashArray:'5 5'}).addTo(reviewMap));
    reviewMap.fitBounds([[scene.panoLat,scene.panoLng],[turbine.lat,turbine.lng]],{padding:[35,35],maxZoom:17});
  }else reviewMap.setView([turbine.lat,turbine.lng],16);
  reviewMap.invalidateSize?.();
}
async function renderReviewScene(){
  const draft=review;if(!draft)return;
  draft.loading=true;draft.ready=false;updateReviewButtons(draft);
  $('review-progress').textContent=`Location ${draft.index+1} of ${draft.scenes.length} · ${draft.index} approved`;
  $('review-status').textContent='Loading preview…';
  const t=state.byId.get(draft.scenes[draft.index].turbineId);
  $('review-target').textContent=`${t.oem} · ${format(t.powerKw)} kW · ${t.rotorDiameterM.toLocaleString('en-GB')} m rotor · ${locationLabel(t)}. Target coordinates: ${t.lat}, ${t.lng}.`;
  try{
    const resolved=await resolveScene(draft.scenes[draft.index]);if(review!==draft)return;
    draft.scenes[draft.index]={...resolved,checked:false};reviewLockedPano=resolved.panoId;
    showReviewTargetMap(resolved,t);
    if(!reviewPanorama)reviewPanorama=createPanorama($('review-pano'),()=>reviewLockedPano);
    await renderPanorama(reviewPanorama,resolved);if(review!==draft)return;
    draft.ready=true;$('review-status').textContent='Check the orange target pin against the panorama: this specific turbine is scored. A different machine nearby is not a valid match. Frame the target, then approve or replace.';
  }catch(error){if(review===draft)$('review-status').textContent=`${error.message} Replace this location to continue.`;}
  finally{if(review===draft){draft.loading=false;updateReviewButtons(draft);}}
}
async function replaceReviewScene(){
  const draft=review;if(!draft||draft.loading)return;
  draft.loading=true;updateReviewButtons(draft);
  draft.rejected.add(draft.scenes[draft.index].turbineId);
  rememberLocations('tg-rejected',[state.byId.get(draft.scenes[draft.index].turbineId)]);
  const other=draft.scenes.filter((_,i)=>i!==draft.index).map(scene=>state.byId.get(scene.turbineId));
  const candidates=candidateOrder(state.turbines,`${randomId()}:replacement:${++draft.replacements}`,{scope:draft.scope,oem:draft.oem,recent:recentLocations()});
  $('review-status').textContent='Finding a different turbine with Street View coverage…';
  try{
    let found=null,attempts=0;
    for(const t of candidates){
      if(draft.rejected.has(t.id)||other.some(previous=>(previous.siteKey&&previous.siteKey===t.siteKey)||distanceKm(previous,t)<5))continue;
      if(++attempts>80)break;
      try{found=await sceneNear(t);break;}catch(error){if(error.message!=='ZERO_RESULTS')throw error;}
      if(review!==draft)return;
    }
    if(review!==draft)return;
    if(!found)throw new Error('No alternative found. Try Replace location again.');
    draft.scenes[draft.index]=found;
    await renderReviewScene();
  }catch(error){if(review===draft)$('review-status').textContent=error.message;}
  finally{if(review===draft){draft.loading=false;updateReviewButtons(draft);}}
}
function finishReview(scenes){
  const draft=review;if(!draft)return;
  review=null;reviewLockedPano=null;if(reviewPanorama)reviewPanorama.setVisible(false);
  $('review-dialog').close();draft.resolve(scenes);
}
function approveReviewScene(){
  const draft=review;if(!draft||draft.loading||!draft.ready)return;
  const pov=reviewPanorama.getPov();
  draft.scenes[draft.index]={...draft.scenes[draft.index],heading:((pov.heading%360)+360)%360,pitch:pov.pitch,zoom:reviewPanorama.getZoom(),checked:true};
  draft.index++;
  if(draft.index===draft.scenes.length){finishReview(draft.scenes);return;}
  renderReviewScene();
}
async function findCandidate(){
  if(!state.google)return toast('Connect Google Maps first.');
  if(state.hostBusy)return;state.candidate=null;setHostBusy(true);$('host-status').textContent='Searching nearby outdoor Street View coverage…';
  try{
    const id=$('candidate-id').value.trim();if(id&&!state.byId.has(id))throw new Error('That GSRN is not in the playable register.');
    const options=id?[state.byId.get(id)]:candidateOrder(state.turbines.filter(t=>!state.pack.some(r=>r.turbineId===t.id)),randomId(),{scope:$('pool').value,oem:$('oem-filter').value,recent:recentLocations()}).slice(0,25);
    let found;
    for(const t of options){try{found={t,camera:await sceneNear(t)};break;}catch(error){if(error.message!=='ZERO_RESULTS')throw new Error(`Google Street View search failed (${error.message}). Check your key and API access.`);}}
    if(!found)throw new Error('No nearby outdoor imagery found. Try another turbine.');
    const {t,camera}=found;state.candidate={turbine:t,camera};hostLockedPano=camera.panoId;
    $('host-preview').hidden=false;
    if(!hostPanorama)hostPanorama=createPanorama($('host-pano'),()=>hostLockedPano);
    $('host-preview-status').textContent='Loading preview…';await renderPanorama(hostPanorama,camera);
    $('host-preview-status').textContent='Pan and zoom here, then Save this scene. The live player view is unchanged.';
    $('candidate-details').textContent=`Target: ${t.oem}, ${format(t.powerKw)} kW, ${t.rotorDiameterM.toLocaleString('en-GB')} m rotor · ${locationLabel(t)}. ID ${t.id}. Turbine coordinates: ${t.lat}, ${t.lng}.`;$('candidate-details').hidden=false;
    $('host-status').textContent='Preview ready. Check the correct turbine is visible, then save. This does not interrupt any team’s game.';
  }catch(error){state.candidate=null;$('host-status').textContent=error.message;toast(error.message);}finally{setHostBusy(false);}
}
function saveCandidate(){
  if(!state.candidate||!hostPanorama||state.hostBusy)return;
  const camera={...state.candidate.camera,...hostPanorama.getPov(),zoom:hostPanorama.getZoom(),checked:true};
  state.pack=state.pack.filter(r=>r.turbineId!==camera.turbineId);state.pack.push(camera);saveStorage('tg-pack',state.pack);updatePack();$('save-candidate').disabled=true;$('host-status').textContent='Scene saved to your pack. Enable Use saved scene pack to include it in a new game. Current games are unchanged.';toast('Checked scene saved. Current games are unchanged.');
}
async function boot(){
  setBusy(true);
  initMap();updateDots();setFieldsDisabled(true);
  try{const responses=await Promise.all([fetch('./data/turbines.json'),fetch('./data/international.json'),fetch('./data/international-verification.json'),fetch('./data/ventodyne.json')]);if(responses.some(response=>!response.ok))throw new Error('Turbine catalogue request failed.');const [data,international,verification,ventodyne]=await Promise.all(responses.map(response=>response.json()));
    state.sources={...international.sources,...ventodyne.sources};
    const catalogue=buildCatalogue(data,international,verification,ventodyne);
    state.turbines=catalogue.turbines;state.byId=new Map(state.turbines.map(t=>[t.id,t]));
    $('data-summary').textContent=`${format(state.turbines.length)} CANDIDATES · ${format(catalogue.documentedInternational)} TURBINEMAP`;
    const internationalCount=catalogue.verifiedInternational+catalogue.documentedInternational;
    $('pool').querySelector('option[value="international"]').disabled=!internationalCount;
    $('pool').querySelector('option[value="international"]').textContent=internationalCount?'Outside Denmark':'Outside Denmark — verification pending';
    $('pool').value='DK';resetMapView();
    $('data-quality-note').textContent=`Denmark uses your original register. International rounds use TurbineMap records with explicit OEM, operating status, rated power and rotor diameter. The old import remains quarantined. Source-complete records are not field-certified: the host still checks the specific target shown on the map.`;
    $('data-quality-note').hidden=false;
    $('credits-attribution').textContent=ventodyne.attribution;
    $('oem-options').replaceChildren(...[...new Set(state.turbines.map(t=>t.oem))].sort().map(oem=>{const option=document.createElement('option');option.value=oem;return option;}));
    const brands=new Map();for(const t of state.turbines){const key=normalizeOem(t.oem),label=brands.get(key);if(!label||t.oem.length<label.length)brands.set(key,t.oem);}
    $('oem-filter').append(...[...brands.values()].sort((a,b)=>a.localeCompare(b)).map(oem=>{const option=document.createElement('option');option.value=oem;option.textContent=oem;return option;}));
    updateOemCount();
    const saved=readStorage('tg-pack',[]);if(saved.length){try{const eligible=saved.filter(scene=>state.byId.has(scene.turbineId));state.pack=eligible.length?validatePack({version:1,rounds:eligible},new Set(state.byId.keys())):[];if(eligible.length!==saved.length){saveStorage('tg-pack',state.pack);toast('Unverified international scenes have been removed from the saved pack.');}}catch{toast('Saved pack could not be read. Import a valid pack in Host setup.');}}
    setDemo(data.turbines.find(t=>t.oem==='Vestas'&&t.rotorDiameterM>=80)||data.turbines[0]);updatePack();
    $('view-mode').textContent='READY TO PLAY';
    showMessage('New game opens a quick host visibility check. Participants enter the host’s game code and choose Join game. Practice uses illustrations.');
  }catch(error){showMessage('The turbine register could not load. Start the local server and open http://localhost:5173, rather than opening index.html directly.');toast(error.message);}
  try{$('api-key').value=sessionStorage.getItem('tg-google-key')||'';}catch{}
  const serverKey=await sessions.initialize();if(serverKey)$('api-key').value=serverKey;
  sessions.onKey=key=>{if(!state.google)$('api-key').value=key;};
  const joinCode=new URLSearchParams(location.search).get('game');
  $('seed').value=joinCode||newGameCode();
  if(joinCode){$('round-label').textContent=`Join game ${joinCode}`;$('mode-label').textContent='Enter your team name, then choose Join game';if(state.turbines.length)showMessage(`Game ${joinCode} is waiting. Enter your team name, then choose Join game.`);}
  $('find-candidate').disabled=true;
  setBusy(false);
}
$('practice-button').onclick=()=>startGame('practice');$('street-button').onclick=()=>startGame('street');$('join-button').onclick=()=>startGame('street',true);$('guess-form').onsubmit=submitGuess;
$('pool').onchange=()=>{if(!state.active){state.scope=$('pool').value;resetMapView();updateOemCount();}};
$('host-button').onclick=()=>$('host-dialog').showModal();$('help-button').onclick=()=>$('help-dialog').showModal();$('leaderboard-button').onclick=showLeaderboard;
$('history-button').onclick=showRoundHistory;
$('oem-filter').onchange=updateOemCount;
$('host-live-scores').onclick=()=>window.open(scoreboardUrl(),'_blank','noopener');
$('leaderboard-dialog').addEventListener('close',()=>clearInterval(leaderboardTimer));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tickRoundTimer();});
$('credits-button').onclick=()=>$('credits-dialog').showModal();
$('export-history').onclick=()=>download('turbine-guessr-round-history.json',readStorage('tg-round-history',[]));
document.querySelectorAll('.close-dialog').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('connect-google').onclick=connectGoogle;$('find-candidate').onclick=findCandidate;$('save-candidate').onclick=saveCandidate;
$('approve-location').onclick=approveReviewScene;$('replace-location').onclick=replaceReviewScene;
$('cancel-review').onclick=()=>finishReview(null);
$('review-dialog').addEventListener('cancel',event=>{event.preventDefault();finishReview(null);});
$('review-dialog').addEventListener('close',()=>{if(review)finishReview(null);});
$('export-pack').onclick=()=>download('turbine-guessr-rounds.json',{version:1,sourceSnapshot:'2025-01',rounds:state.pack});
$('export-scores').onclick=async()=>{try{const room=state.room?await sessions.getRoom(state.room.code):null;download('turbine-guessr-scores.json',room?.scores||readStorage('tg-scores',[]));}catch(error){toast(error.message);}};
$('clear-pack').onclick=()=>{if(!state.pack.length||!confirm('Clear saved scenes for future games? Games already running are unchanged.'))return;state.pack=[];saveStorage('tg-pack',[]);updatePack();toast('Pack cleared. Current games are unchanged.');};
$('import-pack').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{if(file.size>200000)throw new Error('Round pack file is too large.');const pack=validatePack(JSON.parse(await file.text()),new Set(state.byId.keys()));state.pack=pack;saveStorage('tg-pack',pack);updatePack();toast(`Imported ${pack.length} checked scenes for your next new game code.`);}catch(error){toast(`Import failed: ${error.message}`);}finally{event.target.value='';}};
$('skip-scene').onclick=()=>{if(!state.active||state.submitted||state.busy)return;state.guess=null;for(const id of ['oem','power','rotor'])$(id).value='';submitGuess({preventDefault(){}},false,true);$('skip-scene').hidden=true;};
$('copy-join-link').onclick=async()=>{const url=new URL('/',sessions.joinBaseUrl);url.searchParams.set('game',state.seed);try{await navigator.clipboard.writeText(url.href);toast('Join link copied. Send it to participants on the same network.');}catch{toast(`Join link: ${url.href}`);}};
window.addEventListener('storage',event=>{if(event.key==='tg-pack'){try{const saved=readStorage('tg-pack',[]);state.pack=saved.length?validatePack({version:1,rounds:saved},new Set(state.byId.keys())):[];updatePack();}catch{}}});
$('zoom-in').onclick=()=>changeZoom(1);$('zoom-out').onclick=()=>changeZoom(-1);$('reset-view').onclick=resetView;
$('viewer').addEventListener('pointerdown',e=>{if(!$('pano').hidden||e.target.closest('button'))return;drag={x:e.clientX,y:e.clientY,px:panX,py:panY};$('viewer').setPointerCapture(e.pointerId);});
$('viewer').addEventListener('pointermove',e=>{if(!drag)return;panX=Math.max(-180,Math.min(180,drag.px+(e.clientX-drag.x)*.5));panY=Math.max(-60,Math.min(60,drag.py+(e.clientY-drag.y)*.3));transformDemo();});
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('viewer').addEventListener(event,()=>drag=null);
$('viewer').addEventListener('wheel',e=>{if(!$('pano').hidden)return;e.preventDefault();changeZoom(e.deltaY>0?-1:1);},{passive:false});
$('viewer').addEventListener('keydown',e=>{if(!$('pano').hidden)return;const keys={ArrowLeft:[20,0],ArrowRight:[-20,0],ArrowUp:[0,10],ArrowDown:[0,-10]};if(keys[e.key]){e.preventDefault();panX=Math.max(-180,Math.min(180,panX+keys[e.key][0]));panY=Math.max(-60,Math.min(60,panY+keys[e.key][1]));transformDemo();}else if(e.key==='+'||e.key==='=')changeZoom(1);else if(e.key==='-')changeZoom(-1);});
for(const id of ['oem','power','rotor'])$(id).addEventListener('input',()=>{state.confirmMissing=false;updateAnswerState();});
$('nav-leaderboard').onclick=showLeaderboard;$('menu-button').onclick=openLobby;$('lobby-close').onclick=closeLobby;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('stage').matches('.has-game.lobby-open'))closeLobby();});
// The guess console grows while hovered, like a GeoGuessr map; pin it to keep it open.
$('guess-console').addEventListener('pointerenter',e=>{clearTimeout(collapseTimer);const box=$('guess-console');if(e.pointerType!=='mouse'&&!box.classList.contains('expanded')){swallowClick=true;setTimeout(()=>swallowClick=false,450);}box.classList.add('expanded');});
$('guess-console').addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')collapseConsole();});
$('guess-console').addEventListener('focusout',()=>collapseConsole());
$('guess-console').addEventListener('focusin',()=>{clearTimeout(collapseTimer);$('guess-console').classList.add('expanded');});
// Looking around the panorama minimizes the console to a small map. Capture phase,
// so Street View's own handlers cannot swallow the event first.
const lookAround=()=>{if(consolePinned)return;if($('guess-console').contains(document.activeElement))document.activeElement.blur();collapseConsole(0);};
$('viewer').addEventListener('pointerdown',lookAround,true);$('viewer').addEventListener('wheel',lookAround,{capture:true,passive:true});
$('map-smaller').onclick=()=>{setMapSize(Number($('guess-console').dataset.size)-1);saveStorage('tg-map-size',Number($('guess-console').dataset.size));};
$('map-larger').onclick=()=>{setMapSize(Number($('guess-console').dataset.size)+1);saveStorage('tg-map-size',Number($('guess-console').dataset.size));};
$('map-pin').onclick=()=>{consolePinned=!consolePinned;$('map-pin').setAttribute('aria-pressed',consolePinned);$('guess-console').classList.add('expanded');saveStorage('tg-map-pinned',consolePinned);};
setMapSize(readStorage('tg-map-size',2));consolePinned=readStorage('tg-map-pinned',false)===true;$('map-pin').setAttribute('aria-pressed',consolePinned);$('guess-console').classList.toggle('expanded',consolePinned);
boot();
