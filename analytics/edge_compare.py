"""Read-only parity input for edge/compare.mjs. Never write its stdout outside private storage."""
import json
import sys
import duckdb
from datetime import datetime
from pathlib import Path


def extract(home, digest):
    data=json.loads((home/'releases'/digest/'public-data.json').read_bytes())
    days=data['coverage']['acquisition']['requestedDays']
    first=datetime.fromisoformat(days[0]['fromUtc'])
    last=datetime.fromisoformat(days[-1]['untilUtc'])
    with duckdb.connect(str(home/'warehouse.duckdb'),read_only=True,config={'threads':1}) as db:
        windows=db.execute("""SELECT start_utc,min(from_block),max(to_block),count(*),sum(discovered),sum(pending)
            FROM tempo.usage_coverage WHERE scope='broad' AND start_utc>=? AND start_utc<?
            GROUP BY start_utc ORDER BY start_utc""",[first,last]).fetchall()
        hours={}
        for time,lo,hi,n,count,pending in windows:
            if pending: raise ValueError('Pending')
            at=int(time.timestamp())*1000
            hours[at]=dict(at=at,lo=lo,hi=hi,windows=n,count=count,records=[])
        rows=db.execute("""SELECT u.start_utc,m.record,u.exclusion_reason,f.transfer_id,f.client_key,
                f.service_key,cast(f.usd_micro as varchar),f.token,cast(f.amount_atomic as varchar)
            FROM tempo.usage_movements u JOIN raw.usage_movements m USING(transfer_id)
            JOIN raw.usage_candidates c USING(manifest_id,tx)
            JOIN raw.usage_windows w ON w.manifest_id=m.manifest_id AND w.from_block=c.from_block
            LEFT JOIN tempo.public_payment_facts f ON f.transfer_id=u.transfer_id
            WHERE w.scope='broad' AND u.start_utc>=? AND u.start_utc<?""",[first,last]).fetchall()
        for time,record,*expected in rows:
            hours[int(time.timestamp())*1000]['records'].append([json.loads(record),expected])
    return dict(hours=list(hours.values()),data=data)


if __name__=='__main__':
    print(json.dumps(extract(Path(sys.argv[1]),sys.argv[2])))
