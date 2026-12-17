"""Reviewed public client-ID interpretations; not authenticated UI identities."""
import json
import re
from pathlib import Path
from analytics.catalog import canonical, sha, fingerprint
DEFAULT = Path(__file__).resolve().parents[1] / 'data/client-registry.json'


def load_registry(path=DEFAULT):
    data = json.loads(Path(path).read_text())
    if set(data) != {'version','entries'} or data['version'] != 1:
        raise ValueError('Unsupported client registry')
    seen = set()
    for e in data['entries']:
        if set(e) != {'id','label','clientId','source','observedAt'}:
            raise ValueError('Invalid client assertion fields')
        if not re.fullmatch('[a-z0-9-]{1,80}',e['id']) or not re.fullmatch('[A-Za-z0-9 ._-]{1,100}',e['label']):
            raise ValueError('Invalid client identity')
        if not re.fullmatch('[a-z0-9.-]{1,253}',e['clientId']) or not re.fullmatch(r'https://[a-z0-9.-]+/?',e['source']):
            raise ValueError('Public hostname evidence required')
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',e['observedAt']):
            raise ValueError('Observation date required')
        fp = fingerprint(e['clientId'])
        if fp in seen:
            raise ValueError('Conflicting client fingerprint')
        seen.add(fp)
    return data


def display(entry):
    return entry['label'] + ('* (Probable)' if entry['confidence'] == 'probable' else '')


def resolve_client(value, registry=None):
    registry = load_registry() if registry is None else registry
    digest = sha(canonical(registry))
    if value is None or value == '0x'+'0'*20:
        return dict(key='missing',label='Missing app identity',status='missing',source=None,digest=digest)
    if not re.fullmatch(r'0x[0-9a-f]{20}',value):
        raise ValueError('Invalid client fingerprint')
    match = registry.get('reviewed', {}).get('client', {}).get(value)
    if match:
        return dict(key='client:'+match['literal'], label=display(match), status='resolved',
                    source=match['source'], digest=digest)
    for entry in registry['entries']:
        if fingerprint(entry['clientId']) == value:
            return dict(key='client:'+entry['id'],label=entry['label'],status='resolved',source=entry['source'],digest=digest)
    return dict(key='unknown',label='Unknown app',status='unknown',source=None,digest=digest)


def refresh(db):
    db.execute('DELETE FROM raw.public_client_map')
    registry = json.loads(db.execute('SELECT registry_json FROM raw.public_client_state WHERE singleton=1').fetchone()[0])
    for (value,) in db.execute('SELECT DISTINCT client_fingerprint FROM raw.transfers WHERE client_fingerprint IS NOT NULL').fetchall():
        r = resolve_client(value,registry)
        db.execute('INSERT INTO raw.public_client_map VALUES (?,?,?,?,?,?)',
            [value,r['key'],r['label'],r['status'],r['source'],r['digest']])
