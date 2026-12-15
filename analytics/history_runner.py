"""One historical shard per wake, under the existing cursor and shared free verifier."""
import argparse
from contextlib import closing
from datetime import datetime, timedelta, timezone
import fcntl
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import shutil

ROOT=Path(__file__).resolve().parents[1]
HOUR=timedelta(hours=1)


def read(file):
    return json.loads(Path(file).read_bytes())


def allowed(shared, now):
    if (shared/'paused.json').exists() or (shared/'lock').exists():
        return False
    if now.minute < 16 or now.minute >= 54:
        return False
    status=read(shared/'status.json')
    if (status['unavailable'] or not status['hours'] or
            any(h['pending'] or h['quarantined'] or not h['windowsComplete']
                for h in status['hours']+status['retained'])):
        return False
    latest=status['hours'][0]
    if latest['searchScope']!='broad' or datetime.fromisoformat(latest['endUtc'])!=now.replace(minute=0,second=0,microsecond=0):
        return False
    clock=int(now.timestamp()*1000)
    if (shared/'pace.json').exists() and read(shared/'pace.json')['resumeAt']>clock:
        return False
    active=[r for r in read(shared/'budget.json') if r['time']>clock-3600000]
    return sum(r['receipts'] for r in active)<35000 and sum(r['rpc'] for r in active)<120000


def cursor(root):
    with closing(sqlite3.connect((root/'cursor.sqlite').as_uri()+'?mode=ro',uri=True)) as db:
        first,pending=db.execute('SELECT first,next FROM cursor WHERE id=1').fetchone()
    return datetime.fromisoformat(first),datetime.fromisoformat(pending)


def command(*args):
    subprocess.run(list(args),cwd=ROOT,check=True)


def tick(config):
    shared=Path(config['groups'][0]['store'])
    plan=config['history']
    root=Path(plan['root']).resolve()
    if not root.is_relative_to((ROOT/'.local').resolve()):
        raise ValueError('Historical cursor must be private')
    with (root/'tick.lock').open('a') as handle:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if shutil.disk_usage(root).free < 5*1024**3:
            raise ValueError('Low disk space')
        if (root/'hold.json').exists():
            raise ValueError('Historical runner needs review')
        if not allowed(shared,datetime.now(timezone.utc)):
            return 'Fresh priority or provider cooldown'
        first,pending=cursor(root)
        if first!=datetime.fromisoformat(plan['first']) or pending<first+HOUR:
            raise ValueError('Missing original pilot or changed cursor origin')
        previous=root/((pending-HOUR).strftime('%Y-%m-%dT%H')+'-campaign')
        store=root/'supplement' if previous.name==plan['pilot'] else Path(str(previous)+'-supplement')
        state=read(store/'status.json') if (store/'status.json').exists() else None
        if state:
            if state['unavailable'] or len(state['hours'])!=1:
                raise ValueError('Historical coverage missing')
            row=state['hours'][0]
            if (datetime.fromisoformat(row['endUtc'])!=pending or row['searchScope']!='broad'
                    or not row['windowsComplete'] or row['quarantined']):
                raise ValueError('Historical shard needs review')
        if state and not row['pending']:
            if pending>=datetime.fromisoformat(plan['stop']):
                return 'Historical range complete'
            template=read(root/'template.json')
            if template['tokens']!='all-native' or template['fingerprints']!='any':
                raise ValueError('Not a broad template')
            try:
                command(sys.executable,'-m','analytics.hourly_cursor','--root',str(root),
                        '--first-hour',first.isoformat())
            except subprocess.CalledProcessError:
                # Never retry an ambiguous discovery automatically or reset its debits.
                (root/'hold.json').write_text(json.dumps(dict(hour=pending.isoformat(),reason='inspect discovery')))
                raise
            if cursor(root)!=(first,pending+HOUR):
                raise ValueError('Unexpected cursor advance')
            previous=root/(pending.strftime('%Y-%m-%dT%H')+'-campaign')
        if not allowed(shared,datetime.now(timezone.utc)):
            return 'Resume verification on next wake'
        command('node','scripts/verify-free.mjs','history',str(shared),str(previous))
        return 'Checked '+previous.name


if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument('config',type=Path)
    args=parser.parse_args()
    print(datetime.now(timezone.utc).isoformat(),tick(read(args.config)))
