import { Flagsmith } from '@flagsmith/nodejs';
import { randomBytes } from 'node:crypto';
import { mkdir,writeFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { audit,GROUPS } from './audit.mjs';
import { verifyReplay } from './provider.mjs';
import { fetchReadOnlyResult, reconcile } from './gate.mjs';
import { cases } from './scenarios.mjs';

const origin=new URL(process.env.FLAGPROOF_ORIGIN||'http://127.0.0.1:8317');
if(origin.protocol!=='http:'||origin.hostname!=='127.0.0.1'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('Isolation gate: only a dedicated 127.0.0.1 instance is supported.');
const base=origin.origin+'/api/v1/';
const prefix='fp_'+randomBytes(5).toString('hex');
const api=async (route,body,token,label)=>{
  const res=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(token?{authorization:'Token '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15_000),redirect:'error'});
  const raw=await res.text();
  if(!res.ok){
    let detail='';try{let obj=JSON.parse(raw);detail=Object.keys(obj).map(k=>k+': '+JSON.stringify(obj[k])).join('; ').slice(0,350);}catch{}
    throw Error((label||'Flagsmith operation')+' HTTP '+res.status+' '+detail);
  }
  return raw?JSON.parse(raw):null;
};
async function getToken(){
  const pw=process.env.FLAGPROOF_TEST_PASSWORD;
  if(!pw||pw.length<20)throw Error('Set FLAGPROOF_TEST_PASSWORD with a long disposable password.');
  const version=await fetch(origin.origin+'/version/').then(async r=>{if(!r.ok)throw Error('Local Flagsmith /version/ not available');return r.json();});
  if(!version.self_hosted_data||!version.experimentation_enabled)throw Error('Flagsmith must be self-hosted with experimentation enabled.');
  const email='flagproof@example.com';
  const r=version.self_hosted_data.has_users?
    await api('auth/login/',{email,password:pw},undefined,'Test admin sign-in'):
    await api('auth/users/',{email,password:pw,re_password:pw,first_name:'FlagProof',last_name:'Sandbox',superuser:true},undefined,'Initial test admin');
  if(!r?.key)throw Error('No local token returned');
  return r.key;
}
async function setup(token){
  const auth=(route,body,label)=>api(route,body,token,label);
  const org=await auth('organisations/',{name:'FlagProof sandbox '+prefix},'Test organisation');
  const project=await auth('projects/',{name:'FlagProof sandbox '+prefix,organisation:org.id},'Test project');
  const envs=await auth('environments/?project='+project.id,undefined,'List project environments');
  let env=(envs.results??envs).find(e=>e.name.toLowerCase()!=='production');
  if(!env)env=await auth('environments/',{name:'FlagProof synthetic',project:project.id},'Create test environment');
  const ep='environments/'+env.api_key+'/';
  const w=await auth(ep+'warehouse-connections/',{warehouse_type:'postgres',config:{source:'flagsmith_database'}},'Enable local experiment event store');
  if(w.status!=='connected')throw Error('Experiment event store not connected: '+w.status);
  const event=prefix+'_purchase';
  const metric=await auth(ep+'experiment-metrics/',{name:'Synthetic purchase',description:'Occurrence for QA replay',aggregation:'occurrence',direction:'up',definition:{version:1,event}},'Create conversion metric');
  async function experiment(mode){
    const flag=prefix+'_'+mode;
    const features='projects/'+project.id+'/features/';
    const feature=await auth(features,{name:flag,type:'MULTIVARIATE',default_enabled:true,initial_value:'A'},'Create experiment flag');
    const option=await auth(features+feature.id+'/mv-options/',{feature:feature.id,type:'unicode',string_value:'B',key:'b',default_percentage_allocation:50},'Create variant B');
    const ex=await auth(ep+'experiments/',{feature:feature.id,name:'FlagProof '+mode,hypothesis:'An identity change hides attributed conversions without changing actual orders.',metrics:[{metric:metric.id,expected_direction:'increase'}],experiment_rollout:{enabled:true,rollout_percentage:100,feature_state_value:{type:'string',value:'A'},multivariate_feature_state_values:[{multivariate_feature_option:option.id,percentage_allocation:50}]}},'Create '+mode+' experiment');
    await auth(ep+'experiments/'+ex.id+'/start/',{},'Start '+mode+' experiment');
    return {flag,id:ex.id,route:ep+'experiments/'+ex.id+'/'};
  }
  return {env,event,experiment};
}
async function replay(client,mode,test,event){
  const exposures=[],conversions=[],counts={A:0,B:0},buckets={};
  for(let offset=0;offset<900&&GROUPS.some(a=>counts[a]<100);offset+=12){
    const assignments=await Promise.all(Array.from({length:12},(_,j)=>{
      const id=prefix+'_'+mode+'_'+(offset+j);
      return client.getIdentityFlags(id).then(f=>({id,f:f.getFlag(test.flag)}));
    }));
    for(const {id,f} of assignments){
      if(f.experiment?.id!==test.id||!f.experiment.inExperiment||!GROUPS.includes(f.value))throw Error('Unexpected remote assignment');
      const arm=f.value; if(counts[arm]>=100)continue;
      if(buckets[arm]&&buckets[arm]!==f.variant)throw Error('Unstable variant key');
      buckets[arm]=f.variant;
      const i=counts[arm]++;
      client.trackExposureEvent(test.flag,{identifier:id,value:f.variant});
      exposures.push({id,arm});
      if(i<(arm==='A'?cases[mode].a:cases[mode].b)){
        const eventId=mode==='broken'&&arm==='B'&&i<20?id+'_login':id;
        conversions.push({id:eventId,sourceId:id,order:'order_'+id});
      }
    }
  }
  if(GROUPS.some(a=>counts[a]!==100))throw Error('Could not collect both cohorts');
  if(mode==='swap'){
    const left=conversions.find(x=>x.sourceId===exposures.find(y=>y.arm==='A').id);
    const right=conversions.find(x=>x.sourceId===exposures.find(y=>y.arm==='B').id);
    [left.id,right.id]=[right.id,left.id];
  }
  for(const row of conversions)client.trackEvent(event,{identifier:row.id});
  await client.flushEvents();
  return {audit:audit({exposures,conversions}),buckets,exposures,conversions,through:new Date().toISOString()};
}
const token=await getToken();
const {env,event,experiment}=await setup(token);
const client=new Flagsmith({environmentKey:env.api_key,apiUrl:base,enableEvents:true,eventProcessorConfig:{eventsApiUrl:origin.origin+'/api/',flushInterval:60_000,batchSize:1000}});
const results=[];
const temp=await mkdtemp(join(tmpdir(),'flagproof-cli-'));
try{
  for(const mode of Object.keys(cases)){
    const test=await experiment(mode);
    const local=await replay(client,mode,test,event);
    await api(test.route+'results/refresh/',{},token,'Request official experiment result');
    let official;
    for(let i=0;i<30;i++){
      official=(await fetchReadOnlyResult({origin:origin.origin,environmentKey:env.api_key,experimentId:test.id,token})).result;
      if(official?.last_error_at)throw Error('Flagsmith could not calculate the experiment result');
      if(official?.as_of&&official.payload)break;
      await new Promise(r=>setTimeout(r,500));
    }
    if(!official?.as_of||!official.payload)throw Error('Official result not ready');
    const {audit:ledgerAudit,buckets,exposures,conversions,through}=local;
    const metricId=official.payload.metrics[0].metric_id;
    const input={experimentId:test.id,metricId,buckets,scope:{wholeExperiment:true,ledgerComplete:true,through},exposures,conversions};
    const snapshot={experimentId:test.id,result:official};
    const gate=reconcile(input,snapshot);
    if(gate.outcome!==cases[mode].outcome)throw Error('Unexpected gate: '+JSON.stringify(gate));
    const cliInput=join(temp,'test-ledger.json');
    await writeFile(cliInput,JSON.stringify({...input,environmentKey:env.api_key}),{mode:0o600});
    const checked=await promisify(execFile)(process.execPath,['check.mjs','--api',cliInput],{
      env:{...process.env,FLAGPROOF_API_TOKEN:token,FLAGPROOF_API_ORIGIN:origin.origin}
    }).then(x=>({code:0,out:x.stdout}),e=>({code:e.code,out:e.stdout}));
    if(checked.code!==(cases[mode].outcome==='BLOCK'?2:0)||JSON.parse(checked.out).outcome!==gate.outcome)
      throw Error('Read-only CLI integration failed');
    results.push(verifyReplay({mode,experimentId:test.id,asOf:official.as_of,payload:official.payload,audit:ledgerAudit,buckets,gate}));
    await mkdir('evidence',{recursive:true});
    await writeFile('evidence/'+mode+'-ledger.json',JSON.stringify(input),{mode:0o600});
    await writeFile('evidence/'+mode+'-snapshot.json',JSON.stringify(snapshot),{mode:0o600});
    console.log(mode,'read-only results gate:',gate.outcome,gate.reasons.join(','));
    console.log(mode,'official result received',JSON.stringify(official.payload).slice(0,1600));
  }
}finally{await client.close();await rm(temp,{recursive:true,force:true});}
await mkdir('evidence',{recursive:true});
await writeFile('evidence/provider-results.json',JSON.stringify({provider:'Flagsmith self-hosted',synthetic:true,results},null,2),{mode:0o600});
