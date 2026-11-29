import test from 'node:test';import assert from 'node:assert/strict';
import {audit,makeFixture} from './audit.mjs';
test('balanced exposure can hide twenty B purchases',()=>{const r=audit(makeFixture());assert.deepEqual(r.groups,{A:{exposed:100,observed:25,ledger:25,observedRate:.25,ledgerRate:.25},B:{exposed:100,observed:5,ledger:25,observedRate:.05,ledgerRate:.25}});assert.equal(r.mismatches.length,20);assert.equal(r.outcome,'BLOCK');});
test('clean fix retains stable IDs',()=>{const r=audit(makeFixture('clean'));assert.equal(r.groups.B.observedRate,.25);assert.equal(r.outcome,'PASS');});
test('absence is not positive evidence',()=>assert.equal(audit({exposures:[],conversions:[]}).outcome,'WAIT'));
test('duplicate same payload remains one conversion',()=>{const d=makeFixture('clean');d.conversions.push(d.conversions[0]);assert.equal(audit(d).groups.A.ledger,25);});
test('conflicting retries fail closed',()=>{const d=makeFixture('clean');d.conversions.push({...d.conversions[0],id:'bad'});assert.equal(audit(d).conflictingOrders.length,1);assert.equal(audit(d).outcome,'BLOCK');});
test('cross-variant exposures quarantined',()=>{const d=makeFixture('clean');d.exposures.push({id:'qa-A-0',arm:'B'});const r=audit(d);assert.equal(r.multiExposure,1);assert.equal(r.groups.A.exposed,99);assert.equal(r.outcome,'BLOCK');});
test('invalid ledger rejected',()=>assert.throws(()=>audit({exposures:[{id:'x',arm:'C'}],conversions:[]})));
