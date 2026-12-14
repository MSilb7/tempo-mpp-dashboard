"""Serialized local acquisition -> SQLMesh -> audited publication and recovery.

The coordinator and budget authority MUST survive independently of recovery
bundles. This does not establish distributed or machine-backup freshness.
"""
import argparse
from contextlib import contextmanager
from datetime import datetime
import fcntl
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import uuid

from analytics.pipeline_owner import MARKER, check_owner

ROOT = Path(__file__).resolve().parents[1]
ENV = ('TEMPO_PIPELINE_HOME', 'TEMPO_PIPELINE_FD', 'TEMPO_PIPELINE_TOKEN')


class SearchScopeMismatch(ValueError):
    pass


def check_search(config, expected):
    # The Node validator still checks the full selector shape and authority binding.
    if config['tokens'] == 'all-native' and config['fingerprints'] == 'any':
        actual = 'broad'
    elif all(isinstance(config[k], list) and config[k] for k in ('tokens', 'fingerprints')):
        actual = 'targeted'
    else:
        raise SearchScopeMismatch('Invalid token and fingerprint selectors')
    if actual != expected:
        raise SearchScopeMismatch(f'Expected {expected} search, found {actual}. Keep the pinned job intact.')
    return actual


def read(path):
    path = Path(path)
    if path.is_symlink() or path.stat().st_size > 32*1024*1024:
        raise ValueError('Invalid pipeline metadata')
    return json.loads(path.read_text())


def write(path, data):
    path = Path(path)
    tmp = path.with_suffix(path.suffix+'.tmp')
    with tmp.open('w') as out:
        json.dump(data, out, sort_keys=True)
        out.write('\n'); out.flush(); os.fsync(out.fileno())
    os.replace(tmp, path)
    fd = os.open(path.parent, os.O_RDONLY)
    try: os.fsync(fd)
    finally: os.close(fd)


def disjoint(paths):
    roots = [Path(p).resolve() for p in paths]
    if any(a == b or a.is_relative_to(b) or b.is_relative_to(a)
           for i,a in enumerate(roots) for b in roots[i+1:]):
        raise ValueError('Pipeline stores must be disjoint')


def initialize(coordinator, config, campaign, warehouse, catalog=None, *, synthetic=False):
    if os.environ.get('TEMPO_BACKEND','duckdb') != 'duckdb':
        raise ValueError('Local pipeline cannot authorize remote execution')
    root = Path(coordinator).absolute()
    stores = dict(campaign=str(Path(campaign).absolute()), warehouse=str(Path(warehouse).absolute()))
    if catalog is not None: stores['catalog'] = str(Path(catalog).absolute())
    disjoint([root, *stores.values()])
    if root.exists() or any(Path(p).exists() for k,p in stores.items() if k != 'catalog'):
        raise ValueError('Initialize requires a fresh coordinator, campaign and warehouse; no legacy migration')
    if any(Path(p).resolve() != Path(p) for p in [str(root), *stores.values()]):
        raise ValueError('Symlink pipeline paths are forbidden')
    root.mkdir(parents=True, mode=0o700)
    write(root/'config.json', config)
    # Fixed Node code; synthetic mode cannot dispatch through the CLI runner.
    script = "import {initializeCampaignAuthority} from './lib/campaign-authority.mjs';import {readFile} from 'node:fs/promises';await initializeCampaignAuthority(JSON.parse(await readFile(process.argv[1])),process.argv[2],{synthetic:process.argv[3]==='true'});"
    subprocess.run(['node','--input-type=module','-e',script,str(root/'config.json'),str(root/'budget'),str(synthetic).lower()],cwd=ROOT,check=True,capture_output=True)
    stores['budget'] = str(root/'budget')
    spec = dict(schemaVersion=1, kind='local-pipeline', id=str(uuid.uuid4()), synthetic=synthetic, stores=stores, generation=0)
    write(root/'pipeline.json',spec)
    for kind,path in stores.items():
        home=Path(path);home.mkdir(parents=True,exist_ok=True,mode=0o700)
        def bind():
            if (home/MARKER).exists(): raise ValueError('Store is already bound')
            write(home/MARKER,dict(id=spec['id'],coordinator=str(root)))
        if kind=='catalog':
            from analytics import catalog as catalog_module
            with catalog_module._locked(home):bind()
        else:bind()
    return spec['id']


