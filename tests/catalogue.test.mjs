import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildCatalogue,verifiedInternationalRecord,documentedVentodyneRecord} from '../dist/catalogue.js';

const read=name=>JSON.parse(fs.readFileSync(new URL(`../dist/data/${name}`,import.meta.url),'utf8'));
test('all unverified international records are excluded while the supplied Danish register stays playable',()=>{
  const dk=read('turbines.json'),international=read('international.json'),verification=read('international-verification.json');
  const result=buildCatalogue(dk,international,verification);
  assert.equal(result.turbines.length,3967);assert.equal(result.quarantined,4511);assert.equal(result.verifiedInternational,0);
  assert.ok(result.turbines.every(t=>t.countryCode==='DK'));
  assert.equal(verification.records['RIVM-BE-233'].status,'disputed');
});
test('confidence flags and host approval cannot substitute for per-field independent verification',()=>{
  const record={id:'fixture',sourceKey:'uswtdb',oem:'Example OEM',powerKw:2000,rotorDiameterM:100,lat:51,lng:4,attributeConfidence:3,locationConfidence:3,checked:true};
  assert.equal(verifiedInternationalRecord(record,{}),false);
  const checks=Object.fromEntries(['oem','powerKw','rotorDiameterM','lat','lng'].map(field=>[field,{value:record[field],sourceUrl:'https://operator.example/project'}]));
  const review={status:'verified',reviewedAt:'2026-10-29',note:'Test fixture only: independently matched equipment and physical turbine.',checks};
  assert.equal(verifiedInternationalRecord(record,{records:{fixture:review}}),true);
  assert.equal(verifiedInternationalRecord({...record,lat:51.001},{records:{fixture:review}}),false);
  assert.equal(verifiedInternationalRecord({...record,oem:'Different OEM'},{records:{fixture:review}}),false);
  assert.equal(verifiedInternationalRecord(record,{records:{fixture:{...review,status:'disputed'}}}),false);
  assert.equal(verifiedInternationalRecord(record,{records:{fixture:{...review,checks:{...checks,oem:{value:record.oem,sourceUrl:'https://energy.usgs.gov/api/uswtdb/v1/turbines'}}}}}),false);
});
test('user-selected TurbineMap source admits only explicit complete operating records and keeps the disputed feed quarantined',()=>{
  const dk=read('turbines.json'),legacy=read('international.json'),verification=read('international-verification.json'),feed=read('ventodyne.json');
  const catalogue=buildCatalogue(dk,legacy,verification,feed);
  assert.equal(catalogue.documentedInternational,7294);assert.equal(catalogue.turbines.length,11261);
  assert.equal(catalogue.quarantined,4511);assert.ok(!catalogue.turbines.some(t=>t.id==='RIVM-BE-233'));
  assert.ok(!feed.turbines.some(t=>t.sourceId==='node/8841235537'),'reported physical turbine has no complete attributes and must be excluded');
  assert.equal(feed.license,'ODbL-1.0');assert.ok(feed.attribution.includes('ventodyne'));
  const example=feed.turbines[0];assert.equal(documentedVentodyneRecord(example,feed),true);
  for(const change of [{powerKw:null},{rotorDiameterM:0},{sourceStatus:'planned'},{oem:'unknown'},{sourceOem:123},{sourcePowerKw:1},{upstream:'unknown-source'}])assert.equal(documentedVentodyneRecord({...example,...change},feed),false);
});
