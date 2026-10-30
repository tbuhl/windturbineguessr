import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {scoreRound,numericScore,powerScore,distanceKm,bearing,seededShuffle,validatePack,candidateOrder,locationLabel,oemScore,normalizeOem,locationScore,matchesOem} from '../dist/core.js';
import {renderLeaderboard} from '../dist/leaderboard.js';

const turbine={id:'one',oem:'Vestas',model:'V 90-2.0 MW',powerKw:2000,rotorDiameterM:90,lat:56,lng:10};
test('an exact location and complete correct knowledge earn 10,000 points',()=>{
  const result=scoreRound(turbine,{position:{lat:56,lng:10},oem:'VESTAS',power:2000,rotor:90});
  assert.equal(result.total,10000);assert.equal(result.location,5000);assert.equal(result.knowledge,5000);
});
test('missing answers cannot accidentally earn points',()=>{
  const result=scoreRound(turbine,{});assert.equal(result.total,0);assert.equal(result.distance,null);
  for(const n of ['',null,undefined,0,-100,Infinity,'nonsense'])assert.equal(numericScore(n,2000),0);
});
test('rotor partial credit decreases to zero at 50 percent error',()=>{
  assert.equal(numericScore(2000,2000),1500);assert.equal(numericScore(2500,2000),750);
  assert.equal(numericScore(3000,2000),0);assert.equal(numericScore(1000,2000),0);
});
test('power guesses earn proportional partial credit without a 50 percent cliff',()=>{
  assert.equal(scoreRound({...turbine,powerKw:3000},{power:4500}).parts.power,1061);
  assert.equal(powerScore(4500,3000),powerScore(2000,3000));
  assert.equal(powerScore(3000,3000),1500);
  assert.equal(powerScore(6000,3000),750);assert.equal(powerScore(1500,3000),750);
  assert.equal(powerScore(30,3000),0);assert.equal(powerScore(30000,3000),0);
  assert.equal(powerScore(12000,3000),0);assert.equal(powerScore(750,3000),0);
  assert.ok(powerScore(4499,3000)>=powerScore(4500,3000));assert.ok(powerScore(4501,3000)>1000);
  for(const n of ['',null,undefined,0,-100,Infinity,'nonsense'])assert.equal(powerScore(n,3000),0);
  for(const actual of [0,-1,NaN,Infinity,undefined])assert.equal(powerScore(3000,actual),0);
});
test('rotor scoring uses the full registered diameter and ignores model and blade guesses',()=>{
  const correct=scoreRound(turbine,{oem:'Vestas',power:2000,rotor:90});
  assert.equal(correct.parts.rotor,1500);assert.equal(correct.parts.oem,2000);
  assert.equal(correct.knowledge,5000);assert.deepEqual(Object.keys(correct.parts),['oem','power','rotor']);
  assert.equal(scoreRound(turbine,{rotor:45}).parts.rotor,0);
  assert.equal(scoreRound(turbine,{model:turbine.model,blade:45}).knowledge,0);
});
test('location distances and headings behave around the globe',()=>{
  assert.ok(Math.abs(distanceKm({lat:0,lng:0},{lat:0,lng:1})-111.195)<.01);
  assert.ok(distanceKm({lat:0,lng:179.9},{lat:0,lng:-179.9})<23);
  assert.equal(bearing({lat:0,lng:0},{lat:0,lng:1}),90);
  assert.equal(scoreRound(turbine,{position:{lat:56.0001,lng:10}}).location,5000);
  assert.ok(scoreRound(turbine,{position:{lat:55,lng:9}}).location<2000);
});
test('game codes produce reproducible unique routes without mutating data',()=>{
  const input=Array.from({length:50},(_,i)=>i);
  assert.deepEqual(seededShuffle(input,'XMAS'),seededShuffle(input,'XMAS'));
  assert.notDeepEqual(seededShuffle(input,'XMAS'),seededShuffle(input,'OTHER'));
  assert.equal(new Set(seededShuffle(input,'XMAS')).size,50);assert.equal(input[0],0);
});
test('world candidates balance countries, honour pools, and prefer new regions and projects',()=>{
  const items=[...Array.from({length:30},(_,i)=>({id:`dk-${i}`,countryCode:'DK',lat:55+i*.1,lng:9})),{id:'us',countryCode:'US',lat:40,lng:-100},{id:'nl',countryCode:'NL',lat:52,lng:5}];
  assert.equal(new Set(candidateOrder(items,'route').slice(0,3).map(t=>t.countryCode)).size,3);
  assert.ok(candidateOrder(items,'x',{scope:'DK'}).every(t=>t.countryCode==='DK'));
  assert.ok(candidateOrder(items,'x',{scope:'international'}).every(t=>t.countryCode!=='DK'));
  const recent=[{id:'dk-0',lat:55,lng:9}];
  const ordered=candidateOrder(items,'x',{recent});assert.equal(ordered.at(-1).id,'dk-0');
  const farm=[{id:'a',siteKey:'farm',countryCode:'US',lat:40,lng:-100},{id:'b',countryCode:'US',lat:45,lng:-90}];
  assert.equal(candidateOrder(farm,'x',{recent:[{id:'different',siteKey:'farm'}]})[0].id,'b');
  assert.deepEqual(candidateOrder(items,'a'),candidateOrder(items,'a'));
  assert.notDeepEqual(candidateOrder(items,'a'),candidateOrder(items,'b'));
  assert.equal(locationLabel({country:'Netherlands',municipality:'Weert'}),'Weert, Netherlands');
});
test('GE manufacturer naming variants are accepted without changing other OEM identities',()=>{
  for(const name of ['GE','GE Wind','GE Energy','General Electric'])assert.equal(scoreRound({...turbine,oem:'GE'},{oem:name}).parts.oem,2000);
  assert.equal(scoreRound({...turbine,oem:'Bonus'},{oem:'Siemens'}).parts.oem,0);
});
test('world distance scoring distinguishes nearby continents from the far side of the world',()=>{
  const greece={...turbine,lat:38,lng:23};
  const spain=scoreRound(greece,{position:{lat:40,lng:-3}},'world');
  const argentina=scoreRound(greece,{position:{lat:-50,lng:-70}},'world');
  assert.ok(spain.location>2000&&spain.location<3000);
  assert.ok(argentina.location<100);assert.ok(spain.location>argentina.location+2000);
  assert.equal(locationScore(2000,'world'),2567);assert.equal(locationScore(2000,'international'),2567);
  assert.equal(locationScore(0.1,'world'),5000);assert.equal(locationScore(0.1,'DK'),5000);
  assert.ok(locationScore(150,'DK')<1000);assert.equal(locationScore(null,'world'),0);
  assert.equal(scoreRound(turbine,{position:turbine},'world').location,5000);
});
test('OEM scoring accepts legal suffixes, aliases, merger names and small typos without broad matches',()=>{
  assert.equal(normalizeOem('Vestas'),'vestas');
  for(const [a,b] of [['ENERCON GmbH','Enercon'],['Siemens Gamesa Renewable Energy A/S','Siemens Gamesa'],['EWT B.V.','EWT'],['SGRE','Siemens Gamesa']])assert.equal(oemScore(a,b),2000);
  for(const [a,b] of [['Siemens','Siemens Gamesa Renewable Energy A/S'],['Gamesa','Siemens Gamesa'],['VetsaS','Vestas'],['Siemans','Siemens'],['Enercoon','Enercon'],['Enercn','Enercon']])assert.equal(oemScore(a,b),1800);
  for(const [a,b] of [['','Vestas'],['GE','Gamesa'],['Siemens','Senvion'],['Siemens','Gamesa'],['Vestas','NEG Micon'],['Nordex','Nordtank'],['Wind','Wind World']])assert.equal(oemScore(a,b),0);
});
test('OEM mode filters both practice and Street View candidates with consistent brand spelling',()=>{
  const items=[{...turbine,countryCode:'DK'},{...turbine,id:'two',oem:'ENERCON GmbH',countryCode:'DK'},{...turbine,id:'three',oem:'Enercon',countryCode:'DE'}];
  assert.equal(candidateOrder(items,'x',{oem:'Vestas'}).length,1);
  assert.deepEqual(candidateOrder(items,'x',{scope:'international',oem:'Enercon'}).map(t=>t.id),['three']);
  assert.equal(candidateOrder(items,'x',{oem:'Enercon'}).length,2);
  assert.equal(candidateOrder(items,'x',{oem:'Shanghai Electric'}).length,0);
  assert.equal(matchesOem(turbine,''),true);
});
test('live standings include unfinished teams, sort totals and escape team names',()=>{
  const entries=[{team:'<img src=x>',seed:'GAME',rounds:5,completedRounds:1,currentRound:2,location:2000,knowledge:1000},{team:'Leader',seed:'GAME',rounds:5,completedRounds:5,location:20000,knowledge:18000}];
  const html=renderLeaderboard(entries);
  assert.ok(html.indexOf('Leader')<html.indexOf('&lt;img'));assert.match(html,/Playing round 2/);assert.match(html,/Finished/);assert.match(html,/38,000/);assert.doesNotMatch(html,/<img/);
  assert.equal(entries[0].team,'<img src=x>');
});
test('round-pack validation rejects unknown turbines, duplicates and unsafe camera values',()=>{
  const scene={turbineId:'one',panoId:'abc',heading:-10,pitch:5,zoom:1};
  const ids=new Set(['one']);assert.equal(validatePack({version:1,rounds:[scene]},ids)[0].heading,350);
  for(const rounds of [[{...scene,turbineId:'unknown'}],[scene,scene],[{...scene,pitch:100}],[{...scene,zoom:10}],[{...scene,panoId:''}],[{...scene,heading:'NaN'}],[]])assert.throws(()=>validatePack({version:1,rounds},ids));
});
test('imported register has complete usable records, unique exact string IDs, and no invented blade lengths',()=>{
  const data=JSON.parse(fs.readFileSync(new URL('../dist/data/turbines.json',import.meta.url),'utf8'));
  assert.equal(data.turbines.length,3967);assert.equal(new Set(data.turbines.map(t=>t.id)).size,3967);
  for(const t of data.turbines){assert.match(t.id,/^\d{18}$/);assert.ok(t.lat>54.4&&t.lat<58);assert.ok(t.lng>7&&t.lng<16);assert.ok(t.oem&&t.model);assert.ok(t.powerKw>=100);assert.equal(t.bladeLengthM,null);assert.equal(t.bladeRadiusProxyM,t.rotorDiameterM/2);}
});
test('international candidates have sourced required answers and globally unique IDs',()=>{
  const data=JSON.parse(fs.readFileSync(new URL('../dist/data/international.json',import.meta.url),'utf8'));
  const dk=JSON.parse(fs.readFileSync(new URL('../dist/data/turbines.json',import.meta.url),'utf8'));
  assert.equal(data.turbines.length,4511);
  assert.deepEqual(new Set(data.turbines.map(t=>t.countryCode)),new Set(['US','BE','NL','DE']));
  assert.equal(new Set([...data.turbines,...dk.turbines].map(t=>t.id)).size,8478);
  for(const t of data.turbines){assert.ok(t.oem);assert.ok(t.powerKw>=100);assert.ok(t.rotorDiameterM>5);assert.ok(Number.isFinite(t.lat)&&Number.isFinite(t.lng));assert.ok(data.sources[t.sourceKey]?.url);assert.ok(t.sourceId);if(t.sourceKey==='uswtdb'){assert.equal(t.attributeConfidence,3);assert.equal(t.locationConfidence,3);}}
});
