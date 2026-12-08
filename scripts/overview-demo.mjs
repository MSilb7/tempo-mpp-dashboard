// Invented presentation scenario, not a SQLMesh publication or live population.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function overviewDemo() {
  const data=JSON.parse(readFileSync(new URL('../data/dashboard-demo.json',import.meta.url)));
  const template=data.payments[0], allocation=data.allocations[0];
  data.payments=[]; data.allocations=[]; data.credits=[];
  data.publication='synthetic-overview-eight-weeks-v1';
  data.scenario={id:'overview-eight-weeks-v1',completeSyntheticSpan:true};
  data.coverage={...data.coverage,start:'2026-01-05',end:'2026-03-01',completeForDays:false,
    acquiredFrom:null,acquiredThrough:null,selfTransfersExcluded:0,
    scope:'Invented eight-week UI scenario; no production or population coverage.'};
  data.tokens.push({id:'synthetic:secondary',symbol:'SYN',decimals:6});
  data.fundingPolicy=null; data.rule=null; data.availability.fundingPolicy=false;
  const origins=[['free_credit','operator-reported','reported',40],['paid_reported','user-reported','reported',25],
    ['paid_reported','operator-reported','reported',20],['paid_inferred','model-inferred','low',10],['unknown','unknown','unknown',5]];
  for(let week=0;week<8;week++) {
    const entries=[['Search',0,2*(week+1),'customer_charge',`payer-${week%4}`],
      ['Extract',2,week+1,'customer_charge',`payer-${(week+1)%4}`],
      ['Inference',4,2,'customer_charge',`payer-extra-${week%2}`],
      ['Search',5,week+1,'provider_settlement','settlement'],['unknown',6,0.5,'unknown','unresolved'],
      ['Search',1,0.25,'customer_charge','secondary']];
    entries.forEach(([tool,offset,units,role,payer],i)=>{
      const date=new Date(Date.UTC(2026,0,5+week*7+offset)).toISOString().slice(0,10);
      const p={...structuredClone(template),id:`synthetic-payment-${week}-${i}`,transaction:`synthetic-tx-${week}-${i}`,
        payer:`synthetic-${payer}`,recipient:`synthetic-service-${tool}`,date,tool,role,
        token:i===5?data.tokens[1].id:data.tokens[0].id,amount:String(units*1000000)};
      data.payments.push(p);
      for(const [origin,basis,confidence,percentage] of role==='customer_charge'?origins:[['unknown','unknown','unknown',100]]) {
        data.allocations.push({...structuredClone(allocation),payment:p.id,
          amount:String(BigInt(p.amount)*BigInt(percentage)/100n),origin,
          evidence:{basis,confidence,assertionRef:'synthetic-assertion',sourceRef:'synthetic-source',recordedAt:'2026-03-02T00:00:00Z'}});
      }
    });
  }
  return data;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(overviewDemo()));
