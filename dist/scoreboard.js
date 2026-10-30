import {GameSessions} from './sessions.js';
import {renderLeaderboard} from './leaderboard.js';
const $=id=>document.getElementById(id),sessions=new GameSessions();
let code=new URLSearchParams(location.search).get('game')||'',loading=false;
$('scoreboard-code').value=code;
async function refresh(){
  if(!code||loading)return;loading=true;const requested=code;
  try{
    const room=await sessions.getRoom(code);if(requested!==code)return;
    if(!room)throw new Error('Game not found. Check the code and use the same server URL as the players.');
    $('scoreboard-content').innerHTML=renderLeaderboard(room.scores||[]);
    $('scoreboard-details').textContent=`Game ${room.code} · ${room.rounds.length} rounds · ${(room.roundSeconds??180)/60} min per round${room.oemFilter?` · ${room.oemFilter} only`:''}`;
    $('scoreboard-status').textContent=`Live · updated ${new Date().toLocaleTimeString()}${sessions.server?'':' · same-browser mode'}`;
  }catch(error){if(requested===code)$('scoreboard-status').textContent=`Scores unavailable: ${error.message} Retrying…`;}finally{loading=false;}
}
$('scoreboard-form').onsubmit=event=>{event.preventDefault();code=$('scoreboard-code').value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,40);$('scoreboard-content').replaceChildren();const url=new URL(location.href);url.searchParams.set('game',code);history.replaceState(null,'',url);refresh();};
$('fullscreen-scores').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{$('scoreboard-status').textContent='Full screen is unavailable in this browser. You can still use this tab as the display.';}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
await sessions.initialize();refresh();setInterval(refresh,2000);