def migrate(coordinator,campaign,warehouse,checkpoint_sha,ledger_sha,*,catalog=None):
    """One-time quiescent local migration. Digests pin reviewed current history.

    Failure leaves a migration lock and incomplete coordinator for inspection;
    it never resets consumed requests or silently retries a partial migration.
    """
    from contextlib import ExitStack
    from analytics.workflow import locked
    if os.environ.get('TEMPO_BACKEND','duckdb')!='duckdb': raise ValueError('Local migration only')
    root=Path(coordinator).absolute();home=Path(campaign).absolute();wh=Path(warehouse).absolute()
    stores=dict(campaign=str(home),warehouse=str(wh))
    if catalog is not None:stores['catalog']=str(Path(catalog).absolute())
    disjoint([root,*stores.values()])
    if any(Path(p).resolve()!=Path(p) for p in [str(root),*stores.values()]):raise ValueError('Symlink migration paths forbidden')
    if root.exists() or any((Path(p)/MARKER).exists() for p in stores.values()):raise ValueError('Existing migration/binding')
    if not (wh/'warehouse.duckdb').is_file():raise ValueError('Existing reviewed warehouse required')
    for name,digest in [('checkpoint.json',checkpoint_sha),('requests.jsonl',ledger_sha)]:
        if hashlib.sha256((home/name).read_bytes()).hexdigest()!=digest:raise ValueError('Reviewed migration input changed')
    with ExitStack() as stack:
        stack.enter_context(locked(wh))
        from analytics.backend import connect
        state=read(home/'checkpoint.json')
        if not state.get('servingValid') or not state.get('latestManifest'):raise ValueError('Validated current manifest required')
        with connect(wh) as db:
            current=db.execute('SELECT manifest_id FROM raw.acquisition_current').fetchall()
            if current!=[(state['latestManifest']['sha256'],)]:raise ValueError('Warehouse must match current campaign manifest before migration')
        if catalog is not None:
            from analytics.catalog import _locked
            stack.enter_context(_locked(Path(stores['catalog'])))
        lock=home/'.writer-lock';lock.mkdir(mode=0o700)
        token=str(uuid.uuid4());write(lock/'migration-owner.json',dict(token=token))
        # Failure deliberately retains lock: do not unlock a partly bound campaign.
        root.mkdir(parents=True,mode=0o700)
        write(root/'migration.json',dict(schemaVersion=1,status='incomplete',checkpointSha256=checkpoint_sha,ledgerSha256=ledger_sha))
        script="import {migrateCampaignAuthority} from './lib/campaign-authority.mjs';console.log(JSON.stringify(await migrateCampaignAuthority(process.argv[1],process.argv[2],JSON.parse(process.argv[3]))));"
        result=subprocess.run(['node','--input-type=module','-e',script,str(home),str(root/'budget'),json.dumps(dict(lockToken=token,checkpointSha256=checkpoint_sha,ledgerSha256=ledger_sha))],cwd=ROOT,check=True,capture_output=True,text=True)
        report=json.loads(result.stdout);write(root/'config.json',report['config'])
        stores['budget']=str(root/'budget')
        spec=dict(schemaVersion=1,kind='local-pipeline',id=str(uuid.uuid4()),synthetic=report['synthetic'],stores=stores,generation=0)
        # Bind every writer before exposing a usable coordinator.
        for path in stores.values():write(Path(path)/MARKER,dict(id=spec['id'],coordinator=str(root)))
        write(root/'pipeline.json',spec)
        write(root/'migration.json',dict(schemaVersion=1,status='complete',checkpointSha256=checkpoint_sha,ledgerSha256=ledger_sha,counters=report['counters'],campaignId=report['campaignId']))
        if read(lock/'migration-owner.json')['token']!=token:raise ValueError('Migration owner changed')
        shutil.rmtree(lock)
        return dict(migrated=True,counters=report['counters'],requiresAuditedReplay=True,cloudReady=False)


