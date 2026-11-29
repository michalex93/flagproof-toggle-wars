import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadReplays} from './replays.mjs';

test('judge replays use captured provider counts and show the same totals with different decisions',async()=>{
  const r=await loadReplays();
  assert.deepEqual(Object.values(r).map(x=>x.outcome),['BLOCK','PASS','BLOCK','PASS','WAIT']);
  for(const [first,second] of [['broken','honest'],['clean','swap']]){
    assert.deepEqual(Object.values(r[first].officialGate.groups).map(g=>g.providerConversions),
      Object.values(r[second].officialGate.groups).map(g=>g.providerConversions));
  }
  assert.deepEqual(r.stale.officialGate.reasons,['PROVIDER_RESULT_NOT_READY_OR_STALE']);
  assert.equal(r.stale.verified.experimentId,r.clean.verified.experimentId);
});

test("Flagsmith's own readout is identical in the cases FlagProof separates",async()=>{
  const r=await loadReplays();
  // Captured inference: the broken and clean-difference runs both report B at -80% with 0% chance to win.
  assert.deepEqual(r.broken.flagsmithReadout,r.honest.flagsmithReadout);
  assert.equal(r.broken.flagsmithReadout.chanceToWin,0);
  assert.notEqual(r.broken.outcome,r.honest.outcome);
  assert.deepEqual(r.clean.flagsmithReadout,r.swap.flagsmithReadout);
  assert.notEqual(r.clean.outcome,r.swap.outcome);
});

test('offline HTML embeds exactly the same five reports as the server',async()=>{
  const html=await readFile(new URL('./FlagProof-offline.html',import.meta.url),'utf8');
  const embedded=html.match(/id="saved-replays">(.*?)<\/script>/s)?.[1];
  assert.ok(embedded);
  assert.deepEqual(JSON.parse(embedded),await loadReplays());
});
