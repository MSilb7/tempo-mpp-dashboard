"""Single-process, resumable free-only acquisition. No scheduler or publication."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
HOME = ROOT / '.local/history-v1'
AUTH = ROOT / '.local/history-budget-v1.json'
H = 3600000
FIRST = 1768593600000
CUT = 1797339600000


def write(path, data):
    temp = path.with_suffix('.part')
    with temp.open('w') as out:
        json.dump(data, out)
        out.flush()
        os.fsync(out.fileno())
    os.replace(temp, path)
    directory = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def reserve(state, now):
    if state.get('stop'):
        raise ValueError('Safety hold')
    if now < state.get('last', 0):
        raise ValueError('Clock moved backwards')
    ledger = [r for r in state['ledger'] if now - r['at'] < H]
    if sum(r['calls'] for r in ledger) + 14000 > 140000 or sum(r['attempts'] for r in ledger) + 4000 > 40000:
        return max(ledger[0]['at'] + H, state.get('resumeAt', 0))
    if now < state.get('resumeAt', 0):
        return state['resumeAt']
    ledger.append(dict(at=now, calls=14000, attempts=4000))
    state.update(ledger=ledger, last=now)
    return 0


def run(hours, until):
    os.umask(0o077)
    if HOME.resolve() != HOME or AUTH.is_symlink():
        raise ValueError('Unsafe storage')
    HOME.mkdir(parents=True, exist_ok=True)
    with (HOME/'writer.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if not AUTH.exists() and (HOME/'hours').exists():
            raise ValueError('Missing independent budget')
        state = json.loads(AUTH.read_bytes()) if AUTH.exists() else dict(ledger=[], delay=600)
        start = time.monotonic()
        count = 0
        index=HOME/'history.json'
        covered={row[0] for row in json.loads(index.read_bytes())['hours']} if index.exists() else set()
        pending = state.setdefault('timeouts', {})
        slots = list(range(CUT-H, FIRST-H, -H))
        # Revisit old debt first in each new session. Within a session do not loop on a stuck range.
        for at in slots:
            if at in covered:
                continue
            done = HOME/'hours'/str(at)/'complete.json'
            if done.exists():
                if not (done.parent/'facts.gz').exists():
                    raise ValueError('Missing committed facts')
                continue
            while True:
                if count >= hours or time.monotonic()-start >= until or (HOME/'PAUSE').exists():
                    return
                if shutil.disk_usage(HOME).free < 15*1024**3:
                    raise ValueError('Keep 15 GiB free')
                now = time.time_ns()//1000000
                wait = reserve(state, now)
                if wait:
                    time.sleep(min(10, (wait-now)/1000))
                    continue
                write(AUTH, state)
                result = json.loads(subprocess.check_output(
                    ['node','--max-old-space-size=256','edge/archive.mjs','--broad-all-native',str(at),str(state['delay'])],
                    cwd=ROOT, timeout=850, pass_fds=(lock.fileno(),)))
                stats = result['stats']
                if result['at'] != at:
                    raise ValueError('Range mismatch')
                state['ledger'][-1].update(calls=stats['calls'], attempts=stats['attempts'])
                state['ledger'][-1]['at'] = time.time_ns()//1000000
                state['delay'] = max(400, stats['delay']-50)
                if 'error' in result:
                    state.update(delay=2000, resumeAt=result['resumeAt'])
                    if 'timeout' in result['error'].lower() or 'fetch failed' in result['error']:
                        pending[str(at)] = pending.get(str(at),0)+1
                    if not any(k in result['error'] for k in ('throttle','deadline','allowance','timeout','fetch failed','aborted')):
                        state['stop'] = True
                else:
                    pending.pop(str(at),None)
                write(AUTH, state)
                with (HOME/'runs.jsonl').open('a') as log:
                    log.write(json.dumps(result)+'\n')
                print(datetime.fromtimestamp(at/1000, timezone.utc), result.get('error',result.get('count')), flush=True)
                if 'error' not in result:
                    write(done,result)
                    count += 1
                    break
                if state.get('stop'):
                    raise ValueError('Safety hold')
                if pending.get(str(at),0)>=2:
                    break


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scope', choices=['broad-all-native'], required=True)
    parser.add_argument('--hours', type=int, default=7)
    parser.add_argument('--minutes', type=int, default=90)
    args = parser.parse_args()
    if not (1 <= args.hours <= 10000 and 1 <= args.minutes <= 1440):
        parser.error('Invalid limits')
    run(args.hours, args.minutes*60)