class Owner:
    def __init__(self, root, spec, fd, operation):
        self.root,self.spec,self.fd,self.operation=root,spec,fd,operation

    def check(self):
        paths = [self.spec['stores']['budget']] if self.operation=='restore' else self.spec['stores'].values()
        for path in paths:
            if not (Path(path)/MARKER).is_file(): raise ValueError('Missing pipeline binding')
            check_owner(path,mutation=False)
        if read(self.root/'pipeline.json') != self.spec:
            raise ValueError('Pipeline configuration changed')

    def node(self, code, *args, read_only=False):
        if self.operation=='restore' and not read_only: raise ValueError('Restore owner is read-only for active stores')
        self.check()
        result=subprocess.run(['node','--input-type=module','-e',code,*map(str,args)],cwd=ROOT,
                              pass_fds=(self.fd,),capture_output=True,text=True,check=True,timeout=600)
        self.check()
        return result.stdout

    def register_daily(self, as_of, budgets, pending_days=()):
        """Record an offline plan against the current campaign's lifetime headroom."""
        from analytics.daily_plan import plan, register_local

        if self.operation != 'work':
            raise ValueError('Daily plan registration requires a work owner')
        authority = _inspect(self)
        planned = plan(as_of, authority['campaignId'], budgets, pending_days)
        remaining = {
            counter: limit - authority['counters'][counter]
            for counter, limit in authority['caps'].items()
        }
        if any(cap > remaining[counter] for counter, cap in planned['totalCaps'].items()):
            raise ValueError('Daily plan caps exceed current lifetime headroom')
        self.check()
        register_local(self.root/'daily-runs.sqlite', {
            **planned, 'authorityId': authority['authorityId'],
        })
        self.check()
        return {**planned, 'remainingLifetimeCaps': remaining}

    def run(self, *, search_scope='broad'):
        """One explicit live batch. No synthetic network fallback, auto retry or deploy."""
        if self.spec['synthetic']: raise ValueError('Synthetic pipelines require an injected fixture')
        config = read(self.root/'config.json')
        check_search(config, search_scope)
        for segment in config['segments']:
            duration = datetime.fromisoformat(segment['endUtc']) - datetime.fromisoformat(segment['startUtc'])
            if duration.total_seconds() != 86400:
                raise ValueError('Sub-day campaigns require run-hour and dual metering')
        if (Path(self.spec['stores']['campaign'])/'checkpoint.json').exists(): _inspect(self)
        if (Path(self.spec['stores']['warehouse'])/'warehouse.duckdb').exists(): self.import_latest()
        script="import {readFile} from 'node:fs/promises';import {runGuardedCampaign} from './lib/campaign-authority.mjs';import {createMemoRpc} from './lib/memo-discover.mjs';const c=JSON.parse(await readFile(process.argv[1]));await runGuardedCampaign(c,process.argv[2],process.argv[3],createMemoRpc(c.endpoint),{newBatch:true,expectedScope:process.argv[4]});"
        self.node(script,self.root/'config.json',self.spec['stores']['campaign'],self.spec['stores']['budget'],search_scope)
        return self.import_latest()

    def run_hour(self, as_of, budgets, *, search_scope='broad'):
        """Run one pinned whole-hour campaign with durable dual metering."""
        from analytics.hourly_budget import register_hour
        from analytics.hourly_plan import plan_hour

        if self.operation != 'work' or self.spec['synthetic']:
            raise ValueError('An hourly live run requires a live work owner')
        self.check()
        stores = self.spec['stores']
        config = read(self.root/'config.json')
        check_search(config, search_scope)
        if config['endpoint'].rstrip('/') != 'https://rpc.tempo.xyz':
            raise ValueError('Hourly live runs require the anonymous Tempo endpoint')
        authority = read(Path(stores['budget'])/'authority.json')
        planned = plan_hour(as_of, authority['campaignId'], budgets)
        segments = config['segments']
        if (len(segments) != 1
                or datetime.fromisoformat(segments[0]['startUtc']) != datetime.fromisoformat(planned['startUtc'])
                or datetime.fromisoformat(segments[0]['endUtc']) != datetime.fromisoformat(planned['endUtcExclusive'])):
            raise ValueError('Hourly plan must match the pinned campaign interval')
        ledger = self.root/'hourly-budget.sqlite'
        if (Path(stores['campaign'])/'checkpoint.json').exists() and not ledger.is_file():
            raise ValueError('Missing hourly ledger for an existing campaign; recovery required')
        register_hour(ledger, {**planned, 'authorityId': authority['authorityId']})
        script = """
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {runGuardedCampaign} from './lib/campaign-authority.mjs';
import {createMemoRpc} from './lib/memo-discover.mjs';
const [config,home,authority,python,ledger,runId,expectedScope] = process.argv.slice(1);
const c = JSON.parse(await readFile(config));
const reserveHourly = method => promisify(execFile)(python, [
  '-m','analytics.hourly_budget',ledger,runId,'fresh',method
]);
await runGuardedCampaign(c,home,authority,createMemoRpc(c.endpoint),{
  newBatch:true,reserveHourly,expectedScope
});
"""
        self.node(script, self.root/'config.json', stores['campaign'], stores['budget'],
                  sys.executable, ledger, planned['runId'], search_scope)
        state = read(Path(stores['campaign'])/'checkpoint.json')
        if state.get('servingValid') and state.get('latestManifest'):
            manifest = read(Path(stores['campaign'])/state['latestManifest']['file'])
            if not manifest['snapshots']:
                return None
        return self.import_latest()

    def import_latest(self):
        from analytics.acquisition import import_campaign
        if self.operation=='restore': raise ValueError('Replay requires a work owner after restore')
        self.check()
        home=Path(self.spec['stores']['campaign']);state=read(home/'checkpoint.json')
        if not state['servingValid'] or not state['latestManifest']:
            raise ValueError('No validated campaign manifest; previous publication retained')
        manifest=home/state['latestManifest']['file']
        publication=import_campaign(Path(self.spec['stores']['warehouse']),manifest)
        self.check()
        return publication


