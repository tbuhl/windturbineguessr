export function normalize(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat-a.lat)*r/2)**2 + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lng-a.lng)*r/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1-h)));
}
export function bearing(a, b) {
  const r = Math.PI/180, d = (b.lng-a.lng)*r;
  return (Math.atan2(Math.sin(d)*Math.cos(b.lat*r), Math.cos(a.lat*r)*Math.sin(b.lat*r)-Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos(d))/r+360)%360;
}
export function numericScore(guess, actual) {
  if (guess === '' || guess === null || guess === undefined) return 0;
  const n = Number(guess);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(actual) || actual <= 0) return 0;
  const error = Math.abs(n-actual)/actual;
  return Math.round(1250*Math.max(0, 1-error/0.5));
}
export function scoreRound(turbine, guess) {
  const distance = guess.position ? distanceKm(guess.position, turbine) : null;
  const location = distance === null ? 0 : distance <= 0.1 ? 5000 : Math.round(5000*Math.exp(-distance/75));
  const parts = {
    oem: normalize(guess.oem) && normalize(guess.oem) === normalize(turbine.oem) ? 1250 : 0,
    model: normalize(guess.model) && normalize(guess.model) === normalize(turbine.model) ? 1250 : 0,
    power: numericScore(guess.power, turbine.powerKw),
    blade: numericScore(guess.blade, turbine.bladeLengthM ?? turbine.bladeRadiusProxyM)
  };
  const knowledge = Object.values(parts).reduce((sum,n)=>sum+n,0);
  return {distance, location, knowledge, parts, total:location+knowledge};
}
export function seededShuffle(items, seed) {
  let state = 2166136261;
  for (const c of String(seed)) { state ^= c.charCodeAt(0); state = Math.imul(state,16777619); }
  const random = () => { state += 0x6D2B79F5; let t=state; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
  const out=[...items];
  for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
  return out;
}
export function validatePack(input, turbineIds) {
  if (input?.version !== 1 || !Array.isArray(input.rounds) || !input.rounds.length || input.rounds.length > 100) throw new Error('Use a version 1 round pack containing 1–100 scenes.');
  const seen = new Set();
  return input.rounds.map(r => {
    if (!turbineIds.has(r.turbineId)) throw new Error('A scene references a turbine outside this register.');
    if (seen.has(r.turbineId)) throw new Error('Each turbine can appear only once in a pack.');
    seen.add(r.turbineId);
    if (typeof r.panoId !== 'string' || !r.panoId.trim() || r.panoId.length > 300 || !Number.isFinite(r.heading) || !Number.isFinite(r.pitch) || Math.abs(r.pitch)>90 || !Number.isFinite(r.zoom) || r.zoom<0 || r.zoom>5) throw new Error('A scene has invalid panorama or camera settings.');
    return {turbineId:r.turbineId, panoId:r.panoId, heading:((r.heading%360)+360)%360, pitch:r.pitch, zoom:r.zoom};
  });
}
