"""Run the private backlog in bounded batches, compacting between batches."""
import argparse
import fcntl
import os
from pathlib import Path
import subprocess
import sys
import time
from analytics.archive_runner import ROOT, HOME, FIRST, CUT, H


def session(catalog, prior, minutes):
    import json
    start = time.monotonic()
    os.umask(0o077)
    if HOME.resolve()!=HOME:
        raise ValueError('Unsafe directory')
    HOME.mkdir(exist_ok=True,parents=True)
    with (HOME/'session.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        while not (HOME/'PAUSE').exists():
            # Compact in a separate process so DuckDB cannot accumulate across days.
            args = [sys.executable,'-m','analytics.archive','--catalog',str(catalog)]
            if prior:
                args += ['--prior',str(prior)]
            if prior or next((HOME/'hours').glob('*/complete.json'),None):
                subprocess.run(args,cwd=ROOT,check=True,pass_fds=(lock.fileno(),))
            if (HOME/'history.json').exists():
                rows=json.loads((HOME/'history.json').read_bytes())['hours']
                if len(rows)==(CUT-FIRST)//H:
                    print('All requested hours audited. Review the staged index before promotion.')
                    return
            remaining=int(minutes-(time.monotonic()-start)/60)
            if remaining<1:
                return
            subprocess.run([sys.executable,'-m','analytics.archive_runner','--scope','broad-all-native',
                            '--hours','24','--minutes',str(min(remaining,90))],
                           check=True,cwd=ROOT,pass_fds=(lock.fileno(),))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog',type=Path,required=True)
    parser.add_argument('--prior',type=Path)
    parser.add_argument('--minutes',type=int,default=90,choices=range(1,1441),metavar='1..1440')
    parser.add_argument('--scope',required=True,choices=['broad-all-native'])
    args=parser.parse_args()
    session(args.catalog.resolve(),args.prior.resolve() if args.prior else None,args.minutes)