@contextmanager
def owner(coordinator, *, operation='work'):
    if os.environ.get('TEMPO_BACKEND','duckdb') != 'duckdb':
        raise ValueError('Local pipeline cannot authorize remote execution')
    root=Path(coordinator).absolute()
    if root.resolve()!=root: raise ValueError('Symlink coordinator forbidden')
    spec=read(root/'pipeline.json')
    if spec['schemaVersion']!=1 or spec['kind']!='local-pipeline': raise ValueError('Unsupported coordinator')
    lockpath=root/'writer.lock'
    if lockpath.is_symlink(): raise ValueError('Invalid writer lock')
    with lockpath.open('a+b') as lock:
        try: fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise ValueError('Pipeline writer is active') from None
        spec=read(root/'pipeline.json')
        if (root/'migration.json').exists() and read(root/'migration.json')['status']!='complete':raise ValueError('Incomplete migration requires inspection')
        if operation not in ('work','restore'): raise ValueError('Invalid owner operation')
        if operation=='work':
            spec['generation']+=1
            write(root/'pipeline.json',spec)
        token=str(uuid.uuid4());write(root/'owner.json',dict(token=token,generation=spec['generation'],operation=operation))
        previous={k:os.environ.get(k) for k in ENV}
        os.environ.update(dict(zip(ENV,[str(root),str(lock.fileno()),token])))
        session=Owner(root,spec,lock.fileno(),operation)
        try:
            session.check()
            # All guarded Node children inherit this OS lock. Acquiring it proves
            # no former cooperating child is alive, even if its supervisor died.
            for key in (() if operation=='restore' else ('campaign','budget')):
                stale=Path(spec['stores'][key])/'.writer-lock'
                if stale.is_symlink(): raise ValueError('Invalid interrupted lock')
                if stale.exists(): shutil.rmtree(stale)
            yield session
            session.check()
        finally:
            for k,v in previous.items():
                if v is None: os.environ.pop(k,None)
                else: os.environ[k]=v
            # Do not LOCK_UN explicitly: an orphaned child may still hold the
            # inherited open-file description after supervisor interruption.


def _inventory(home):
    from analytics.acquisition_recovery import _inventory, MAX_FILES, MAX_BYTES
    return _inventory(Path(home),MAX_FILES,MAX_BYTES)


def _inspect(session):
    campaign=Path(session.spec['stores']['campaign'])
    code="import {inspectCampaignStore} from './lib/memo-campaign.mjs';console.log(JSON.stringify(await inspectCampaignStore(process.argv[1])));"
    report=json.loads(session.node(code,campaign))
    budget=read(Path(session.spec['stores']['budget'])/'authority.json')
    if (report['chargedCounters']!=budget['counters'] or report['campaignId']!=budget['campaignId'] or
            read(campaign/'checkpoint.json').get('authorityId')!=budget['authorityId']):
        raise ValueError('Budget continuity uncertain; no reconciliation or refund allowed')
    if 'catalog' in session.spec['stores']:
        from analytics.acquisition_recovery import _catalog_summary
        from analytics.catalog import timestamp
        _catalog_summary(Path(session.spec['stores']['catalog']),timestamp(None))
    return budget


