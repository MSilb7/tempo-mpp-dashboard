"""Invented 56-day scenario. Never reads a warehouse or calls a network."""
from datetime import date,timedelta,datetime,timezone
from unittest.mock import patch
from analytics.catalog import fingerprint,normalize_catalog,sha,canonical
from analytics.public_site import public_aggregates
TOKEN='4217:0x20c000000000000000000000b9537d11c60e8b50'

def fixture():
    registry=dict(version=1,entries=[dict(id=f'app-{i}',label=f'Example App {i}',clientId=f'app-{i}.example',source=f'https://app-{i}.example/',observedAt='2026-01-01') for i in range(14)])
    raw=normalize_catalog(dict(version=1,services=[dict(id=f'tool-{i}',name=f'Example Tool {i}',realm=f'tool-{i}.example',status='active') for i in range(14)]+[dict(id=f'gateway-{i}',name=f'Gateway {i}',realm='gateway.example',status='active') for i in range(2)]),datetime.now(timezone.utc).isoformat())
    catalog=raw|dict(snapshotSha256=sha(canonical(raw)),maxAgeDays=7)
    rows=[]
    for day in range(56):
        for i in range(16 if day in (0,55) else 2):
            rows.append(dict(id=f'invented-payment-{day}-{i}',transaction=f'invented-tx-{day}',payer=f'invented-payer-{i%3}',recipient='4217:0x'+'a'*40,token=TOKEN,
                date=(date(2026,1,1)+timedelta(days=day)).isoformat(),amount=str((day+1)*(i+1)*10000),
                clientFingerprint=fingerprint(f'app-{i}.example') if i<15 else None,
                serverFingerprint=fingerprint(f'tool-{i}.example') if i<14 else fingerprint('gateway.example' if i==14 else 'unknown.example')))
    # Distinct nonzero unknown apps must remain distinct for concentration.
    rows.append(dict(rows[-2],id='another-unknown',clientFingerprint=fingerprint('another-unknown.example')))
    data=dict(schemaVersion=1,synthetic=True,payments=rows,coverage=dict(acquiredFrom=None,acquiredThrough=None,completeForDays=True,start='2026-01-01',end='2026-02-25'))
    with patch('analytics.client_server.load_registry',return_value=registry):
        return public_aggregates(data,catalog,include_destinations=True,include_graph=True)

if __name__=='__main__':
    import json
    print(json.dumps(fixture(),separators=(',',':')))
