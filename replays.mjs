import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { audit,makeFixture } from './audit.mjs';
import { reconcile } from './gate.mjs';
import { reportForUI } from './provider.mjs';

const json = name => readFile(new URL('./evidence/'+name+'.json',import.meta.url),'utf8').then(JSON.parse);
export async function loadReplays({allowMock=false}={}){
  const record=await json('provider-results').catch(e=>{if(e.code==='ENOENT'&&allowMock)return null;throw e;});
  const modes=record?['broken','clean','swap','honest','stale']:['broken','clean'];
  const reports=await Promise.all(modes.map(async mode=>{
    if(!record)return [mode,{...audit(makeFixture(mode)),available:modes}];
    const capturedMode=mode==='stale'?'clean':mode;
    const [ledger,snapshot]=await Promise.all([json(capturedMode+'-ledger'),json(capturedMode+'-snapshot')]);
    const captured=reportForUI(record,capturedMode);
    assert.equal(captured.verified.experimentId,snapshot.experimentId);
    assert.equal(captured.verified.asOf,snapshot.result.as_of);
    assert.deepEqual(record.results.find(row=>row.mode===capturedMode).payload,snapshot.result.payload);
    assert.deepEqual(reconcile(ledger,snapshot),captured.officialGate);
    const officialGate=mode==='stale'
      ?reconcile({...ledger,scope:{...ledger.scope,through:new Date(Date.parse(snapshot.result.as_of)+60_000).toISOString()}},snapshot)
      :captured.officialGate;
    // Flagsmith's own Bayesian readout for B vs A, copied from the captured API response (display only).
    const inference=snapshot.result.payload.metrics.find(m=>m.metric_id===ledger.metricId)?.inference?.[ledger.buckets.B];
    const flagsmithReadout=Number.isFinite(inference?.lift)&&Number.isFinite(inference?.chance_to_win)
      ?{variant:'B',lift:inference.lift,chanceToWin:inference.chance_to_win}:null;
    return [mode,{...captured,officialGate,outcome:officialGate.outcome,available:modes,staleControl:mode==='stale',flagsmithReadout}];
  }));
  return Object.fromEntries(reports);
}
