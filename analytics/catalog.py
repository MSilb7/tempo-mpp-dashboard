"""Versioned public service identities; anonymous acquisition never promotes labels.

A memo is an unauthenticated declaration. This resolver interprets it using one
pinned catalog observation, not a job log, historical identity proof or tool-call
record. Raw catalog snapshots and pointers belong in ignored local storage.
"""
import argparse
from collections import defaultdict
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import fcntl
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

from Crypto.Hash import keccak

SOURCE = 'https://mpp.dev/api/services'
MAX_BYTES = 8 * 1024 * 1024
MAX_SERVICES = 5000
MAX_AGE_DAYS = 7
HEX64 = re.compile(r'[0-9a-f]{64}')
ID = re.compile(r'[a-z0-9][a-z0-9_-]{0,99}')
BASE_FIELDS = {'schemaVersion', 'source', 'observedAt', 'sourceSha256', 'entries', 'unmappedServices'}


def _json(body):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError('Duplicate JSON field in catalog artifact')
            result[key] = value
        return result
    return json.loads(body, object_pairs_hook=pairs)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()


def sha(value):
    return hashlib.sha256(value).hexdigest()


def timestamp(value=None):
    if value is None:
        return datetime.now(timezone.utc)
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if not isinstance(value, datetime) or value.utcoffset() is None:
        raise ValueError('Catalog timestamps require a timezone')
    return value.astimezone(timezone.utc)


def fingerprint(value):
    if not isinstance(value, str) or not value:
        raise ValueError('Fingerprint input must be a nonempty string')
    return '0x' + keccak.new(digest_bits=256, data=value.encode('utf-8')).hexdigest()[:20]


def _name(value):
    if (not isinstance(value, str) or not 1 <= len(value) <= 100 or value != value.strip()
            or any(not c.isprintable() or c in '<>' for c in value)):
        raise ValueError('Invalid public service name')
    return value


def _hostname_identity(url):
    """Interpret only a source-declared HTTPS service URL, never guessed aliases."""
    if url is None:
        return None
    if (not isinstance(url, str) or not 1 <= len(url) <= 2048 or not url.startswith('https://')
            or any(c.isspace() or not c.isascii() or ord(c) < 33 for c in url)
            or any(c in url for c in ('?', '#', '\\', '<', '>', '"', '`'))):
        raise ValueError('Invalid public service URL')
    try:
        parts = urllib.parse.urlsplit(url)
        host = parts.hostname
        if (parts.scheme != 'https' or not host or parts.username is not None or parts.password is not None
                or parts.port is not None or parts.query or parts.fragment
                or not re.fullmatch(r'[A-Za-z0-9.-]+', parts.netloc) or len(host) > 253
                or '.' not in host or any(not re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label)
                                         for label in host.split('.'))):
            raise ValueError('Invalid public service URL')
        try:
            ipaddress.ip_address(host)
        except ValueError:
            pass
        else:
            raise ValueError('Invalid public service URL')
    except ValueError:
        raise ValueError('Invalid public service URL') from None
    return dict(basis='serviceUrl.hostname', value=host, fingerprint=fingerprint(host))


