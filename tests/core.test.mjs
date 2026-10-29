import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {scoreRound,numericScore,distanceKm,bearing,seededShuffle,validatePack} from '../dist/core.js';

const turbine={id:'one',oem:'Vestas',model:'V 90-2.0 MW',powerKw:2000,bladeLengthM:null,bladeRadiusProxyM:45,lat:56,lng:10};
test('an exact location and complete correct knowledge earn 10,000 points',()=>{
  const result=scoreRound(turbine,{position:{lat:56,lng:10},oem:'VESTAS',model:'v90 2.0mw',power:2000,blade:45});
  assert.equal(result.total,10000);assert.equal(result.location,5000);assert.equal(result.knowledge,5000);
});
test('missing answers cannot accidentally earn points',()=>{
  const result=scoreRound(turbine,{});assert.equal(result.total,0);assert.equal(result.distance,null);
  for(const n of ['',null,undefined,0,-100,Infinity,'nonsense'])assert.equal(numericScore(n,2000),0);
});
test('numeric partial credit decreases to zero at 50 percent error',()=>{
  assert.equal(numericScore(2000,2000),1250);assert.equal(numericScore(2500,2000),625);
  assert.equal(numericScore(3000,2000),0);assert.equal(numericScore(1000,2000),0);
});
test('verified physical blade length replaces the radius proxy',()=>{
  assert.equal(scoreRound({...turbine,bladeLengthM:42},{blade:42}).parts.blade,1250);
  assert.notEqual(scoreRound({...turbine,bladeLengthM:42},{blade:45}).parts.blade,1250);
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