def capture(session, destination):
    """Consistent immutable bundle, excluding the independent continuity authority."""
    from analytics.recovery import backup, _copy_file, _sync_directory
    session.check();budget=_inspect(session)
    target=Path(destination).absolute()
    disjoint([target,session.root,*[p for k,p in session.spec['stores'].items() if k!='budget']])
    if target.exists(): raise ValueError('Bundle destination exists')
    target.parent.mkdir(parents=True,exist_ok=True)
    stage=Path(tempfile.mkdtemp(prefix='.pipeline-capture-',dir=target.parent))
    try:
        warehouse=backup(Path(session.spec['stores']['warehouse']),stage/'warehouse')
        inventories={}
        for kind in ('campaign','catalog'):
            if kind not in session.spec['stores']: continue
            home=Path(session.spec['stores'][kind]);before=_inventory(home)
            for name,size,digest in before:
                if name in (MARKER,'.lock'): continue
                # Source-owned immutable dependency directories only.
                parts=Path(name).parts
                allowed=(len(parts)==1 and name in ('checkpoint.json','requests.jsonl','approved.json','candidate.json','last-refresh.json')) or (len(parts)==2 and parts[0] in ('snapshots','manifests','raw') and re.fullmatch(r'[0-9a-f]{64}\.json',parts[1]))
                if not allowed: raise ValueError('Unexpected recovery dependency')
                out=stage/kind/name;out.parent.mkdir(parents=True,exist_ok=True);_copy_file(home/name,out,size)
            if before!=_inventory(home): raise ValueError('Store changed during capture')
            inventories[kind]=_inventory(stage/kind)
        record=dict(schemaVersion=1,kind='local-pipeline-recovery',id=session.spec['id'],generation=session.spec['generation'],budget=budget,warehouseSha256=warehouse['manifestSha256'],inventories=inventories)
        write(stage/'manifest.json',record);session.check()
        digest=hashlib.sha256((stage/'manifest.json').read_bytes()).hexdigest()
        for directory in sorted((p for p in stage.rglob('*') if p.is_dir()),key=lambda p:len(p.parts),reverse=True):_sync_directory(directory)
        _sync_directory(stage)
        os.rename(stage,target);_sync_directory(target.parent)
        return digest
    finally:
        if stage.exists(): shutil.rmtree(stage)


