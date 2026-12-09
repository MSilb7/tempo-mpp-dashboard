"""Verified, bounded object transport for private local recovery bundles.

The R2 client is opt-in. Core operations accept an injected store for offline
acceptance. This does not back up external campaign ledgers or remote databases.
"""
import argparse
from datetime import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

from analytics import recovery

PREFIX = 'tempo-recovery/v1'
MANIFEST_LIMIT = 8 * 1024**2
CHUNK = 1024**2


class MissingObject(Exception):
    pass


def _sha(value):
    if not isinstance(value, str) or not recovery.SHA.fullmatch(value):
        raise ValueError('A trusted manifest SHA-256 is required')
    return value


def object_key(digest):
    return f'{PREFIX}/objects/{_sha(digest)}'


def manifest_key(digest):
    return f'{PREFIX}/manifests/{_sha(digest)}.json'


def _manifest(body, expected):
    """Validate every remote path/budget before downloading data or opening DBs."""
    if len(body) > MANIFEST_LIMIT or recovery.digest(body) != _sha(expected):
        raise ValueError('Recovery manifest digest or size mismatch')
    record = json.loads(body)
    if (not isinstance(record, dict) or set(record) != {'format','createdAt','backend','producer','files','totalBytes'}
            or record['format'] != recovery.FORMAT or record['backend'] != 'duckdb'):
        raise ValueError('Unsupported recovery manifest')
    if record['producer'] != recovery.producer():
        raise ValueError('Recovery producer versions differ')
    if not isinstance(record['createdAt'], str) or datetime.fromisoformat(record['createdAt']).utcoffset() is None:
        raise ValueError('Recovery timestamp must include timezone')
    entries = record['files']
    if not isinstance(entries, list) or not 2 <= len(entries) <= recovery.MAX_FILES:
        raise ValueError('Recovery file budget exceeded')
    names, sizes, total = set(), {}, 0
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != {'path','bytes','sha256'}:
            raise ValueError('Invalid recovery file record')
        name = entry['path']
        if not isinstance(name, str) or not recovery._allowed(name) or name in names:
            raise ValueError('Disallowed or duplicate recovery path')
        size, digest = entry['bytes'], entry['sha256']
        if type(size) is not int or size < 0:
            raise ValueError('Invalid recovery byte count')
        _sha(digest)
        if digest in sizes and sizes[digest] != size:
            raise ValueError('Conflicting content-addressed sizes')
        if name not in ('warehouse.duckdb','latest.json') and Path(name).stem != digest:
            raise ValueError('Immutable artifact name/digest mismatch')
        names.add(name); sizes[digest] = size; total += size
        if total > recovery.MAX_BYTES:
            raise ValueError('Recovery byte budget exceeded')
    if not {'warehouse.duckdb','latest.json'}.issubset(names):
        raise ValueError('Missing required recovery files')
    if type(record['totalBytes']) is not int or record['totalBytes'] != total:
        raise ValueError('Recovery total byte mismatch')
    return record


def _stream(store, key, digest, size=None, writer=None):
    """Read actual bytes, not ETag or Content-Length, with a strict upper bound."""
    limit = MANIFEST_LIMIT if size is None else size
    body = store.get(key)
    hashed, count = hashlib.sha256(), 0
    try:
        while True:
            part = body.read(min(CHUNK, limit-count+1))
            if not part:
                break
            count += len(part)
            if count > limit:
                raise ValueError('Object exceeds expected byte budget')
            hashed.update(part)
            if writer is not None:
                writer.write(part)
        if (size is not None and count != size) or hashed.hexdigest() != digest:
            raise ValueError('Object length or digest mismatch')
    finally:
        body.close()
    return count


