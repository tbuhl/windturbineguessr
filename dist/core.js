export function normalize(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
export function normalizeOem(value) {
  const name=normalize(String(value??'').trim().replace(/\s+(gmbh|b\.?v\.?|a\/s|a\.?s\.?|ag|ltd|inc)\.?$/i,''));
  const aliases={gewind:'ge',geenergy:'ge',generalelectric:'ge',gevernova:'ge',siemensgamesarenewableenergy:'siemensgamesa',sgre:'siemensgamesa',mhivestasoffshorewind:'mhivestas'};
  return aliases[name]||name;
}
export function oemScore(guess, actual) {
  const a=normalizeOem(guess),b=normalizeOem(actual);
  if(!a||!b)return 0;
  if(a===b)return 2000;
  if([['siemens','siemensgamesa'],['gamesa','siemensgamesa']].some(pair=>pair.includes(a)&&pair.includes(b)))return 1800;
  // One small typo is forgiven; broad substring matches could reward a different OEM.
  if(Math.min(a.length,b.length)<5||Math.abs(a.length-b.length)>1)return 0;
  if(a.length===b.length){const diff=[...a].map((c,i)=>c===b[i]?-1:i).filter(i=>i>=0);return diff.length===1||(diff.length===2&&diff[1]===diff[0]+1&&a[diff[0]]===b[diff[1]]&&a[diff[1]]===b[diff[0]])?1800:0;}
  const [short,long]=a.length<b.length?[a,b]:[b,a];let i=0;while(i<short.length&&short[i]===long[i])i++;
  return short.slice(i)===long.slice(i+1)?1800:0;
}
export function matchesOem(turbine, oem='') {
  return !oem||normalizeOem(turbine.oem)===normalizeOem(oem);
}
export function locationScore(distance, scope='DK') {
  if(distance===null||!Number.isFinite(distance)||distance<0)return 0;
  return distance<=0.1?5000:Math.round(5000*Math.exp(-distance/(scope==='DK'?75:3000)));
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
  return Math.round(1500*Math.max(0, 1-error/0.5));
}
export function powerScore(guess, actual) {
  if (guess === '' || guess === null || guess === undefined) return 0;
  const n = Number(guess);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(actual) || actual <= 0) return 0;
  // Equal proportional over- and underestimates earn equal credit:
  // double/half earns 750; four times/one quarter or further earns zero.
  const error = Math.abs(Math.log(n)-Math.log(actual))/Math.log(4);
  return Math.round(1500*Math.max(0, 1-error));
}
export function scoreRound(turbine, guess, scope='DK') {
  const distance = guess.position ? distanceKm(guess.position, turbine) : null;
  const location = locationScore(distance,scope);
  const parts = {
    oem: oemScore(guess.oem,turbine.oem),
    power: powerScore(guess.power, turbine.powerKw),
    rotor: numericScore(guess.rotor, turbine.rotorDiameterM)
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
export function matchesScope(turbine,scope) {
  const country=turbine.countryCode||'DK';
  return scope==='DK'?country==='DK':scope==='international'?country!=='DK':true;
}
export function candidateOrder(turbines,seed,{scope='world',oem='',recent=[]}={}) {
  const selected=turbines.filter(t=>matchesScope(t,scope)&&matchesOem(t,oem));
  const played=t=>recent.some(p=>p.id===t.id||(p.siteKey&&t.siteKey===p.siteKey)||(Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&distanceKm(p,t)<5));
  function interleave(items,suffix){
    const groups=new Map();
    for(const t of items){const code=t.countryCode||'DK';if(!groups.has(code))groups.set(code,[]);groups.get(code).push(t);}
    const countries=seededShuffle([...groups.keys()],`${seed}:${suffix}`);
    const queues=countries.map(code=>seededShuffle(groups.get(code),`${seed}:${suffix}:${code}`));
    const out=[];
    for(let i=0;queues.some(q=>q.length>i);i++)for(const queue of queues)if(queue[i])out.push(queue[i]);
    return out;
  }
  const fresh=[],seen=[];
  for(const t of selected)(played(t)?seen:fresh).push(t);
  // Balance countries, not raw record counts. Previously played regions are
  // fallback candidates only, rather than locking a small saved pack in place.
  return [...interleave(fresh,'fresh'),...interleave(seen,'seen')];
}
export function locationLabel(turbine) {
  return [...new Set([turbine.siteName,turbine.municipality,turbine.country||'Denmark'].filter(Boolean))].join(', ');
}
export function validatePack(input, turbineIds) {
  if (input?.version !== 1 || !Array.isArray(input.rounds) || !input.rounds.length || input.rounds.length > 100) throw new Error('Use a version 1 round pack containing 1–100 scenes.');
  const seen = new Set();
  return input.rounds.map(r => {
    if (!turbineIds.has(r.turbineId)) throw new Error('A scene references a turbine outside this register.');
    if (seen.has(r.turbineId)) throw new Error('Each turbine can appear only once in a pack.');
    seen.add(r.turbineId);
    if (typeof r.panoId !== 'string' || !r.panoId.trim() || r.panoId.length > 300 || !Number.isFinite(r.heading) || !Number.isFinite(r.pitch) || Math.abs(r.pitch)>90 || !Number.isFinite(r.zoom) || r.zoom<0 || r.zoom>5) throw new Error('A scene has invalid panorama or camera settings.');
    const scene = {turbineId:r.turbineId, panoId:r.panoId, heading:((r.heading%360)+360)%360, pitch:r.pitch, zoom:r.zoom, checked:r.checked!==false};
    if (r.panoLat !== undefined || r.panoLng !== undefined) {
      if (!Number.isFinite(r.panoLat) || Math.abs(r.panoLat)>90 || !Number.isFinite(r.panoLng) || Math.abs(r.panoLng)>180) throw new Error('A scene has invalid panorama coordinates.');
      scene.panoLat=r.panoLat;scene.panoLng=r.panoLng;
    }
    return scene;
  });
}
