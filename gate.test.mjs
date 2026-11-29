import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makeFixture} from './audit.mjs';
import {reconcile,fetchReadOnlyResult,exitCode} from './gate.mjs';

const through='2026-11-27T16:00:00.000Z';
const now=Date.parse('2026-11-27T17:00:00.000Z');
const mk=(mode='clean',b=25)=>[{...makeFixture(mode),experimentId:42,metricId:99,buckets:{A:'control',B:'b'},scope:{wholeExperiment:true,ledgerComplete:true,through}},{
  experimentId:42,result:{as_of:through,payload:{metrics:[{metric_id:99,variants:{control:{n:100,sum:25},b:{n:100,sum:b}}}]}}
}];
test('PASS on matching official results; JSON leaks no raw IDs or orders',()=>{
  const r=reconcile(...mk(),now);assert.equal(exitCode(r),0);assert.doesNotMatch(JSON.stringify(r),/qa-order|qa-[AB]/);
});
test('BLOCK when a balanced exposure masks B purchases',()=>{
  const r=reconcile(...mk('broken',5),now);assert.equal(exitCode(r),2);assert.equal(r.anomalies.identityChanges,20);
  // Even without a discrepancy in aggregate counts, mismatched identity is evidence.
  assert.equal(exitCode(reconcile(...mk('broken',25),now)),2);
});
test('BLOCK when provider and app totals disagree although IDs in the export are stable',()=>{
  assert.deepEqual(reconcile(...mk('clean',24),now).reasons,['PROVIDER_CONVERSIONS_DO_NOT_RECONCILE']);
});
test('WAIT when provider result is missing, failed, stale or from the wrong experiment',()=>{
  const [i,e]=mk();for(const x of [{...e,result:null},{...e,experimentId:7},{...e,result:{...e.result,as_of:'2026-11-27T15:59:59.999Z'}},{...e,result:{...e.result,last_error_at:through}}])assert.equal(exitCode(reconcile(i,x,now)),3);
});
test('WAIT on unsupported counts, incomplete scope and too-small cohort',()=>{
  const [i,e]=mk();const v=e.result.payload.metrics[0].variants;v.b.sum=101;
  assert.equal(exitCode(reconcile(i,e,now)),3);v.b.sum=25;
  assert.equal(exitCode(reconcile({...i,scope:{...i.scope,ledgerComplete:false}},e,now)),3);
  assert.equal(exitCode(reconcile({...i,minimumExposures:101},e,now)),3);
});
test('read-only API uses a GET and refuses redirects or insecure origins',async()=>{
  const [i,e]=mk();const c={origin:'https://flags.test',environmentKey:'dev-key',experimentId:i.experimentId,token:'test-token-12345'};
  const r=await fetchReadOnlyResult(c,async (url,opts)=>{
    assert.equal(url.href,'https://flags.test/api/v1/environments/dev-key/experiments/42/results/');
    assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.authorization,'Token test-token-12345');
    return {ok:true,json:async()=>({results:e.result})};
  });assert.deepEqual(r,e);
  for(const origin of ['http://flags.test','https://user:pass@flags.test','https://flags.test/path'])
    await assert.rejects(fetchReadOnlyResult({...c,origin},()=>assert.fail('must not fetch')));
  // A judge who runs --api without configuration gets setup guidance, not "Invalid URL".
  await assert.rejects(fetchReadOnlyResult({...c,origin:undefined},()=>assert.fail('must not fetch')),/FLAGPROOF_API_ORIGIN/);
});
for(const [name,expected,expectedB] of [['broken','BLOCK',5],['clean','PASS',25],['swap','BLOCK',25],['honest','PASS',5]])test('reproduce real Flagsmith '+name+' receipt',async()=>{
  const load=str=>readFile(new URL('./evidence/'+name+'-'+str+'.json',import.meta.url),'utf8').then(JSON.parse);
  const r=reconcile(await load('ledger'),await load('snapshot'));assert.equal(r.outcome,expected);
  assert.equal(r.groups.A.providerConversions,25);assert.equal(r.groups.B.providerConversions,expectedB);
});

test('two swapped attribution IDs can cancel at the aggregate while failing identity integrity',()=>{
  const [input,e]=mk();
  const a=input.conversions[0], b=input.conversions[25];
  [a.id,b.id]=[b.id,a.id];
  const r=reconcile(input,e,now);assert.equal(r.outcome,'BLOCK');
  assert.equal(r.anomalies.identityChanges,2);
  assert.equal(r.groups.A.providerConversions,r.groups.A.orderLedger);
  assert.equal(r.groups.B.providerConversions,r.groups.B.orderLedger);
});
