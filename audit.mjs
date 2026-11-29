export const GROUPS=['A','B'];
export function makeFixture(mode='broken'){
  if(!['clean','broken'].includes(mode))throw Error('Choose clean or broken');
  const exposures=[],conversions=[];
  for(const arm of GROUPS) for(let i=0;i<100;i++){
    const id='qa-'+arm+'-'+i;
    exposures.push({id,arm});
    if(i<25)conversions.push({id:mode==='broken'&&arm==='B'&&i<20?id+'-login':id,sourceId:id,order:'qa-order-'+arm+'-'+i});
  }
  return {mode,exposures,conversions};
}
export function audit({exposures,conversions}){
  if(!Array.isArray(exposures)||!Array.isArray(conversions))throw Error('Invalid ledger');
  const arms=new Map(), orders=new Map(), duplicates=new Set();
  const valid=x=>typeof x==='string'&&x.length>0&&x.length<=200;
  for(const {id,arm} of exposures){
    if(!valid(id)||!GROUPS.includes(arm))throw Error('Invalid exposure');
    if(!arms.has(id))arms.set(id,new Set());
    arms.get(id).add(arm);
  }
  for(const {id,sourceId,order} of conversions){
    if(![id,sourceId,order].every(valid))throw Error('Invalid conversion');
    if(orders.has(order)){
      const p=orders.get(order);
      if(p.id!==id||p.sourceId!==sourceId)duplicates.add(order);
    }else orders.set(order,{id,sourceId,order});
  }
  const cohort=Object.fromEntries(GROUPS.map(a=>[a,{exposed:0,observed:new Set(),ledger:new Set()}]));
  const armOf=id=>arms.get(id)?.size===1?[...arms.get(id)][0]:null;
  let multi=0;
  for(const [id,values] of arms)if(values.size===1)cohort[armOf(id)].exposed++;else multi++;
  const mismatches=[], orphan=[];
  for(const row of orders.values()){
    if(duplicates.has(row.order))continue;
    const a=armOf(row.id), b=armOf(row.sourceId);
    if(a)cohort[a].observed.add(row.id);
    if(b)cohort[b].ledger.add(row.sourceId);else orphan.push(row.order);
    if(row.id!==row.sourceId)mismatches.push({order:row.order,destination:a,expected:b});
  }
  const groups=Object.fromEntries(GROUPS.map(a=>{
    const {exposed,observed,ledger}=cohort[a];
    return [a,{exposed,observed:observed.size,ledger:ledger.size,observedRate:exposed?observed.size/exposed:null,ledgerRate:exposed?ledger.size/exposed:null}];
  }));
  const outcome=mismatches.length||orphan.length||duplicates.size||multi?'BLOCK':GROUPS.some(a=>groups[a].exposed<50)?'WAIT':'PASS';
  return {groups,outcome,mismatches,orphan,conflictingOrders:[...duplicates],multiExposure:multi};
}
