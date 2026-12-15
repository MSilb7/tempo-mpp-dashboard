"""Scheduled private rebuild. Only promote a complete candidate after local acceptance."""
import argparse
from datetime import datetime, timezone, timedelta
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
from analytics.catalog import canonical, sha, refresh, approve, load_catalog
from analytics.production import ROOT, inventory, build, read
from analytics.tokens import DEFAULT_REGISTRY
from analytics.client_registry import DEFAULT


def write(path,value):
    tmp=path.with_suffix('.new')
    with tmp.open('wb') as f:
        f.write(canonical(value))
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)


def renew(catalog, now):
    """Re-observe an unchanged directory. Never accept changed mappings silently."""
    pointer=read(catalog/'approved.json')['snapshotSha256']
    approved=read(catalog/'snapshots'/(pointer+'.json'))
    if now-datetime.fromisoformat(approved['observedAt']) < timedelta(days=4):
        return 'current'
    previous=catalog/'last-refresh.json'
    if previous.exists():
        report=read(previous)
        if now-datetime.fromisoformat(report['observedAt'])<timedelta(hours=24):
            return 'review' if report.get('diff',{}).get('requiresReview') else 'retry later'
    result=refresh(catalog)
    if result['diff']['requiresReview']:
        return 'review'
    approve(catalog,result['candidateId'],expected_current=pointer)
    return 'renewed'


def tick(config,now):
    home=Path(config['home']).resolve()
    if not home.is_relative_to((ROOT/'.local').resolve()) or config['synthetic']:
        raise ValueError('Private live warehouse required')
    if shutil.disk_usage(home).free<5*1024**3:
        raise ValueError('Storage headroom below 5 GiB')
    with (home/'refresh.lock').open('a') as f:
        fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        folder=Path(config['catalog'])
        try:
            catalog_state=renew(folder,now)
        except (OSError,ValueError):
            # Keep ingesting. The release path still checks the approved catalog.
            catalog_state='refresh failed'
        sources=inventory(config)
        revisions={key:v['revision'] for key,v in sources.items()}
        mappings=sha(canonical([read(folder/'approved.json'),read(DEFAULT),read(DEFAULT_REGISTRY)]))
        state_file=home/'refresh.json'
        previous=read(state_file) if state_file.exists() else {}
        shared=Path(config['groups'][0]['store'])
        report=read(shared/'status.json')
        end=now.replace(minute=0,second=0,microsecond=0)
        ready=(bool(report['hours']) and not report['unavailable'] and not (shared/'paused.json').exists() and
               report['hours'][0]['searchScope']=='broad' and
               datetime.fromisoformat(report['hours'][0]['endUtc'])==end and
               not any(h['pending'] or h['quarantined'] or not h['windowsComplete'] for h in report['hours']))
        current=home/'accepted.json'
        accepted=read(current) if current.exists() else {}
        publish=ready and (accepted.get('end')!=end.isoformat().replace('+00:00','Z') or
                           accepted.get('mappings')!=mappings or accepted.get('cutover')!=config['cutover'])
        generation=sha(canonical([revisions,mappings]))
        if previous.get('generation')!=generation or publish:
            build(home,config,publish)
        if publish:
            candidate=read(home/'candidate.json')
            if datetime.fromisoformat(candidate['end'])!=end:
                raise ValueError('Stale or unexpected hour')
            bundle=home/'releases'/(candidate['digest']+'.bundle')
            subprocess.run(['node','browser/verify-release.mjs',str(bundle)],cwd=ROOT,check=True,timeout=120)
            write(current,dict(candidate,mappings=mappings,cutover=config['cutover']))
        result=dict(generation=generation,checked=now.isoformat(),ready=ready,staged=publish,
                    catalog=catalog_state,manifests=len(revisions))
        write(state_file,result)
        return result


if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument('config',type=Path)
    print(json.dumps(tick(read(parser.parse_args().config),datetime.now(timezone.utc))))
