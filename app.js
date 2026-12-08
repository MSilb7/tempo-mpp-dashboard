import {select, formatAmount} from './lib/dashboard-model.mjs';
const $ = id => document.getElementById(id);
const names = {free_credit:'Free credit', paid_reported:'Reported paid', paid_inferred:'Inferred paid', unknown:'Unknown', paid_top_up:'Paid top-up', refund:'Refund', customer_charge:'Customer charge', provider_settlement:'Provider settlement', funding:'Funding', internal:'Internal', fee:'Fee'};
const name = value => names[value] || value;
function cell(text) { const el = document.createElement('td'); el.textContent = text; return el; }
function row(table, values) { const tr = document.createElement('tr'); values.forEach(v => tr.append(cell(v))); $(table).append(tr); }
function evidence(e = {}) {
  return `${e.basis || 'unknown'}; confidence: ${e.confidence || 'unknown'}${e.assertionRef ? '\nAssertion ' + e.assertionRef : ''}${e.sourceRef ? '\nSource ' + e.sourceRef : ''}${e.recordedAt ? '\nRecorded ' + e.recordedAt : ''}`;
}
function membership(items) {
  return (items || []).map(e=>`Wallet membership: ${evidence(e)}\nValid ${e.validFrom} until ${e.validTo || 'open-ended'} (exclusive end)`).join('\n');
}
function option(selectId, value, text) { const el=document.createElement('option'); el.value=value; el.textContent=text; $(selectId).append(el); }
function render(data) {
  const f=Object.fromEntries(['token','role','tool','from','to','cadence'].map(id=>[id,$(id).value]));
  const token=data.tokens.find(t=>t.id===f.token);
  if (!token) { $('status').textContent='No eligible token activity in this publication.'; return; }
  const result=select(data,f);
  $('status').textContent=f.from && f.to && f.from>f.to ? 'The start date is after the end date.' : result.payments.length ? '' : 'No observed payments match these filters. This does not establish zero chain activity.';
  $('amount').textContent=formatAmount(result.amount,token);
  $('payment-count').textContent=result.payments.length;
  $('tx-count').textContent=result.transactions;
  $('payer-count').textContent=result.payers;
  $('recipient-count').textContent=result.recipients;
  $('amount-note').textContent=`${f.role==='all'?'Gross transfers across roles; not customer demand.':name(f.role)+', based on the evidence below.'} USD unavailable.`;
  for (const id of ['funding-rows','payment-rows','credit-rows','timeline']) $(id).replaceChildren();
  for (const g of result.groups) row('funding-rows',[name(g.origin),g.evidence,g.confidence,formatAmount(g.amount,token),g.ids.size]);
  const maximum=result.timeline.reduce((n,g)=>g.amount>n?g.amount:n,1n);
  for (const g of result.timeline) {
    const wrapper=document.createElement('div'); wrapper.className='chart-row';
    const label=document.createElement('span'); label.textContent=g.date;
    const bar=document.createElement('meter'); bar.min=0; bar.max=1000; bar.value=Number(g.amount*1000n/maximum); bar.setAttribute('aria-label',`${g.date}: ${formatAmount(g.amount,token)}`);
    const value=document.createElement('span'); value.textContent=`${formatAmount(g.amount,token)} / ${g.payments} movements / ${g.payers.size} payers`;
    wrapper.append(label,bar,value); $('timeline').append(wrapper);
  }
  for (const p of result.payments) {
    const funding=result.allocations.filter(a=>a.payment===p.id).map(a=>`${name(a.origin)}: ${formatAmount(a.amount,token)}\n${evidence(a.evidence)}\nAllocation: ${a.method} (${a.allocationBasis}); complete-history assumption: ${a.historyComplete ? 'yes' : 'no'}\nHistory assumption: ${evidence(a.historyEvidence)}\n${membership(a.membershipEvidence)}`).join('\n\n');
    row('payment-rows',[p.date,`${name(p.role)} / ${p.tool}`,formatAmount(p.amount,token),evidence(p.roleEvidence),evidence(p.toolEvidence),funding]);
  }
  for (const c of result.credits) row('credit-rows',[c.date,name(c.purpose),formatAmount(c.amount,token),`${evidence(c.evidence)}\n${membership(c.membershipEvidence)}`,
    c.inferenceConflict ? 'Conflict: explicit purpose wins; inferred paid disagrees' : c.ruleReason ? `${c.ruleReason} (rule v${c.ruleVersion})` : 'No rule inference']);
  if (!result.credits.length) row('credit-rows',[data.availability.fundingPolicy?'No observed inbound funding in this token/date selection.':'No wallet-funding policy loaded.','','','','']);
}
async function start() {
  const response=await fetch('/api/dashboard',{cache:'no-store'});
  if (!response.ok) throw new Error('Dashboard publication is unavailable. Start scripts/preview.py with a validated warehouse or use the synthetic preview.');
  const data=await response.json();
  if (data.schemaVersion!==1 || typeof data.synthetic!=='boolean') throw new Error('Unsupported dashboard publication.');
  $('mode').textContent=data.synthetic?'Synthetic acceptance sample':'Private saved production sample';
  const c=data.coverage;
  $('coverage').textContent=`Observed dates: ${c.start} through ${c.end}. ${c.scope} Incomplete daily coverage; selection bias applies. Acquired ${c.acquiredFrom} through ${c.acquiredThrough}. Self-transfers excluded: ${c.selfTransfersExcluded}.`;
  for (const t of data.tokens) option('token',t.id,`${t.symbol || 'Unreviewed token'} — ${t.id}`);
  for (const tool of [...new Set(data.payments.map(p=>p.tool))].sort()) option('tool',tool,tool);
  $('from').value=c.start; $('to').value=c.end;
  $('rule').textContent=data.rule?`Provisional funding rule v${data.rule.version}: ${data.rule.confidence} confidence, ${data.rule.status}. Applies to event times from ${data.rule.validFrom} until ${data.rule.validTo} (exclusive). Later events remain unknown unless separately evidenced.`:'No provisional funding rule selected.';
  $('footer').textContent=`Publication ${data.publication}.${data.fundingPolicy ? ' Funding policy '+data.fundingPolicy.reference+', recorded '+data.fundingPolicy.recordedAt+'; registry '+data.fundingPolicy.registryRef+'.' : ''} Frozen local preview; restart after a successful rebuild to load a new publication. Opaque references are not anonymization; keep this sample private.`;
  for (const id of ['token','role','tool','from','to','cadence']) $(id).addEventListener('change',()=>render(data));
  $('dashboard').hidden=false; render(data);
}
start().catch(error=>{ $('dashboard').hidden=true; $('status').textContent=error.message; });
