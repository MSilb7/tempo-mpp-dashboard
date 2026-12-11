"""Offline, bounded recovery bundles for a single local DuckDB analytics home.

Bundles are private storage artifacts, never dashboard exports. They do not back
up external acquisition ledgers, catalogs, remote databases or credentials.
"""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
import hashlib
from importlib.metadata import version
import json
import os
from pathlib import Path
import re
import shutil
import tempfile

import duckdb
from analytics.backend import Backend, table_count
from analytics.workflow import locked

MAX_BYTES = 2 * 1024**3
MAX_FILES = 20000
SHA = re.compile(r'[0-9a-f]{64}')
FORMAT = 'tempo-local-recovery-v1'


def producer():
    return {name:version(name) for name in ('duckdb','sqlmesh')}


def digest(body):
    return hashlib.sha256(body).hexdigest()


def _path(path):
    path = Path(os.path.abspath(path))
    if any(p.is_symlink() for p in [path, *path.parents]):
        raise ValueError('Symlink paths are not supported for recovery')
    return path


def _allowed(name):
    if name == ".pipeline.json":
        return True
    parts = name.split('/')
    if name in ('warehouse.duckdb', 'latest.json'):
        return True
    if len(parts) == 2 and parts[0] in ('publications', 'snapshots'):
        return bool(re.fullmatch(r'[0-9a-f]{64}\.json', parts[1]))
    return (len(parts) == 4 and parts[0] == 'acquisitions' and bool(SHA.fullmatch(parts[1]))
            and parts[2] in ('manifests', 'snapshots')
            and bool(re.fullmatch(r'[0-9a-f]{64}\.json', parts[3])))


def _files(root, limit=MAX_FILES+1):
    out = []
    for index, path in enumerate(root.rglob('*')):
        if index > 5*limit:
            raise ValueError('Recovery directory budget exceeded')
        if path.is_symlink():
            raise ValueError('Symlink in recovery data')
        if path.is_dir():
            continue
        if not path.is_file() or path.stat().st_nlink != 1:
            raise ValueError('Recovery data must contain ordinary unlinked files')
        out.append(path)
        if len(out) > limit:
            raise ValueError('Recovery file budget exceeded')
    return out


def _file_digest(path):
    result = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024*1024), b''):
            result.update(chunk)
    return result.hexdigest()


def _copy_file(source, target, max_bytes):
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    result = hashlib.sha256()
    size = 0
    with source.open('rb') as reader, target.open('xb') as writer:
        os.chmod(target, 0o600)
        for chunk in iter(lambda: reader.read(1024*1024), b''):
            size += len(chunk)
            if size > max_bytes:
                raise ValueError('Recovery copy exceeds byte budget')
            result.update(chunk)
            writer.write(chunk)
        writer.flush()
        os.fsync(writer.fileno())
    return size, result.hexdigest()


def _write(path, body):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with path.open('xb') as stream:
        os.chmod(path, 0o600)
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())