def plan(bundle, expected):
    """Offline verification and worst-case request counts; no SDK/credentials."""
    _sha(expected)
    bundle = recovery._path(bundle)
    verified = recovery.verify(bundle, expected)
    body = (bundle/'manifest.json').read_bytes()
    record = _manifest(body, expected)
    unique = {r['sha256']:r['bytes'] for r in record['files']}
    return {'manifestSha256':expected, 'files':len(record['files']), 'objects':len(unique)+1,
            'totalBytes':verified['totalBytes'], 'uniqueObjectBytes':sum(unique.values())+len(body),
            'uploadMaxRequests':3*(len(unique)+1), 'downloadMaxRequests':len(unique)+1,
            'scope':'local-warehouse-only', 'remoteExecuted':False}


def _ensure(store, key, source, digest, size):
    try:
        _stream(store, key, digest, size)
        return
    except MissingObject:
        pass
    # Recheck immediately before sending; recovery inputs are trusted local files.
    with source.open('rb') as reader:
        hashed = hashlib.sha256()
        count = 0
        for part in iter(lambda: reader.read(CHUNK), b''):
            count += len(part)
            if count > size:
                raise ValueError('Local backup changed before upload')
            hashed.update(part)
        if count != size or hashed.hexdigest() != digest:
            raise ValueError('Local backup changed before upload')
        reader.seek(0)
        store.put(key, reader, size)
    _stream(store, key, digest, size)


def upload(bundle, expected, store):
    summary = plan(bundle, expected)
    bundle = recovery._path(bundle)
    body = (bundle/'manifest.json').read_bytes()
    record = _manifest(body, expected)
    seen = set()
    for entry in record['files']:
        if entry['sha256'] in seen:
            continue
        _ensure(store, object_key(entry['sha256']), bundle/'data'/entry['path'], entry['sha256'], entry['bytes'])
        seen.add(entry['sha256'])
    # A manifest becomes discoverable only after all data have passed readback.
    _ensure(store, manifest_key(expected), bundle/'manifest.json', expected, len(body))
    return {'manifestSha256':expected, 'objects':summary['objects'], 'totalBytes':summary['totalBytes'],
            'status':'verified', 'requests':store.requests}


def download(bundle, expected, store):
    _sha(expected)
    with recovery._destination(bundle) as (stage, _):
        content = io.BytesIO()
        _stream(store, manifest_key(expected), expected, writer=content)
        body = content.getvalue()
        record = _manifest(body, expected)
        recovery._write(stage/'manifest.json', body)
        downloaded = {}
        for entry in record['files']:
            target = stage/'data'/entry['path']
            digest = entry['sha256']
            if digest in downloaded:
                size, actual = recovery._copy_file(downloaded[digest], target, entry['bytes'])
                if size != entry['bytes'] or actual != digest:
                    raise ValueError('Staged object changed while copying')
            else:
                target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                with target.open('xb') as writer:
                    os.chmod(target, 0o600)
                    _stream(store, object_key(digest), digest, entry['bytes'], writer)
                    writer.flush(); os.fsync(writer.fileno())
                downloaded[digest] = target
        recovery.verify(stage, expected)
    return {'manifestSha256':expected, 'totalBytes':record['totalBytes'],
            'status':'verified', 'requests':store.requests}


