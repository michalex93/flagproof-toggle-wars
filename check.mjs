#!/usr/bin/env node
import {readFile} from 'node:fs/promises';
import {reconcile,fetchReadOnlyResult,exitCode,validateInput} from './gate.mjs';
try{
  const [kind,ledgerPath,resultPath,...rest]=process.argv.slice(2);
  if(!ledgerPath||rest.length||!['--api','--snapshot'].includes(kind)||(kind==='--api'?Boolean(resultPath):!resultPath)){
    console.error('Usage: node check.mjs --snapshot ledger.json result.json | --api ledger.json');process.exit(1);
  }
  const input=JSON.parse(await readFile(ledgerPath,'utf8'));
  validateInput(input);
  const env=process.env;
  const result=kind==='--api'?await fetchReadOnlyResult({origin:env.FLAGPROOF_API_ORIGIN,environmentKey:input.environmentKey,experimentId:input.experimentId,token:env.FLAGPROOF_API_TOKEN}):JSON.parse(await readFile(resultPath,'utf8'));
  const out={source:kind==='--api'?'FLAGSMITH_GET':'SAVED_SNAPSHOT',...reconcile(input,result)};
  console.log(JSON.stringify(out,null,2));process.exitCode=exitCode(out);
}catch(e){console.error(e.cause?'Could not contact Flagsmith. No rollout decision was made.':String(e.message).split('\n')[0]);process.exitCode=1;}