def _entry(row, schema_version):
    if not isinstance(row, dict) or not isinstance(row.get('id'), str) or not ID.fullmatch(row['id']):
        raise ValueError('Invalid public service ID')
    name = _name(row.get('name'))
    realm = row.get('realm')
    if realm is not None and (not isinstance(realm, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:/-]{0,252}', realm)):
        raise ValueError('Invalid public realm')
    status = row.get('status', 'unknown')
    if not isinstance(status, str) or not re.fullmatch(r'[a-z][a-z_-]{0,39}', status):
        raise ValueError('Invalid public service status')
    entry = dict(id=row['id'], name=name, realm=realm,
                 fingerprint=fingerprint(realm) if realm else None, status=status)
    if schema_version == 2:
        url = row.get('serviceUrl')
        entry.update(serviceUrl=url, hostnameIdentity=_hostname_identity(url))
    return entry


def normalize_catalog(payload, observed_at, *, source_sha256=None, schema_version=2):
    if type(schema_version) is not int or schema_version not in (1, 2):
        raise ValueError('Unsupported normalized catalog schema')
    if not isinstance(payload, dict) or type(payload.get('version')) is not int or payload.get('version') != 1:
        raise ValueError('Unsupported public catalog schema')
    services = payload.get('services')
    if not isinstance(services, list) or not 1 <= len(services) <= MAX_SERVICES:
        raise ValueError('Catalog must contain 1–5000 services')
    entries = sorted((_entry(row, schema_version) for row in services), key=lambda row: row['id'])
    if len({row['id'] for row in entries}) != len(entries):
        raise ValueError('Duplicate public service ID')
    digest = source_sha256 or sha(canonical(payload))
    if not isinstance(digest, str) or not HEX64.fullmatch(digest):
        raise ValueError('Invalid public source digest')
    return dict(schemaVersion=schema_version, source=SOURCE, observedAt=timestamp(observed_at).isoformat(),
                sourceSha256=digest, entries=entries,
                unmappedServices=[dict(id=e['id'], reason='missing_realm') for e in entries
                                  if e['realm'] is None and not e.get('hostnameIdentity')])


def validate_catalog(snapshot, *, as_of=None, check_freshness=True):
    if not isinstance(snapshot, dict) or set(snapshot) not in (BASE_FIELDS, BASE_FIELDS | {'snapshotSha256', 'maxAgeDays'}):
        raise ValueError('Unsupported catalog snapshot fields')
    if type(snapshot['schemaVersion']) is not int or snapshot['schemaVersion'] not in (1, 2) or snapshot['source'] != SOURCE:
        raise ValueError('Unsupported catalog source/schema')
    if not isinstance(snapshot['sourceSha256'], str) or not HEX64.fullmatch(snapshot['sourceSha256']):
        raise ValueError('Invalid catalog source digest')
    entries = snapshot['entries']
    if not isinstance(entries, list) or not 1 <= len(entries) <= MAX_SERVICES:
        raise ValueError('Invalid catalog entries')
    entry_fields = {'id','name','realm','fingerprint','status'}
    if snapshot['schemaVersion'] == 2:
        entry_fields |= {'serviceUrl', 'hostnameIdentity'}
    if any(not isinstance(e, dict) or set(e) != entry_fields for e in entries):
        raise ValueError('Invalid normalized service fields')
    normalized = normalize_catalog(dict(version=1, services=entries), snapshot['observedAt'],
                                   source_sha256=snapshot['sourceSha256'], schema_version=snapshot['schemaVersion'])
    base = {key: snapshot[key] for key in BASE_FIELDS}
    if base != normalized:
        raise ValueError('Catalog snapshot does not match its normalization')
    if 'snapshotSha256' in snapshot:
        if snapshot['snapshotSha256'] != sha(canonical(base)) or snapshot['maxAgeDays'] != MAX_AGE_DAYS:
            raise ValueError('Catalog snapshot digest/policy mismatch')
    observed, now = timestamp(snapshot['observedAt']), timestamp(as_of)
    if check_freshness and (observed > now or now - observed > timedelta(days=MAX_AGE_DAYS)):
        raise ValueError('Catalog snapshot is future-dated or stale; refresh and review before export')
    return snapshot


def _groups(snapshot):
    groups = defaultdict(dict)
    for row in snapshot['entries']:
        identities = [(row['fingerprint'], row['realm'])]
        if row.get('hostnameIdentity'):
            identity = row['hostnameIdentity']
            identities.append((identity['fingerprint'], identity['value']))
        for key, value in identities:
            if key:
                # The same service may declare both bases with an identical hash.
                match = groups[key].setdefault(row['id'], dict(row, identityValues=set()))
                match['identityValues'].add(value)
    return {key: list(rows.values()) for key, rows in groups.items()}


def resolve(snapshot, server_fingerprint):
    """Resolve only server identity; validate the snapshot once before bulk use."""
    unknown = dict(key='unknown', label='Unknown service', status='unknown')
    if not isinstance(server_fingerprint, str) or not re.fullmatch(r'0x[0-9a-fA-F]{20}', server_fingerprint):
        return unknown
    matches = _groups(snapshot).get(server_fingerprint.lower(), [])
    if not matches or not any(row['status'] == 'active' for row in matches):
        return unknown
    if len(matches) > 1:
        realms = set().union(*(row['identityValues'] for row in matches))
        if len(realms) == 1:
            realm = next(iter(realms))
            return dict(key='gateway:' + realm, label='Shared gateway: ' + realm, status='shared_gateway')
        return dict(key='gateway:ambiguous', label='Shared gateway: ambiguous realm fingerprint', status='shared_gateway')
    return dict(key='service:' + matches[0]['id'], label=matches[0]['name'], status='resolved')


def compare_catalogs(previous, current):
    old = {e['id']: e for e in previous['entries']} if previous else {}
    new = {e['id']: e for e in current['entries']}
    changed = [dict(id=key, fields=sorted(field for field in new[key].keys() | old[key].keys()
                                         if field not in new[key] or field not in old[key] or new[key][field] != old[key][field]))
               for key in sorted(old.keys() & new.keys()) if old[key] != new[key]]
    previous_groups = _groups(previous) if previous else {}
    transitions = []
    for key in sorted(set(previous_groups) | set(_groups(current))):
        before = resolve(previous, key)['status'] if previous else 'unknown'
        after = resolve(current, key)['status']
        if before != after:
            transitions.append(dict(fingerprint=key, before=before, after=after))
    added, removed = sorted(new.keys() - old.keys()), sorted(old.keys() - new.keys())
    return dict(added=added, removed=removed, changed=changed, mappingTransitions=transitions,
                requiresReview=bool(added or removed or changed),
                historicalValidity='unverified-current-catalog-interpretation')


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch_public_catalog():
    request = urllib.request.Request(SOURCE, headers={'User-Agent': 'tempo-mpp-dashboard-catalog/1'})
    try:
        with urllib.request.build_opener(_NoRedirect()).open(request, timeout=20) as response:
            if response.status != 200:
                raise ValueError('Public catalog request did not return HTTP 200')
            body = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as error:
        raise ValueError(f'Public catalog HTTP {error.code}; no authentication or payment attempted') from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ValueError('Public catalog network request failed') from None
    if len(body) > MAX_BYTES:
        raise ValueError('Public catalog response exceeds byte budget')
    return body


@contextmanager
def _locked(home):
    from analytics.pipeline_owner import check_owner
    check_owner(home)
    home = Path(home)
    home.mkdir(parents=True, exist_ok=True)
    with (home / '.lock').open('a+b') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError('Catalog store is busy') from None
        try:
            yield home
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)


