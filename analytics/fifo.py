"""Conservative per-wallet/token FIFO over the shared wallet-flow report.

Opening/history completeness is an explicit sourced assumption, never inferred
from a selected receipt window. No price conversion or automatic refund tracing.
"""
from collections import defaultdict, deque
from datetime import date, datetime, timezone
import re


def allocate(report, openings):
    state = {}; lots = []; allocations = []
    for o in openings:
        required = {'chainId','wallet','token','asOf','amountAtomic','historyComplete','evidenceLevel','source'}
        if set(o)!=required or type(o['historyComplete']) is not bool or o['evidenceLevel'] not in ('user-reported','operator-reported','model-inferred') or not o['source']:
            raise ValueError('Opening state requires sourced history and balance assumptions')
        if not isinstance(o['chainId'],str) or not o['chainId'].isdigit() or any(not isinstance(o[k],str) or not re.fullmatch(r'0x[0-9a-f]{40}',o[k]) for k in ('wallet','token')):
            raise ValueError('Invalid opening identity')
        key=(o['chainId'],o['wallet'],o['token'])
        if key in state or not isinstance(o['amountAtomic'],str) or not o['amountAtomic'].isdigit():
            raise ValueError('Duplicate opening or invalid atomic balance')
        at=datetime.fromisoformat(o['asOf'].replace('Z','+00:00'))
        if at.utcoffset() is None:
            raise ValueError('Opening time requires timezone')
        if o['historyComplete']:
            # Membership filtering can hide real debits outside an asserted
            # interval. A complete FIFO ledger needs continuous membership
            # from its opening through the last selected event for this token.
            start = at.astimezone(timezone.utc).date().toordinal()
            through = max([start] + [date.fromisoformat(r['date']).toordinal()
                for r in report['rows']
                if (r['transfer']['chainId'], r['transfer']['token']) == (key[0], key[2])
                and key[1] in {a['address'] for a in r['walletAssertions']}])
            cursor = start
            intervals = sorted((date.fromisoformat(a['validFrom']).toordinal(),
                date.fromisoformat(a['validTo']).toordinal() if a.get('validTo') else date.max.toordinal()+1)
                for a in report['assertions']['wallets']
                if (a['chainId'], a['address']) == key[:2])
            for lo, hi in intervals:
                if lo > cursor:
                    break
                cursor = max(cursor, hi)
                if cursor > through:
                    break
            if cursor <= through:
                raise ValueError('Complete FIFO history requires continuous wallet membership coverage')
        state[key]=dict(complete=o['historyComplete'], at=int(at.timestamp()), queue=deque())
        amount=int(o['amountAtomic'])
        if amount:
            lot=dict(lotId='opening:'+':'.join(key),wallet=key[1],token=key[2],chainId=key[0],
                     origin='unknown',evidenceLevel=o['evidenceLevel'],confidence='unknown',
                     sourceAssertionId=None,source=o['source'],parentLotId=None,amountAtomic=str(amount),remainingAtomic=str(amount))
            lots.append(lot);state[key]['queue'].append(lot)
    def get(key):
        return state.setdefault(key,dict(complete=False,at=None,queue=deque()))
    def credit(key, transfer_id, amount, origin='unknown', evidence='unknown', confidence='unknown', assertion=None, source=None, parent=None):
        lot=dict(lotId=transfer_id+':lot:'+str(len(lots)),wallet=key[1],token=key[2],chainId=key[0],
                 origin=origin,evidenceLevel=evidence,confidence=confidence,sourceAssertionId=assertion,
                 source=source,parentLotId=parent,amountAtomic=str(amount),remainingAtomic=str(amount))
        lots.append(lot);get(key)['queue'].append(lot)
    # Canonical log indexes are block-global. Reject ambiguous ordering rather
    # than inventing transaction order from a hash.
    rows=sorted(report['rows'], key=lambda r:(int(r['transfer']['blockNumber']),int(r['transfer']['logIndex']),r['transfer']['id']))
    positions=set()
    for row in rows:
        t=row['transfer'];position=(t['chainId'],t['blockNumber'],t['logIndex'])
        if position in positions:raise ValueError('Ambiguous FIFO event ordering')
        positions.add(position)
        t=row['transfer']; amount=int(t['amountAtomic']); members={a['address'] for a in row['walletAssertions']}
        sender=(t['chainId'],t['payer'],t['token']); receiver=(t['chainId'],t['recipient'],t['token'])
        for key in (sender,receiver):
            if key[1] in members and get(key)['at'] is not None and int(t['timestamp']) < get(key)['at']:
                raise ValueError('Selected history predates supplied opening state')
        # A transfer to the same address changes neither balance nor FIFO order.
        if sender == receiver:
            continue
        pieces=[]
        if t['payer'] in members:
            st=get(sender);left=amount
            while left and st['queue']:
                lot=st['queue'][0];n=min(left,int(lot['remainingAtomic']));left-=n
                lot['remainingAtomic']=str(int(lot['remainingAtomic'])-n)
                if int(lot['remainingAtomic'])==0:st['queue'].popleft()
                pieces.append((lot,n))
            if left:
                if st['complete']:
                    raise ValueError('Complete-history balance deficit; later funding cannot cover earlier debit')
                pieces.append((None,left))
            for lot,n in pieces:
                known=st['complete'] and lot is not None
                a=dict(allocationId=t['id']+':allocation:'+str(len(allocations)),transferId=t['id'],
                       chainId=t['chainId'],wallet=t['payer'],token=t['token'],date=row['date'],
                       direction=row['direction'],purpose=row['classification']['purpose'],amountAtomic=str(n),
                       origin=lot['origin'] if known else 'unknown',
                       evidenceLevel=lot['evidenceLevel'] if known else 'unknown',
                       confidence=lot['confidence'] if known else 'unknown',
                       lotId=lot['lotId'] if lot else None,sourceAssertionId=lot['sourceAssertionId'] if known else None,
                       historyCompleteAssumption=st['complete'],allocationEvidenceLevel='model-inferred')
                allocations.append(a)
                if t['recipient'] in members:
                    credit(receiver,t['id'],n,a['origin'],a['evidenceLevel'],a['confidence'],
                           a['sourceAssertionId'],lot['source'] if known else None,a['lotId'])
        elif t['recipient'] in members:
            a=row['labelAssertions']['purpose'];origin='unknown';evidence='unknown';confidence='unknown'
            if a and not row.get('crossTokenFlowCandidate'):
                evidence=a['evidenceLevel'];confidence=row['purposeConfidence']
                if a['value']=='paid_top_up':
                    origin='paid_inferred' if evidence=='model-inferred' else 'paid_reported'
                elif a['value']=='free_credit':origin='free_credit'
                # Unlinked refunds and all other inflows stay unknown provenance.
            credit(receiver,t['id'],amount,origin,evidence,confidence,a['id'] if a else None,a['source'] if a else None)
    groups=defaultdict(lambda:dict(amount=0,payments=set(),wallets=set()))
    for a in allocations:
        key=tuple(a[k] for k in ('date','chainId','token','direction','purpose','origin','evidenceLevel','confidence'))
        g=groups[key];g['amount']+=int(a['amountAtomic']);g['payments'].add(a['transferId']);g['wallets'].add(a['wallet'])
    daily=[dict(zip(('date','chainId','token','direction','purpose','origin','evidenceLevel','confidence'),k)) |
           dict(amountAtomic=str(v['amount']),paymentCount=len(v['payments']),walletCount=len(v['wallets'])) for k,v in sorted(groups.items())]
    return dict(schemaVersion=1,method='fifo-v1',openings=openings,lots=lots,allocations=allocations,daily=daily,
        limitations=['FIFO is a model assumption, not physical tracing or customer-spend evidence.',
          'Without an explicit complete-history opening assumption, all debit provenance is unknown.',
          'Reported paid and inferred paid origins remain separate; source evidence is not authenticated.',
          'Balance-changing outflows consume balances, including fees, burns, withdrawals and internal transfers; self-transfers do not.',
          'Internal same-token transfers preserve allocated lineage; unlinked refunds and cross-token conversion inflows remain unknown.',
          'No verified conversion/refund-link adapter exists. Tokens are never pooled. A split payment can appear in multiple origin counts.'])