class R2Store:
    """S3 operations with per-invocation bounds; no listing/deletion/ACL calls."""
    def __init__(self, client, bucket, max_requests):
        if type(max_requests) is not int or not 1 <= max_requests <= 3*(recovery.MAX_FILES+1):
            raise ValueError('Explicit request budget must be within transport limits')
        if not isinstance(bucket, str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{1,61}[a-z0-9]', bucket):
            raise ValueError('Use a dedicated R2 bucket name with letters, digits and hyphens')
        self.client, self.bucket, self.max_requests = client, bucket, max_requests
        self.requests = 0
        self.wire_attempts = 0

    @classmethod
    def from_environment(cls, account_id, bucket, max_requests):
        if not isinstance(account_id, str) or not re.fullmatch(r'[0-9a-f]{32}', account_id):
            raise ValueError('Explicit R2 account ID must be 32 lowercase hex characters')
        key = os.environ.get('TEMPO_R2_ACCESS_KEY_ID')
        secret = os.environ.get('TEMPO_R2_SECRET_ACCESS_KEY')
        if not key or not secret:
            raise ValueError('Dedicated R2 runtime credentials are required')
        # Validate before importing SDK; no ambient credential or endpoint discovery.
        store = cls(None, bucket, max_requests)
        try:
            import boto3
            from botocore.config import Config
        except ImportError:
            raise ValueError('Install the pinned analytics/requirements-r2.txt dependencies') from None
        endpoint = f'https://{account_id}.r2.cloudflarestorage.com'
        config = Config(signature_version='s3v4', region_name='auto',
                        retries={'total_max_attempts':1, 'mode':'standard'},
                        connect_timeout=10, read_timeout=30, proxies={},
                        s3={'addressing_style':'path'}, ignore_configured_endpoint_urls=True,
                        request_checksum_calculation='when_required', response_checksum_validation='when_required')
        store.client = boto3.session.Session(aws_access_key_id=key, aws_secret_access_key=secret,
                                            region_name='auto').client('s3', endpoint_url=endpoint,
                                            config=config, verify=True)
        def before_send(request, **kwargs):
            parsed = urlsplit(request.url)
            if parsed.scheme != 'https' or parsed.netloc != urlsplit(endpoint).netloc:
                raise ValueError('R2 endpoint redirect is forbidden')
            if store.wire_attempts:
                raise ValueError('Automatic R2 retry is forbidden')
            store.wire_attempts += 1
        store.client.meta.events.register('before-send.s3', before_send)
        return store

    def _call(self, operation, **kwargs):
        if self.requests >= self.max_requests:
            raise ValueError('Object-store request budget exhausted')
        self.requests += 1
        self.wire_attempts = 0
        try:
            return getattr(self.client, operation)(Bucket=self.bucket, **kwargs)
        except Exception as error:
            response = getattr(error, 'response', {})
            if operation == 'get_object' and response.get('Error', {}).get('Code') == 'NoSuchKey':
                raise MissingObject('Object not found') from None
            # Provider responses can contain request URLs; do not print them.
            raise ValueError('R2 request failed; no automatic retry was performed') from None

    def get(self, key):
        result = self._call('get_object', Key=key)
        return result['Body']

    def put(self, key, reader, size):
        self._call('put_object', Key=key, Body=reader, ContentLength=size,
                   ContentType='application/octet-stream')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('plan','upload','download'):
        command = commands.add_parser(name)
        command.add_argument('--bundle', required=True)
        command.add_argument('--manifest-sha', required=True)
        if name != 'plan':
            command.add_argument('--allow-remote', action='store_true')
            command.add_argument('--account-id', required=True)
            command.add_argument('--bucket', required=True)
            command.add_argument('--max-requests', required=True, type=int)
    args = parser.parse_args(argv)
    try:
        if args.command == 'plan':
            result = plan(args.bundle, args.manifest_sha)
        else:
            if not args.allow_remote:
                raise ValueError('Remote object transport requires --allow-remote after account/budget review')
            _sha(args.manifest_sha)
            # Local invalid upload/destination must fail before credential/SDK setup.
            if args.command == 'upload':
                plan(args.bundle, args.manifest_sha)
            elif recovery._path(args.bundle).exists():
                raise ValueError('Recovery destination already exists; choose a fresh path')
            store = R2Store.from_environment(args.account_id, args.bucket, args.max_requests)
            result = (upload if args.command == 'upload' else download)(args.bundle, args.manifest_sha, store)
        print(json.dumps(result, sort_keys=True))
        return 0
    except Exception:
        # Full exceptions may expose private paths or SDK URLs. Library callers
        # retain typed diagnostics; unattended CLI output is deliberately minimal.
        print('Object backup failed; no completed result was recorded. Check local inputs, request budget and credential setup.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
