// Presence in an official feed is provenance, not independent verification.
// The supplied Danish register is the user's trusted baseline.
export function verifiedInternationalRecord(turbine, verification) {
  const review=verification?.records?.[turbine.id];
  if(review?.status!=='verified'||!review.reviewedAt||!review.note)return false;
  const checks=review.checks;
  for(const field of ['oem','powerKw','rotorDiameterM','lat','lng']){
    const check=checks?.[field];
    if(check?.value!==turbine[field]||!/^https:\/\//.test(check.sourceUrl||''))return false;
    let host;try{host=new URL(check.sourceUrl).hostname;}catch{return false;}
    if(turbine.sourceKey==='rivm'&&/(^|\.)rivm\.nl$/.test(host))return false;
    if(turbine.sourceKey==='uswtdb'&&/(^|\.)usgs\.gov$/.test(host))return false;
  }
  return true;
}
export function documentedVentodyneRecord(t,feed) {
  if(feed?.admissionPolicy!=='complete-explicit-operating-v1'||t.sourceKey!=='ventodyne'||t.sourceStatus!=='operating')return false;
  if(typeof t.id!=='string'||!t.id.startsWith('VTM-')||!t.sourceId||!['osm','mastr','uswtdb','vindbrukskollen','georisques','canada'].includes(t.upstream)||typeof t.sourceOem!=='string'||!t.sourceOem.trim()||typeof t.oem!=='string'||!t.oem.trim()||t.countryCode==='DK')return false;
  if(/^(unknown|ukendt|sonstige|n\/a|-9999|none)$/i.test(t.oem.trim()))return false;
  return Number.isFinite(t.powerKw)&&t.powerKw>=100&&t.powerKw<=15000&&t.sourcePowerKw===t.powerKw
    &&Number.isFinite(t.rotorDiameterM)&&t.rotorDiameterM>5&&t.rotorDiameterM<=250&&t.sourceRotorDiameterM===t.rotorDiameterM
    &&Number.isFinite(t.lat)&&Math.abs(t.lat)<=90&&Number.isFinite(t.lng)&&Math.abs(t.lng)<=180;
}
export function buildCatalogue(danish,international,verification,ventodyne={turbines:[]}) {
  const trusted=danish.turbines.map(t=>({...t,country:'Denmark',countryCode:'DK',dataTrust:'user-trusted-register'}));
  const verified=international.turbines.filter(t=>verifiedInternationalRecord(t,verification)).map(t=>({...t,dataTrust:'individually-verified'}));
  const documented=ventodyne.turbines.filter(t=>documentedVentodyneRecord(t,ventodyne));
  return {turbines:[...trusted,...verified,...documented],quarantined:international.turbines.length-verified.length,verifiedInternational:verified.length,documentedInternational:documented.length};
}
