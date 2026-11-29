import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {reconcile,exitCode} from './gate.mjs';
const dir=fileURLToPath(new URL('./',import.meta.url));
const load=f=>readFile(new URL(f,import.meta.url),'utf8').then(JSON.parse);
const signed=x=>(x<0?'-':x>0?'+':'')+Math.abs(Math.round(x*100))+'%';
// Flagsmith's own Bayesian readout for B, copied from the captured API response. FlagProof does not compute it.
async function readout(mode){
  const [ledger,snapshot]=await Promise.all([load('evidence/'+mode+'-ledger.json'),load('evidence/'+mode+'-snapshot.json')]);
  const i=snapshot.result.payload.metrics.find(m=>m.metric_id===ledger.metricId)?.inference?.[ledger.buckets.B];
  return i?'B: '+signed(i.lift)+' lift, '+Math.round(i.chance_to_win*100)+'% to win':'no readout';
}
console.log('FlagProof replay: 4 captured Flagsmith API results (self-hosted, synthetic QA) + 1 freshness control.');
console.log('No account, no network, no flag writes.\n');
console.log('CASE'.padEnd(18)+' AUDIT  '+'FLAGSMITH A/B'.padEnd(15)+"FLAGSMITH'S OWN READOUT".padEnd(27)+'ORDER LEDGER A/B');
for(const [label,mode,wanted,cutoff] of [['BROKEN SIGN-IN','broken',2],['STABLE ID','clean',0],['SILENT ID SWAP','swap',2],['CLEAN DIFFERENCE','honest',0],['STALE RESULT','clean',3,'2099-01-01T00:00:00Z']]){
  const args=['check.mjs','--snapshot','evidence/'+mode+'-ledger.json','evidence/'+mode+'-snapshot.json'];
  if(cutoff){
    // Freshness control: the stable capture rechecked with a ledger cutoff after the result. Not another API capture.
    const [input,record]=await Promise.all(args.slice(2).map(load));
    input.scope.through=cutoff;
    const r=reconcile(input,record);if(exitCode(r)!==wanted)throw Error('Unexpected WAIT check');
    console.log(label.padEnd(18)+' '+r.outcome.padEnd(6)+' stable capture rechecked with a later ledger cutoff: '+r.reasons.join(', '));continue;
  }
  const p=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8'});if(p.status!==wanted){console.error(p.stderr,p.stdout);process.exit(1);}
  const r=JSON.parse(p.stdout);
  console.log(label.padEnd(18)+' '+r.outcome.padEnd(6)+' '+(r.groups.A.providerConversions+'/'+r.groups.B.providerConversions).padEnd(15)+(await readout(mode)).padEnd(27)+r.groups.A.orderLedger+'/'+r.groups.B.orderLedger);
}
console.log('\nSame Flagsmith numbers, different audits: compare rows 1 and 4, then rows 2 and 3.');
console.log('PASS means IDs and totals reconcile. It picks no winner and changes no flag; a person decides what ships.');
