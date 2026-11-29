import assert from 'node:assert/strict';
import {cases} from './scenarios.mjs';
export function verifyReplay(row){
  assert.ok(Object.hasOwn(cases,row.mode));
  const trial=cases[row.mode];
  assert.equal(row.payload?.metrics?.length,1,'Expected exactly one provider metric');
  const m=row.payload.metrics[0].variants;
  for(const arm of ['A','B']){
    const value=m[row.buckets[arm]], group=row.audit.groups[arm], expected=arm==='B'?trial.observedB:trial.a;
    assert.equal(group.exposed,100);assert.equal(group.ledger,arm==='B'?trial.b:trial.a);
    assert.equal(value?.n,group.exposed,'Provider exposure count');
    assert.equal(value?.sum,group.observed,'Provider conversion count');
    assert.equal(group.observed,expected,'Expected replay behavior');
  }
  assert.equal(row.audit.outcome,trial.outcome);
  assert.equal(row.audit.mismatches.length,trial.changed);
  return row;
}
export function reportForUI(record,mode){
  assert.equal(record.provider,'Flagsmith self-hosted');
  assert.equal(record.synthetic,true);
  const r=verifyReplay(record.results.find(x=>x.mode===mode));
  return {...r.audit,officialGate:r.gate,verified:{asOf:r.asOf,experimentId:r.experimentId}};
}
