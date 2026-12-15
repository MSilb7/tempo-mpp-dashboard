"""Read-only reconstruction of public memo mapping decisions. No warehouse needed."""
import argparse
from collections import defaultdict
from datetime import date
import json
from pathlib import Path
import re
import urllib.request

from analytics import catalog, client_registry
from analytics.catalog import canonical, fingerprint, sha

SOURCES = Path(__file__).with_name('mapping_sources.json')
PERMALINK = re.compile(
    r'https://github\.com/([\w.-]+/[\w.-]+)/blob/([0-9a-f]{40})/'
    r'([\w./-]+)#L([1-9]\d*)(?:-L([1-9]\d*))?'
)


def verify_source(source, fetch=None, archive=None):
    if set(source) != {'url', 'sha256', 'checked', 'claim'}:
        raise ValueError('Incomplete mapping citation')
    match = PERMALINK.fullmatch(source['url'])
    if not match or not catalog.HEX64.fullmatch(source['sha256']) or not source['claim'].strip():
        raise ValueError('Require a commit permalink, exact lines, SHA-256 and claim')
    repo, commit, path, start, end = match.groups()
    first, last = int(start), int(end or start)
    if last < first or any(part in ('', '.', '..') for part in (repo+'/'+path).split('/')):
        raise ValueError('Invalid source location')
    date.fromisoformat(source['checked'])
    if fetch or archive:
        path_on_disk = archive/source['sha256'] if archive else None
        body = fetch(f'https://raw.githubusercontent.com/{repo}/{commit}/{path}') if fetch else path_on_disk.read_bytes()
        if sha(body) != source['sha256'] or last > len(body.splitlines()):
            raise ValueError('GitHub file digest or line range mismatch')
        if archive and fetch:
            catalog._immutable(path_on_disk, body)


def fetch_github(url):
    with urllib.request.build_opener(catalog._NoRedirect()).open(url, timeout=20) as response:
        body = response.read(catalog.MAX_BYTES+1)
        if response.status != 200 or len(body) > catalog.MAX_BYTES:
            raise ValueError('Source unavailable or too large')
        return body


def client_evidence(registry, evidence, fetch=None, archive=None):
    if evidence.get('version') != 1:
        raise ValueError('Unsupported mapping evidence')
    verify_source(evidence['encoder'], fetch, archive)
    remaining = {row['id']: row for row in registry['entries']}
    if len(remaining) != len(registry['entries']):
        raise ValueError('Duplicate client ID')
    result = []
    for item in evidence['clients']:
        row = remaining.pop(item['id'], None)
        if not row or sha(canonical(row)) != item['entrySha256']:
            raise ValueError('Stale or duplicate client evidence')
        if (not item['sources'] or not item['role'].strip() or
                item['basis'] not in ('sdk-example', 'configuration', 'hostname-inference')):
            raise ValueError('Missing client evidence or unsupported basis')
        for source in item['sources']:
            verify_source(source, fetch, archive)
        fp = fingerprint(row['clientId'])
        result.append(dict(item, entry=row, fingerprint=fp,
                           decision=client_registry.resolve_client(fp, registry)))
    if remaining:
        raise ValueError('Client mapping without reviewed evidence')
    return result


def service_evidence(home, identifier):
    # Historical replay is allowed here only. Verify both original byte streams
    # and the entire normalization before citing the original JSON positions.
    snapshot = catalog._read_snapshot(home, identifier, check_freshness=False)
    raw = (Path(home)/'raw'/(snapshot['sourceSha256']+'.json')).read_bytes()
    if sha(raw) != snapshot['sourceSha256']:
        raise ValueError('Catalog changed during audit')
    entries = {row['id']: row for row in snapshot['entries']}
    candidates = defaultdict(list)
    unmapped = []
    for i, row in enumerate(catalog._json(raw)['services']):
        entry = entries[row['id']]
        origin = dict(serviceId=row['id'], name=entry['name'], status=entry['status'],
                      pointer=f'/services/{i}')
        host = entry.get('hostnameIdentity')
        if entry['fingerprint']:
            candidates[entry['fingerprint']].append(dict(
                origin, field='realm', raw=row['realm'], value=entry['realm']))
        if host:
            candidates[host['fingerprint']].append(dict(
                origin, field='serviceUrl', raw=row['serviceUrl'],
                transform=host['basis'], value=host['value']))
        if not host and not entry['fingerprint']:
            unmapped.append(origin)
    decisions = []
    for fp, matches in sorted(candidates.items()):
        decision = catalog.resolve(snapshot, fp)
        decisions.append(dict(fingerprint=fp, matches=matches, decision=decision))
    return dict(source=snapshot['source'], observedAt=snapshot['observedAt'],
                sourceSha256=snapshot['sourceSha256'], snapshotSha256=identifier,
                schemaVersion=snapshot['schemaVersion'], unmapped=unmapped, decisions=decisions)


def release_evidence(body, services, clients, registry_digest):
    """Check the published pins. Public service IDs are release-local aliases."""
    release = catalog._json(body)
    tools, apps = release['serviceAttribution'], release['clientServer']
    if (tools['catalog']['snapshotSha256'] != services['snapshotSha256'] or
            apps['registryDigest'] != registry_digest):
        raise ValueError('Release and mapping source digests disagree')
    known = {r['decision']['key']: r for r in clients}
    for app in apps['clients']:
        if app['status'] in ('missing', 'unknown'):
            continue
        entry = known.get(app['id'])
        if (not entry or app['status'] != 'resolved' or app['label'] != entry['entry']['label']
                or app['source'] != entry['entry']['source']):
            raise ValueError('Published app lacks matching registry evidence')
    candidates = defaultdict(list)
    for record in services['decisions']:
        decision = record['decision']
        candidates[decision['label'], decision['status']].append(record['fingerprint'])
    aliases = []
    for tool in tools['services']:
        matches = candidates[tool['label'], tool['status']] if tool['status'] != 'unknown' else []
        if not matches and tool['status'] != 'unknown':
            raise ValueError('Published tool lacks matching catalog evidence')
        aliases.append(dict(tool, candidateFingerprints=matches))
    return dict(sha256=sha(body), clients=apps['clients'], services=aliases)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog-home', type=Path, required=True)
    parser.add_argument('--snapshot', required=True, help='Pinned normalized snapshot SHA-256')
    parser.add_argument('--release', type=Path, help='Optional published aggregate JSON')
    parser.add_argument('--verify-github', action='store_true')
    parser.add_argument('--github-archive', type=Path,
                        help='Read pinned files offline, or save verified bytes with --verify-github')
    args = parser.parse_args()
    registry = client_registry.load_registry()
    evidence = catalog._json(SOURCES.read_bytes())
    clients = client_evidence(registry, evidence, fetch_github if args.verify_github else None,
                              args.github_archive)
    services = service_evidence(args.catalog_home, args.snapshot)
    report = dict(version=1, historicalValidity='unverified', evidence='model-inferred',
                  algorithm='Keccak-256(UTF-8), first 10 bytes', encoder=evidence['encoder'],
                  githubVerified=bool(args.verify_github or args.github_archive), registrySha256=sha(canonical(registry)),
                  evidenceSha256=sha(canonical(evidence)), clients=clients, services=services,
                  codeSha256={p.name: sha(p.read_bytes()) for p in
                              map(Path, (catalog.__file__, client_registry.__file__, __file__))})
    if args.release:
        report['release'] = release_evidence(args.release.read_bytes(), services, clients,
                                             report['registrySha256'])
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