def _sync_directory(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


@contextmanager
def _destination(path):
    path = _path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    lock = path.parent / '.recovery-writer.lock'
    if lock.is_symlink():
        raise ValueError('Symlink recovery destination lock')
    with lock.open('a') as stream:
        fcntl.flock(stream, fcntl.LOCK_EX)
        if path.exists():
            raise ValueError('Recovery destination already exists; choose a fresh path')
        stage = Path(tempfile.mkdtemp(prefix='.recovery-stage-', dir=path.parent))
        try:
            yield stage, path
            # Persist child directory entries before exposing the complete root.
            for directory in sorted((p for p in stage.rglob('*') if p.is_dir()),
                                    key=lambda p:len(p.parts), reverse=True):
                _sync_directory(directory)
            _sync_directory(stage)
            if path.exists():
                raise ValueError('Recovery destination appeared during operation')
            os.rename(stage, path)
            _sync_directory(path.parent)
        finally:
            if stage.exists():
                shutil.rmtree(stage)


def _local(home):
    if os.environ.get('TEMPO_BACKEND', 'duckdb') != 'duckdb':
        raise ValueError('Recovery supports local DuckDB only; remote execution is forbidden')
    backend = Backend('duckdb', str(home/'warehouse.duckdb'))
    binding = home/'backend.json'
    if not binding.is_file() or binding.is_symlink() or binding.stat().st_nlink != 1:
        raise ValueError('An initialized local backend binding is required')
    if json.loads(binding.read_text()) != backend.identity():
        raise ValueError('Local backend binding does not match this home')
    database = home/'warehouse.duckdb'
    if not database.is_file() or database.is_symlink() or database.stat().st_nlink != 1:
        raise ValueError('An initialized unlinked local warehouse is required')
    if (home/'writer.lock').is_symlink():
        raise ValueError('Symlink warehouse writer lock')
    return backend


def _source_files(home):
    selected = []
    # Cache is rebuildable. Interrupted publication staging is not the serving
    # boundary. The writer lock is held, but must not travel to another host.
    ignored = {'cache', 'writer.lock', 'latest.json.tmp', 'backend.json'}
    for entry in home.iterdir():
        if entry.is_symlink():
            raise ValueError('Symlink in warehouse home')
        if entry.name in ignored:
            continue
        if entry.is_dir() and entry.name not in ('publications', 'snapshots', 'acquisitions'):
            raise ValueError('Unexpected warehouse directory; recovery uses an allowlist')
        paths = _files(entry) if entry.is_dir() else [entry]
        for path in paths:
            name = path.relative_to(home).as_posix()
            if not _allowed(name) or not path.is_file() or path.stat().st_nlink != 1:
                raise ValueError('Unexpected warehouse file; recovery uses an allowlist')
            selected.append((name, path))
    return sorted(selected)


def _validate_home(home):
    latest = (home/'latest.json').read_bytes()
    publication = home/'publications'/(digest(latest)+'.json')
    if not publication.is_file() or publication.read_bytes() != latest:
        raise ValueError('Latest publication lacks its matching immutable artifact')
    json.loads(latest)
    # This is structural recovery validation, not a fresh publication audit:
    # pending labels may intentionally differ from the last-good publication.
    with duckdb.connect(str(home/'warehouse.duckdb'), read_only=True,
            config={'enable_external_access':False,'autoload_known_extensions':False,'autoinstall_known_extensions':False}) as db:
        if not table_count(db, table='transfers') or not table_count(db, table='calendar'):
            raise ValueError('Warehouse is missing initialized analytics tables')
        if not table_count(db, schema='sqlmesh', table='_snapshots') or not table_count(db, schema='sqlmesh', table='_intervals'):
            raise ValueError('Warehouse is missing SQLMesh recovery state')
        if table_count(db, table='snapshots'):
            for (identifier,) in db.execute('SELECT snapshot_id FROM raw.snapshots').fetchall():
                if not isinstance(identifier, str) or not SHA.fullmatch(identifier):
                    raise ValueError('Invalid snapshot identity')
                source = home/'snapshots'/(identifier+'.json')
                if not source.is_file() or digest(source.read_bytes()) != identifier:
                    raise ValueError('Missing or corrupt required snapshot')
        if table_count(db, table='acquisition_manifests'):
            for (identifier,) in db.execute('SELECT manifest_id FROM raw.acquisition_manifests').fetchall():
                if not isinstance(identifier, str) or not SHA.fullmatch(identifier):
                    raise ValueError('Invalid acquisition identity')
                source = home/'acquisitions'/identifier/'manifests'/(identifier+'.json')
                if not source.is_file() or digest(source.read_bytes()) != identifier:
                    raise ValueError('Missing or corrupt required acquisition manifest')
                manifest = json.loads(source.read_text())
                for ref in manifest['snapshots']:
                    name = ref['file']
                    if not isinstance(name, str) or not re.fullmatch(r'snapshots/[0-9a-f]{64}\.json', name):
                        raise ValueError('Invalid acquisition snapshot path')
                    item = source.parent.parent/name
                    if not item.is_file() or digest(item.read_bytes()) != ref['sha256']:
                        raise ValueError('Missing or corrupt required acquisition snapshot')


def verify(bundle, expected_digest=None, *, max_bytes=MAX_BYTES, max_files=MAX_FILES):
    bundle = _path(bundle)
    actual_files = _files(bundle, max_files+1)
    manifest_path = bundle/'manifest.json'
    if manifest_path.is_symlink() or not manifest_path.is_file() or manifest_path.stat().st_size > 8*1024**2:
        raise ValueError('Missing or oversized recovery manifest')
    body = manifest_path.read_bytes()
    identifier = digest(body)
    if expected_digest is not None and identifier != expected_digest:
        raise ValueError('Recovery manifest digest mismatch')
    record = json.loads(body)
    if (not isinstance(record, dict) or set(record) != {'format','createdAt','backend','producer','files','totalBytes'}
            or record['format'] != FORMAT or record['backend'] != 'duckdb'):
        raise ValueError('Unsupported recovery manifest')
    if record['producer'] != producer():
        raise ValueError('Recovery producer versions differ; cross-version restore requires separate compatibility review')
    when = datetime.fromisoformat(record['createdAt'])
    if when.utcoffset() is None:
        raise ValueError('Recovery timestamp must include timezone')
    files = record['files']
    if not isinstance(files, list) or not 2 <= len(files) <= max_files:
        raise ValueError('Recovery file budget exceeded')
    names = set()
    total = 0
    for entry in files:
        if not isinstance(entry, dict) or set(entry) != {'path','bytes','sha256'}:
            raise ValueError('Invalid recovery file record')
        name = entry['path']
        if not isinstance(name,str) or not _allowed(name) or name in names:
            raise ValueError('Disallowed or duplicate recovery path')
        if type(entry['bytes']) is not int or entry['bytes'] < 0:
            raise ValueError('Invalid recovery byte count')
        total += entry['bytes']
        if total > max_bytes or not isinstance(entry['sha256'],str) or not SHA.fullmatch(entry['sha256']):
            raise ValueError('Recovery byte budget or digest invalid')
        path = bundle/'data'/name
        if not path.is_file() or path.is_symlink() or path.stat().st_size != entry['bytes']:
            raise ValueError('Missing or altered recovery file')
        # The inventory rejects symlink ancestors before any bundle data is read.
        if _file_digest(path) != entry['sha256']:
            raise ValueError('Recovery file digest mismatch')
        if name not in ('warehouse.duckdb','latest.json','.pipeline.json') and entry['sha256'] != Path(name).stem:
            raise ValueError('Immutable artifact name/digest mismatch')
        names.add(name)
    if type(record['totalBytes']) is not int or record['totalBytes'] != total:
        raise ValueError('Recovery total byte mismatch')
    actual = {p.relative_to(bundle).as_posix() for p in actual_files}
    if actual != {'manifest.json', *('data/'+n for n in names)}:
        raise ValueError('Unexpected files in recovery bundle')
    if not {'warehouse.duckdb','latest.json'}.issubset(names):
        raise ValueError('Missing required recovery files')
    _validate_home(bundle/'data')
    return {'manifestSha256':identifier, **record}


def backup(home, bundle, *, max_bytes=MAX_BYTES, max_files=MAX_FILES):
    home, bundle = _path(home), _path(bundle)
    if bundle.is_relative_to(home) or home.is_relative_to(bundle):
        raise ValueError('Backup and warehouse paths must be disjoint')
    if (home/'.pipeline.json').exists():
        from analytics.pipeline_owner import check_owner
        check_owner(home)
    _local(home)  # Fail before locked() can create/bind an accidental source.
    with locked(home) as home, _destination(bundle) as (stage, _):
        _local(home)
        with duckdb.connect(str(home/'warehouse.duckdb')) as db:
            db.execute('CHECKPOINT')
        sources = _source_files(home)
        if len(sources) > max_files or sum(p.stat().st_size for _,p in sources) > max_bytes:
            raise ValueError('Recovery source exceeds file/byte budget')
        records = []
        for name, path in sources:
            size, checksum = _copy_file(path, stage/'data'/name, max_bytes-sum(r['bytes'] for r in records))
            records.append({'path':name,'bytes':size,'sha256':checksum})
        manifest = {'format':FORMAT,'createdAt':datetime.now(timezone.utc).isoformat(),
            'backend':'duckdb','producer':producer(),'files':records,'totalBytes':sum(r['bytes'] for r in records)}
        _write(stage/'manifest.json',(json.dumps(manifest,sort_keys=True,indent=2)+'\n').encode())
        result = verify(stage, max_bytes=max_bytes, max_files=max_files)
    return result


def restore(bundle, home, expected_digest, *, max_bytes=MAX_BYTES, max_files=MAX_FILES):
    bundle, home = _path(bundle), _path(home)
    if not isinstance(expected_digest,str) or not SHA.fullmatch(expected_digest):
        raise ValueError('Restore requires the reviewed manifest SHA-256')
    if home.is_relative_to(bundle) or bundle.is_relative_to(home):
        raise ValueError('Restore and bundle paths must be disjoint')
    if os.environ.get('TEMPO_BACKEND','duckdb') != 'duckdb':
        raise ValueError('Recovery supports local DuckDB only')
    record = verify(bundle, expected_digest, max_bytes=max_bytes, max_files=max_files)
    with _destination(home) as (stage, target):
        for entry in record['files']:
            size, checksum = _copy_file(bundle/'data'/entry['path'], stage/entry['path'], entry['bytes'])
            if size != entry['bytes'] or checksum != entry['sha256']:
                raise ValueError('Recovery source changed while copying')
        _validate_home(stage)
        _write(stage/'backend.json',(json.dumps(Backend('duckdb',str(target/'warehouse.duckdb')).identity(),sort_keys=True)+'\n').encode())
    return {'manifestSha256':record['manifestSha256'],'files':len(record['files']), 'totalBytes':record['totalBytes']}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    commands=parser.add_subparsers(dest='command',required=True)
    create=commands.add_parser('backup');create.add_argument('--home',required=True);create.add_argument('--bundle',required=True)
    check=commands.add_parser('verify');check.add_argument('--bundle',required=True);check.add_argument('--manifest-sha',required=True)
    recover=commands.add_parser('restore');recover.add_argument('--bundle',required=True);recover.add_argument('--home',required=True);recover.add_argument('--manifest-sha',required=True)
    args=parser.parse_args()
    if args.command=='backup': result=backup(args.home,args.bundle)
    elif args.command=='verify': result=verify(args.bundle,args.manifest_sha)
    else: result=restore(args.bundle,args.home,args.manifest_sha)
    print(json.dumps({k:result[k] for k in ('manifestSha256','totalBytes')},sort_keys=True))


if __name__=='__main__':
    main()
