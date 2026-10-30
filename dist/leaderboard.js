const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=value=>Number(value||0).toLocaleString('en-GB');
export function renderLeaderboard(entries) {
  if(!entries.length)return '<p class="empty-scores">Waiting for teams to join. Scores appear after each submitted round.</p>';
  const sorted=[...entries].sort((a,b)=>(b.location+b.knowledge)-(a.location+a.knowledge)||a.team.localeCompare(b.team));
  return `<div class="score-table"><table><thead><tr><th>RANK / TEAM</th><th>PROGRESS</th><th>LOCATION</th><th>KNOWLEDGE</th><th>TOTAL</th></tr></thead><tbody>${sorted.map((e,i)=>{
    const done=e.completedRounds??e.rounds,finished=done===e.rounds;
    return `<tr><td><span class="rank">${i+1}</span> ${escape(e.team)}<small>${escape(e.seed)} · ${e.mode==='practice'?'Practice':'Street View'}</small></td><td>${done} / ${e.rounds}<small>${finished?'Finished':e.currentRound?`Playing round ${e.currentRound}`:'Between rounds'}</small></td><td>${format(e.location)}</td><td>${format(e.knowledge)}</td><td><b>${format(e.location+e.knowledge)}</b></td></tr>`;
  }).join('')}</tbody></table></div>`;
}