def restore(session,bundle,destination,expected_digest):
    """Restore only the immediately captured generation, against current authority.

    Stale/ambiguous copies stay quarantined. A newer operation invalidates this
    restore permit even if it happened to consume no RPC allowance.
    """
    from analytics.recovery import restore as restore_warehouse
    if session.operation!='restore': raise ValueError('Restore requires a restore-only owner')
    session.check();bundle=Path(bundle).absolute();raw=(bundle/'manifest.json').read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected_digest: raise ValueError('Untrusted recovery manifest')
    record=json.loads(raw)
    if (record['kind']!='local-pipeline-recovery' or record['id']!=session.spec['id'] or
            record['generation']!=session.spec['generation'] or
            record['budget']!=read(Path(session.spec['stores']['budget'])/'authority.json')):
        raise ValueError('Stale recovery capture; current generation and budget required')
    for kind,inventory in record['inventories'].items():
        if kind not in ('campaign','catalog') or [list(r) for r in _inventory(bundle/kind)]!=inventory:
            raise ValueError('Recovery dependency corruption')
    target=Path(destination).absolute()
    disjoint([target,session.root,bundle,*[p for k,p in session.spec['stores'].items() if k!='budget']])
    if target.exists(): raise ValueError('Restore destination exists')
    target.mkdir(parents=True,mode=0o700)
    # Failed targets remain quarantined and are never selected in pipeline.json.
    restore_warehouse(bundle/'warehouse',target/'warehouse',record['warehouseSha256'])
    from analytics.recovery import _copy_file, _sync_directory
    for kind,inventory in record['inventories'].items():
        for name,size,digest in inventory:
            _copy_file(bundle/kind/name,target/kind/name,size)
        if [list(r) for r in _inventory(target/kind)]!=inventory:raise ValueError('Copied recovery dependency changed')
    for directory in sorted((p for p in target.rglob('*') if p.is_dir()),key=lambda p:len(p.parts),reverse=True):_sync_directory(directory)
    _sync_directory(target)
    updated=json.loads(json.dumps(session.spec))
    for kind in ('campaign','warehouse','catalog'):
        if kind in updated['stores']:
            updated['stores'][kind]=str(target/kind)
            write(target/kind/MARKER,dict(id=session.spec['id'],coordinator=str(session.root)))
    # No network or budget change; catalog pointers and source timestamps copied.
    # Validate copied source structure before selecting the restored paths.
    code="import {inspectCampaignStore} from './lib/memo-campaign.mjs';console.log(JSON.stringify(await inspectCampaignStore(process.argv[1])));"
    report=json.loads(session.node(code,target/'campaign',read_only=True))
    if report['chargedCounters']!=record['budget']['counters']: raise ValueError('Copied budget counters differ')
    if 'catalog' in updated['stores']:
        from analytics.acquisition_recovery import _catalog_summary
        from analytics.catalog import timestamp
        _catalog_summary(target/'catalog',timestamp(None))
    updated['generation']+=1
    session.check();write(session.root/'pipeline.json',updated);session.spec=updated
    session.check()
    return dict(restored=True,resumeAllowed=False,requiresAuditedReplay=True,scope='trusted-local-cooperating-writers',cloudReady=False)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--coordinator',type=Path,required=True)
    commands=parser.add_subparsers(dest='command',required=True)
    init=commands.add_parser('init');init.add_argument('--config',type=Path,required=True);init.add_argument('--campaign',type=Path,required=True);init.add_argument('--warehouse',type=Path,required=True);init.add_argument('--catalog',type=Path)
    mig=commands.add_parser('migrate');mig.add_argument('--campaign',type=Path,required=True);mig.add_argument('--warehouse',type=Path,required=True);mig.add_argument('--catalog',type=Path);mig.add_argument('--checkpoint-sha',required=True);mig.add_argument('--ledger-sha',required=True)
    daily = commands.add_parser('register-daily')
    daily.add_argument('--as-of', required=True)
    daily.add_argument('--budgets', type=Path, required=True)
    daily.add_argument('--pending-day', action='append', default=[])
    hourly = commands.add_parser('run-hour')
    hourly.add_argument('--as-of', required=True)
    hourly.add_argument('--budgets', type=Path, required=True)
    batch = commands.add_parser('run')
    for command in (init, daily, batch, hourly):
        command.add_argument('--search-scope', choices=('broad', 'targeted'), default='broad',
                             help='Require matching pinned selectors. Usage backfills default to broad.')
    commands.add_parser('import-latest')
    cap=commands.add_parser('capture');cap.add_argument('--bundle',type=Path,required=True)
    res=commands.add_parser('restore');res.add_argument('--bundle',type=Path,required=True);res.add_argument('--destination',type=Path,required=True);res.add_argument('--manifest-sha',required=True)
    args=parser.parse_args()
    # CLI output roots remain private; API tests use temporary directories.
    for name in ('coordinator','campaign','warehouse','catalog','bundle','destination'):
        path=getattr(args,name,None)
        if path is not None and not path.resolve().is_relative_to((ROOT/'.local').resolve()):parser.error('Pipeline stores must remain in ignored .local')
    try:
        if args.command=='init':
            config = read(args.config)
            check_search(config, args.search_scope)
            result=initialize(args.coordinator,config,args.campaign,args.warehouse,args.catalog)
        elif args.command=='migrate':result=migrate(args.coordinator,args.campaign,args.warehouse,args.checkpoint_sha,args.ledger_sha,catalog=args.catalog)
        else:
            with owner(args.coordinator,operation='restore' if args.command=='restore' else 'work') as session:
                if args.command=='run':result=session.run(search_scope=args.search_scope)
                elif args.command == 'run-hour':
                    result = session.run_hour(datetime.fromisoformat(args.as_of), read(args.budgets), search_scope=args.search_scope)
                elif args.command == 'register-daily':
                    checkpoint = read(Path(session.spec['stores']['campaign'])/'checkpoint.json')
                    check_search(checkpoint['config'], args.search_scope)
                    check_search(read(session.root/'config.json'), args.search_scope)
                    result = session.register_daily(datetime.fromisoformat(args.as_of), read(args.budgets), args.pending_day)
                elif args.command=='import-latest':result=session.import_latest()
                elif args.command=='capture':result=capture(session,args.bundle)
                else:result=restore(session,args.bundle,args.destination,args.manifest_sha)
        output = dict(result=result)
        if hasattr(args, 'search_scope'):
            output['searchScope'] = args.search_scope
        print(json.dumps(output))
    except SearchScopeMismatch as exc:
        parser.exit(1, f'{exc} No requests dispatched.\n')
    except (ValueError,OSError,subprocess.SubprocessError,sqlite3.Error,KeyError):
        parser.exit(1,'Pipeline stopped; retain private stores and inspect continuity. No automatic budget reset.\n')

if __name__=='__main__':main()
