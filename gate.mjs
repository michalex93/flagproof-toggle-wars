// Reconcile a Flagsmith occurrence metric with an independently linked ledger.
// No writes, refresh calls, winner selection, or credentials in reports.
import {audit,GROUPS} from './audit.mjs';

function instant(s){return typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(s)?Date.parse(s):NaN}
const integer=(x,min=1)=>Number.isSafeInteger(x)&&x>=min;
const key=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
export function validateInput(input){
  const {experimentId,metricId,buckets,scope,minimumExposures=50}=input??{};
  if(!integer(experimentId)||!integer(metricId)||!key(buckets?.A)||!key(buckets?.B)||buckets.A===buckets.B||
     !integer(minimumExposures)||!Number.isFinite(instant(scope?.through))||
     typeof scope?.wholeExperiment!=='boolean'||typeof scope?.ledgerComplete!=='boolean')
    throw Error('Invalid audit configuration. See README for the ledger contract.');
  return audit(input);
}
export function reconcile(input, envelope, now=Date.now()){
  const local=validateInput(input);
  const observedAt=instant(envelope?.result?.as_of), through=instant(input.scope.through);
  const reasons=[];
  const {experimentId,metricId,buckets,minimumExposures=50}=input;
  const out={schemaVersion:1, experimentId, metricId, asOf:Number.isFinite(observedAt)?new Date(observedAt).toISOString():null, scope:{through:input.scope.through}, outcome:'WAIT',reasons,groups:{},
    anomalies:{identityChanges:local.mismatches.length,unboundOrders:local.orphan.length,conflictingOrders:local.conflictingOrders.length,crossVariantIdentities:local.multiExposure}};
  const matched=Array.isArray(envelope?.result?.payload?.metrics)?envelope.result.payload.metrics.filter(i=>i?.metric_id===metricId):[];
  const metric=matched.length===1?matched[0]:null;
  const variants=metric?.variants??{};
  const counts=a=>variants[buckets[a]];
  const valid=a=>integer(counts(a)?.n,0)&&integer(counts(a)?.sum,0)&&counts(a).sum<=counts(a).n;
  for(const a of GROUPS){
    const h=local.groups[a];out.groups[a]={exposedInApp:h.exposed,eventMatchedInApp:h.observed,orderLedger:h.ledger,
      providerExposures:valid(a)?counts(a).n:null,providerConversions:valid(a)?counts(a).sum:null};
  }
  if(envelope?.experimentId!==experimentId)reasons.push('EXPERIMENT_NOT_MATCHED');
  if(!input.scope.wholeExperiment||!input.scope.ledgerComplete)reasons.push('LEDGER_SCOPE_UNCONFIRMED');
  if(envelope?.result?.last_error_at)reasons.push('PROVIDER_COMPUTATION_ERROR');
  if(!Number.isFinite(observedAt)||observedAt<through||observedAt>now+60_000)reasons.push('PROVIDER_RESULT_NOT_READY_OR_STALE');
  if(!metric||Object.keys(variants).length!==2||!GROUPS.every(valid))reasons.push('MISSING_OR_UNSUPPORTED_METRIC_COUNTS');
  const localAnomaly=Object.values(out.anomalies).some(Boolean);
  const comparable=reasons.length===0;
  if(localAnomaly){
    reasons.push('APP_LEDGER_INTEGRITY_FAILURE');
    if(input.scope.wholeExperiment&&input.scope.ledgerComplete)out.outcome='BLOCK';
  }
  if(!comparable)return out;
  if(GROUPS.some(a=>counts(a).n!==local.groups[a].exposed)){reasons.push('EXPOSURE_TOTALS_DO_NOT_RECONCILE');out.outcome='BLOCK';}
  if(GROUPS.some(a=>counts(a).sum!==local.groups[a].ledger)){reasons.push('PROVIDER_CONVERSIONS_DO_NOT_RECONCILE');out.outcome='BLOCK';}
  if(out.outcome==='BLOCK')return out;
  if(GROUPS.some(a=>counts(a).n<minimumExposures)){reasons.push('INSUFFICIENT_EXPOSURES');return out;}
  out.outcome='PASS';return out;
}
export async function fetchReadOnlyResult({origin,environmentKey,experimentId,token},fetchImpl=fetch){
  let url;
  try{url=new URL(origin)}catch{throw Error('Set FLAGPROOF_API_ORIGIN to an explicit HTTPS Flagsmith origin (loopback HTTP for QA) and FLAGPROOF_API_TOKEN to a read-only API token.')}
  if(!((url.protocol==='https:')||(url.protocol==='http:'&&url.hostname==='127.0.0.1'))||
    url.username||url.password||url.pathname!=='/'||url.search||url.hash||!key(environmentKey)||!integer(experimentId)||
    typeof token!=='string'||!/^[A-Za-z0-9._-]{10,256}$/.test(token))
    throw Error('Use an explicit HTTPS Flagsmith origin (loopback HTTP for QA), environment key, and API token.');
  const r=await fetchImpl(new URL('/api/v1/environments/'+environmentKey+'/experiments/'+experimentId+'/results/',url),{
    method:'GET',headers:{accept:'application/json',authorization:'Token '+token},redirect:'error',signal:AbortSignal.timeout(10_000)});
  if(!r.ok)throw Error('Flagsmith read failed (HTTP '+r.status+'). Check scope, experiment and access.');
  const {results}=await r.json();return {experimentId,result:results};
}
export const exitCode=r=>({PASS:0,BLOCK:2,WAIT:3})[r.outcome];