def _atomic(path, value):
    from analytics.pipeline_owner import check_owner
    check_owner(Path(path).parent)
    path = Path(path)
    fd, temporary = tempfile.mkstemp(prefix='.' + path.name, dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(canonical(value) + b'\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def _immutable(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    # Stage and fsync before atomic create-if-absent. A killed writer must not
    # leave a partial content-addressed object that blocks the next refresh.
    fd, temporary = tempfile.mkstemp(prefix='.staged-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(body)
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.link(temporary, path)
        except FileExistsError:
            if path.read_bytes() != body:
                raise ValueError('Immutable catalog artifact mismatch') from None
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        os.unlink(temporary)


def _pointer(home, name):
    path = Path(home) / (name + '.json')
    if not path.exists():
        return None
    obj = _json(path.read_bytes())
    fields = {'schemaVersion','snapshotSha256'} if name == 'approved' else {'schemaVersion','snapshotSha256','expectedApproved'}
    if (not isinstance(obj, dict) or set(obj) != fields or type(obj['schemaVersion']) is not int or obj['schemaVersion'] != 1
            or not isinstance(obj['snapshotSha256'], str) or not HEX64.fullmatch(obj['snapshotSha256'])):
        raise ValueError('Invalid catalog pointer')
    if name == 'candidate' and obj['expectedApproved'] is not None and (not isinstance(obj['expectedApproved'], str) or not HEX64.fullmatch(obj['expectedApproved'])):
        raise ValueError('Invalid candidate base pointer')
    return obj


def _read_snapshot(home, identifier, *, as_of=None, check_freshness=True):
    if not isinstance(identifier, str) or not HEX64.fullmatch(identifier):
        raise ValueError('Invalid catalog snapshot ID')
    home = Path(home)
    body = (home / 'snapshots' / (identifier + '.json')).read_bytes()
    if sha(body) != identifier:
        raise ValueError('Catalog snapshot artifact digest mismatch')
    snapshot = _json(body)
    validate_catalog(snapshot, as_of=as_of, check_freshness=check_freshness)
    raw = (home / 'raw' / (snapshot['sourceSha256'] + '.json')).read_bytes()
    if len(raw) > MAX_BYTES or sha(raw) != snapshot['sourceSha256']:
        raise ValueError('Catalog source artifact digest mismatch')
    expected = normalize_catalog(_json(raw), snapshot['observedAt'], source_sha256=sha(raw),
                                 schema_version=snapshot['schemaVersion'])
    if snapshot != expected:
        raise ValueError('Catalog snapshot does not match saved public source')
    return snapshot | dict(snapshotSha256=identifier, maxAgeDays=MAX_AGE_DAYS)


def load_catalog(home, *, as_of=None):
    pointer = _pointer(home, 'approved')
    if pointer is None:
        raise ValueError('No reviewed public catalog; refresh and approve first')
    return _read_snapshot(home, pointer['snapshotSha256'], as_of=as_of)


def refresh(home, *, fetcher=None, observed_at=None):
    """Acquire one bounded public source and stage it without changing approved."""
    observed = timestamp(observed_at).isoformat()
    with _locked(home) as home:
        try:
            raw = (fetcher or fetch_public_catalog)()
            if not isinstance(raw, bytes) or len(raw) > MAX_BYTES:
                raise ValueError('Public catalog response exceeds byte budget or is not bytes')
            try:
                payload = _json(raw)
            except (ValueError, UnicodeDecodeError):
                raise ValueError('Invalid public catalog JSON') from None
            snapshot = normalize_catalog(payload, observed, source_sha256=sha(raw))
            previous_pointer = _pointer(home, 'approved')
            previous_id = previous_pointer['snapshotSha256'] if previous_pointer else None
            previous = _read_snapshot(home, previous_id, check_freshness=False) if previous_id else None
            if previous and timestamp(previous['observedAt']) > timestamp(observed):
                raise ValueError('Catalog refresh observation cannot move backwards')
            identifier = sha(canonical(snapshot))
            _immutable(home / 'raw' / (snapshot['sourceSha256'] + '.json'), raw)
            _immutable(home / 'snapshots' / (identifier + '.json'), canonical(snapshot))
            report = dict(schemaVersion=1, status='success', source=SOURCE, observedAt=observed,
                          candidateId=identifier, expectedApproved=previous_id,
                          diff=compare_catalogs(previous, snapshot),
                          services=len(snapshot['entries']), unmappedServices=len(snapshot['unmappedServices']))
            _atomic(home / 'candidate.json', dict(schemaVersion=1, snapshotSha256=identifier, expectedApproved=previous_id))
            _atomic(home / 'last-refresh.json', report)
            return report
        except (ValueError, OSError, KeyError, TypeError):
            # No response body, URL query, upstream exception or arbitrary source
            # field enters the operational failure record.
            _atomic(home / 'last-refresh.json', dict(schemaVersion=1, status='failed', source=SOURCE,
                                                   observedAt=observed, reason='refresh_failed', approvedUnchanged=True))
            raise


def approve(home, candidate_id, *, expected_current=None, as_of=None):
    """Explicit compare-and-swap promotion; no publication or model changes."""
    with _locked(home) as home:
        current = _pointer(home, 'approved')
        current_id = current['snapshotSha256'] if current else None
        if current_id != expected_current and current_id != candidate_id:
            raise ValueError('Approved catalog changed; review against the current version')
        candidate = _pointer(home, 'candidate')
        if (candidate is None or candidate['snapshotSha256'] != candidate_id
                or candidate['expectedApproved'] != expected_current):
            raise ValueError('Candidate changed or was reviewed against a different approved version')
        snapshot = _read_snapshot(home, candidate_id, as_of=as_of)
        if current_id:
            previous = _read_snapshot(home, current_id, check_freshness=False)
            if timestamp(snapshot['observedAt']) < timestamp(previous['observedAt']):
                raise ValueError('Catalog approval cannot move backwards')
        _atomic(home / 'approved.json', dict(schemaVersion=1, snapshotSha256=candidate_id))
        return snapshot


def _run_cli():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', type=Path, required=True)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('refresh', help='One anonymous bounded GET; stage without promotion')
    review = commands.add_parser('approve', help='Promote one explicitly reviewed candidate')
    review.add_argument('candidate')
    review.add_argument('--expected-current', required=True, help='Current approved SHA, or none for first approval')
    commands.add_parser('status', help='Report current pointers and freshness without network')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    if not args.home.resolve().is_relative_to((root / '.local').resolve()):
        parser.error('Catalog stores must remain under ignored .local/')
    if args.command == 'refresh':
        result = refresh(args.home)
    elif args.command == 'approve':
        result = approve(args.home, args.candidate,
                         expected_current=None if args.expected_current == 'none' else args.expected_current)
        result = dict(status='approved', snapshotSha256=result['snapshotSha256'], observedAt=result['observedAt'])
    else:
        result = dict(approved=_pointer(args.home, 'approved'), candidate=_pointer(args.home, 'candidate'))
        latest = args.home / 'last-refresh.json'
        result['lastRefresh'] = json.loads(latest.read_bytes()) if latest.exists() else None
        try:
            catalog = load_catalog(args.home)
            result.update(fresh=True, observedAt=catalog['observedAt'], maxAgeDays=MAX_AGE_DAYS)
        except (ValueError, OSError):
            result.update(fresh=False, reason='missing_stale_or_invalid_approved_catalog')
    print(json.dumps(result, indent=2))


def main():
    try:
        _run_cli()
    except (ValueError, OSError, KeyError, TypeError) as error:
        detail = str(error) if isinstance(error, ValueError) else 'Local catalog operation failed'
        print(f'Catalog stopped: {detail}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
