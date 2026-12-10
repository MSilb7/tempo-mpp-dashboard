import {exactNumber,dateLabel,timestampLabel,periodLabel,shareLabel} from './public-site/chart-format.mjs';
import {formatAmount} from './lib/dashboard-model.mjs';
import {overview,percentChange,shiftDay} from './lib/dashboard-overview.mjs';
import {activityChart,fundingChart} from './lib/dashboard-charts.mjs';
const $ = id => document.getElementById(id);
const names = {free_credit:'Free credit', paid_reported:'Reported paid', paid_inferred:'Inferred paid', unknown:'Unknown', paid_top_up:'Paid top-up', refund:'Refund', customer_charge:'Customer charge', provider_settlement:'Provider settlement', funding:'Funding', internal:'Internal', fee:'Fee'};
const name = value => names[value] || value;
function cell(text) { const el = document.createElement('td'); el.textContent = typeof text==='number' || typeof text==='bigint'?exactNumber(text):text; return el; }
function row(table, values) { const tr = document.createElement('tr'); values.forEach(v => tr.append(cell(v))); $(table).append(tr); }
function evidence(e = {}) {
  return `${e.basis || 'unknown'}; confidence: ${e.confidence || 'unknown'}${e.assertionRef ? '\nAssertion ' + e.assertionRef : ''}${e.sourceRef ? '\nSource ' + e.sourceRef : ''}${e.recordedAt ? '\nRecorded ' + timestampLabel(e.recordedAt) : ''}`;
}
function membership(items) {
  return (items || []).map(e=>`Wallet membership: ${evidence(e)}\nValid ${timestampLabel(e.validFrom)} until ${e.validTo?timestampLabel(e.validTo):'open-ended'} (exclusive end)`).join('\n');
}
function option(selectId, value, text) { const el=document.createElement('option'); el.value=value; el.textContent=text; $(selectId).append(el); }
function render(data) {
  const f=Object.fromEntries(['token','role','tool','from','to','cadence'].map(id=>[id,$(id).value]));
  const token=data.tokens.find(t=>t.id===f.token);
  if (!token) { $('status').textContent='No eligible token activity in this publication.'; return; }
  const missingDates=!f.from || !f.to;
  const result=overview(data,missingDates?{...f,from:'9999-12-31',to:'0001-01-01'}:f);
  $('filter-summary').textContent=`${dateLabel(f.from)} – ${dateLabel(f.to)}`;
  $('selection-label').textContent=`${name(f.role==='all'?'All roles':f.role)} · ${dateLabel(f.from)} – ${dateLabel(f.to)}`;
  $('volume-title').textContent=f.role==='customer_charge'?'Customer spending':f.role==='provider_settlement'?'Provider settlement':'Transfer volume';
  $('tool-count').textContent=exactNumber(result.tools.filter(t=>t.tool!=='unknown').length);
  $('tool-note').textContent=result.tools.some(t=>t.tool==='unknown')?'Plus unresolved tool activity':'Resolved tool labels in selection';
  for(const [id,value,prior] of [['amount-change',result.amount,result.previous?.amount],['payment-change',result.payments.length,result.previous?.payments.length],['payer-change',result.payers,result.previous?.payers]]) {
    const change=percentChange(value,prior??null);
    $(id).textContent=change===null?'':`${change} vs previous period`;
    $(id).classList.toggle('negative',change?.startsWith('−')??false);
  }
  $('comparison-note').textContent=result.comparisonAvailable?`Synthetic scenario comparison: ${dateLabel(result.previousFrom)} – ${dateLabel(result.previousTo)}. A zero prior value has no percentage change.`:'Period comparison unavailable: a complete preceding window is required.';
  const metric=$('chart-metric').value;
  activityChart($('activity-chart'),result.timeline,metric,token,f.cadence);
  $('chart-subtitle').textContent=metric==='amount'?`${token.symbol||'Atomic units'} · ${f.cadence==='week'?'UTC calendar weeks':f.cadence==='month'?'UTC calendar months':'UTC days'}`:metric==='payers'?'Distinct addresses within each calendar bucket':'Canonical payment movements';
  $('chart-note').textContent=result.completeSyntheticSpan?'Invented scenario; empty buckets are zero only within its complete date span.':'Selected observations only. Gaps are unobserved; no complete trend or growth claim.';
  $('change-drivers').replaceChildren();
  if(result.comparisonAvailable) {
    const changes=new Map();
    for(const p of result.payments) changes.set(p.tool,(changes.get(p.tool)||0n)+BigInt(p.amount));
    for(const p of result.previous.payments) changes.set(p.tool,(changes.get(p.tool)||0n)-BigInt(p.amount));
    const magnitude=n=>n<0n?-n:n;
    for(const [tool,change] of [...changes].sort((a,b)=>magnitude(a[1])>magnitude(b[1])?-1:magnitude(a[1])<magnitude(b[1])?1:a[0].localeCompare(b[0]))) {
      const item=document.createElement('div');item.className='driver';
      const label=document.createElement('span');label.textContent=tool;
      const value=document.createElement('strong');value.textContent=(change<0n?'−':'+')+formatAmount(magnitude(change),token);
      item.append(label,value);$('change-drivers').append(item);
    }
    if(!changes.size) $('change-drivers').textContent='No observed tool activity in either scenario period.';
  } else $('change-drivers').textContent='Unavailable — a complete preceding period is required. No change is inferred from missing history.';
  fundingChart($('funding-composition'),result.groups,result.amount,token,name);
  $('tool-rows').replaceChildren();
  const rank=$('rank-by').value;
  const rankValue=t=>rank==='amount'?t.amount:BigInt(rank==='payments'?t.payments:t.payers.size);
  for(const t of result.tools.sort((a,b)=>rankValue(a)>rankValue(b)?-1:rankValue(a)<rankValue(b)?1:a.tool.localeCompare(b.tool))) {
    const tr=document.createElement('tr');
    for(const value of [t.tool,formatAmount(t.amount,token),shareLabel(t.amount,result.amount),t.payments,t.payers.size]) tr.append(cell(value));
    const action=cell('');const button=document.createElement('button');button.textContent='Filter';button.setAttribute('aria-label',`Filter to ${t.tool}`);
    button.addEventListener('click',()=>{$('tool').value=t.tool;render(data);});action.append(button);tr.append(action);$('tool-rows').append(tr);
  }
  if(!result.tools.length) row('tool-rows',['No observed tools','','','','','']);
  $('status').textContent=missingDates ? 'Choose both a start and end date.' : f.from && f.to && f.from>f.to ? 'The start date is after the end date.' : result.payments.length ? '' : 'No observed payments match these filters. This does not establish zero chain activity.';
  $('amount').textContent=formatAmount(result.amount,token);
  $('payment-count').textContent=exactNumber(result.payments.length);
  $('tx-count').textContent=exactNumber(result.transactions);
  $('payer-count').textContent=exactNumber(result.payers);
  $('recipient-count').textContent=exactNumber(result.recipients);
  $('amount-note').textContent=`${f.role==='all'?'Gross transfers across roles; not customer demand.':name(f.role)+'.'} USD unavailable.`;
  for (const id of ['funding-rows','payment-rows','credit-rows','timeline']) $(id).replaceChildren();
  for (const g of result.groups) row('funding-rows',[name(g.origin),g.evidence,g.confidence,formatAmount(g.amount,token),g.ids.size]);
  const maximum=result.timeline.reduce((n,g)=>g.amount>n?g.amount:n,1n);
  for (const g of result.timeline) {
    const wrapper=document.createElement('div'); wrapper.className='chart-row';
    const label=document.createElement('span'); label.textContent=periodLabel(g.date,f.cadence);
    const bar=document.createElement('meter'); bar.min=0; bar.max=1000; bar.value=Number(g.amount*1000n/maximum); bar.setAttribute('aria-label',`${g.date}: ${formatAmount(g.amount,token)}`);
    const value=document.createElement('span'); value.textContent=`${formatAmount(g.amount,token)} / ${exactNumber(g.payments)} movements / ${exactNumber(g.payers.size)} payers`;
    wrapper.append(label,bar,value); $('timeline').append(wrapper);
  }
  for (const p of result.payments) {
    const funding=result.allocations.filter(a=>a.payment===p.id).map(a=>`${name(a.origin)}: ${formatAmount(a.amount,token)}\n${evidence(a.evidence)}\nAllocation: ${a.method} (${a.allocationBasis}); complete-history assumption: ${a.historyComplete ? 'yes' : 'no'}\nHistory assumption: ${evidence(a.historyEvidence)}\n${membership(a.membershipEvidence)}`).join('\n\n');
    row('payment-rows',[dateLabel(p.date),`${name(p.role)} / ${p.tool}`,formatAmount(p.amount,token),evidence(p.roleEvidence),evidence(p.toolEvidence),funding]);
  }
  for (const c of result.credits) row('credit-rows',[dateLabel(c.date),name(c.purpose),formatAmount(c.amount,token),`${evidence(c.evidence)}\n${membership(c.membershipEvidence)}`,
    c.inferenceConflict ? 'Conflict: explicit purpose wins; inferred paid disagrees' : c.ruleReason ? `${c.ruleReason} (rule v${c.ruleVersion})` : 'No rule inference']);
  if (!result.credits.length) row('credit-rows',[data.availability.fundingPolicy?'No observed inbound funding in this token/date selection.':'No wallet-funding policy loaded.','','','','']);
}
async function start() {
  const response=await fetch('/api/dashboard',{cache:'no-store'});
  if (!response.ok) throw new Error('Dashboard publication is unavailable. Start scripts/preview.py with a validated warehouse or use the synthetic preview.');
  const data=await response.json();
  if (data.schemaVersion!==1 || typeof data.synthetic!=='boolean') throw new Error('Unsupported dashboard publication.');
  const multi=data.synthetic===true && data.scenario?.id==='overview-eight-weeks-v1';
  $('mode').textContent=multi?'Synthetic multi-week scenario':data.synthetic?'Synthetic acceptance sample':'Private saved production sample';
  const c=data.coverage;
  $('coverage').textContent=`Observed dates: ${dateLabel(c.start)} through ${dateLabel(c.end)}. ${c.scope} Incomplete daily coverage; selection bias applies. Acquired ${timestampLabel(c.acquiredFrom)} through ${timestampLabel(c.acquiredThrough)}. Self-transfers excluded: ${exactNumber(c.selfTransfersExcluded)}.`;
  $('coverage-summary').textContent=multi?'8 invented weeks • UI validation only':`${dateLabel(c.start)} – ${dateLabel(c.end)} • Selected receipts • Incomplete coverage`;
  $('scenario-note').textContent=multi?'This invented UI scenario is not an audited SQLMesh publication or evidence of actual adoption. Funding mixes are supplied synthetic allocations, not a new FIFO calculation.':'Saved observed activity; missing history cannot establish acquisition, retention or churn.';
  for (const t of data.tokens) option('token',t.id,t.symbol || 'Unreviewed token');
  for (const tool of [...new Set(data.payments.map(p=>p.tool))].sort()) option('tool',tool,tool);
  $('from').value=multi?shiftDay(c.end,-27):c.start; $('to').value=c.end;
  if(multi) { $('role').value='customer_charge';$('cadence').value='week'; }
  $('period').value=multi?'28':'all';
  $('period').addEventListener('change',()=>{const value=$('period').value;if(value==='custom') {$('from').focus();return;}$('from').value=value==='all'?c.start:shiftDay(c.end,1-Number(value));$('to').value=c.end;render(data);});
  for(const id of ['from','to']) $(id).addEventListener('change',()=>{$('period').value='custom';});
  $('filter-panel').open=!matchMedia('(max-width:800px)').matches;
  $('rule').textContent=data.rule?`Provisional funding rule v${data.rule.version}: ${data.rule.confidence} confidence, ${data.rule.status}. Applies to event times from ${timestampLabel(data.rule.validFrom)} until ${timestampLabel(data.rule.validTo)} (exclusive). Later events remain unknown unless separately evidenced.`:'No provisional funding rule selected.';
  $('footer').textContent=`Publication ${data.publication}.${data.fundingPolicy ? ' Funding policy '+data.fundingPolicy.reference+', recorded '+timestampLabel(data.fundingPolicy.recordedAt)+'; registry '+data.fundingPolicy.registryRef+'.' : ''} Frozen local preview; restart after a successful rebuild to load a new publication. Opaque references are not anonymization; keep this sample private.`;
  if(data.synthetic) $('footer').textContent=`${multi?'Invented UI scenario':'Audited synthetic acceptance publication'}: ${data.publication}. No live acquisition or paid calls. Refresh by restarting the local preview.`;
  for (const id of ['token','role','tool','from','to','cadence','chart-metric','rank-by']) $(id).addEventListener('change',()=>render(data));
  for(const link of document.querySelectorAll('a[href="#methodology"]')) link.addEventListener('click',()=>{$('methodology').open=true;});

  function showTab(tab) {
    for(const id of ['overview','growth','funding']) $(id+'-panel').hidden=id!==tab;
    document.querySelectorAll('[data-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tab===tab)));
    $('view-title').textContent={overview:'Overview',growth:'Growth & retention',funding:'Funding'}[tab];
    render(data);
  }
  document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>showTab(button.dataset.tab)));
  document.querySelector('.brand').addEventListener('click',()=>showTab('overview'));
  $('dashboard').hidden=false; render(data);
  window.addEventListener('resize',()=>render(data));
}
start().catch(error=>{ $('dashboard').hidden=true; $('status').textContent=error.message; });
