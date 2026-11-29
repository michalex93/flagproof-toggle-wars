import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {reportForUI,verifyReplay} from './provider.mjs';
import {audit,makeFixture} from './audit.mjs';
test('captured provider API receipt matches ground truth and app ledger',async()=>{
 const x=JSON.parse(await readFile(new URL('./evidence/provider-results.json',import.meta.url),'utf8'));
 assert.equal(reportForUI(x,'broken').groups.B.observed,5);
 assert.equal(reportForUI(x,'clean').groups.B.observed,25);
 assert.notEqual(x.results[0].experimentId,x.results[1].experimentId);
 for(const item of x.results)assert.ok(Number.isFinite(Date.parse(item.asOf)));
});
test('a nonmatching provider record fails closed',()=>{
 assert.throws(()=>verifyReplay({mode:'broken',audit:audit(makeFixture()),buckets:{A:'control',B:'b'},payload:{metrics:[{variants:{control:{n:100,sum:25},b:{n:100,sum:25}}}]}}),/Provider conversion count/);
});
