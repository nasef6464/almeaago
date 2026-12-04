export type BankWeight = { bankId: string; percent: number };
export type BankMix = { count: number; weights: BankWeight[] };

export function bankMixQuotas({count, weights}: BankMix): number[] | null {
  if (!Number.isInteger(count) || count < 1 || count > 500 || weights.length < 2 || weights.length > 10
    || new Set(weights.map(w => w.bankId)).size !== weights.length
    || weights.some(w => !Number.isInteger(w.percent) || w.percent < 1 || w.percent > 99)
    || weights.reduce((n,w) => n+w.percent,0) !== 100) return null;
  const quotas = weights.map(w=>Math.floor(count*w.percent/100));
  const order = weights.map((w,i)=>({i, remainder:count*w.percent%100})).sort((a,b)=>b.remainder-a.remainder || a.i-b.i);
  const remaining=count-quotas.reduce((n,q)=>n+q,0);
  for(let i=0;i<remaining;i++) quotas[order[i].i]++;
  return quotas.every(q=>q>0) ? quotas : null;
}

export function allocateBankMix<T extends {id:string}>(quotas:number[], candidates:T[][]): T[] | null {
  const assigned=new Map<string,{bank:number; row:T}>();
  function augment(bank:number,visited:Set<number>):boolean{
    if(visited.has(bank)) return false;
    visited.add(bank);
    for(const row of candidates[bank]){
      const prior=assigned.get(row.id);
      if(!prior || (prior.bank!==bank && augment(prior.bank,visited))){
        assigned.set(row.id,{bank,row});
        return true;
      }
    }
    return false;
  }
  for(let bank=0;bank<quotas.length;bank++){
    for(let i=0;i<quotas[bank];i++){
      if(!augment(bank,new Set())) return null;
    }
  }
  return [...assigned.values()].map(x=>x.row);
}

export function shuffleBankItems<T>(items:T[]):T[]{
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}
