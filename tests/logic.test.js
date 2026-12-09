import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterCampaigns, recommendation, validHours } from '../shared/logic.js';
const campaigns = JSON.parse(readFileSync(new URL('../shared/data/campaigns.json',import.meta.url)));
test('search matches skills and applies all filters together',()=>{
  assert.deepEqual(filterCampaigns(campaigns,{query:' teaching ',cause:'Education',location:'Remote',mode:'Remote',date:'2026-12-10'}).map(c=>c.id),['digital-bridges']);
  assert.equal(filterCampaigns(campaigns,{location:'Delhi',mode:'Remote'}).length,0);
  assert.equal(filterCampaigns(campaigns,{date:'2027-01-01'}).length,0);
});
test('recommendations use only explicit preferences and views and cap at 100',()=>{
  const c=campaigns[0];
  assert.equal(recommendation(c,null,{}).score,0);
  assert.equal(recommendation(c,{interests:['Environment'],skills:['Gardening']},{}).score,65);
  const match=recommendation(c,{interests:['Environment'],skills:c.skills},{[c.id]:100});
  assert.equal(match.score,100);assert.equal(match.reasons.length,3);
});
test('hours must be positive and fit remaining campaign allocation',()=>{
  for(const n of ['',0,-1,5,'abc',Infinity])assert.equal(validHours(n,4),false);
  assert.equal(validHours(1.5,2),true);assert.equal(validHours(0.25,0),false);
});
test('demo campaigns have unique IDs and complete detail/task records',()=>{
  assert.equal(new Set(campaigns.map(c=>c.id)).size,campaigns.length);
  for(const c of campaigns){assert.equal(c.tasks.length,3);assert.ok(c.hours>0);assert.match(c.date,/^\d{4}-\d{2}-\d{2}$/);assert.ok(c.skills.length);}
});
