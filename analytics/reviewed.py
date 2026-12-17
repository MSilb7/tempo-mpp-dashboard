"""Explicit production overrides pinned alongside the base client registry."""
import json
import re
from pathlib import Path
from analytics.catalog import fingerprint, resolve
from analytics.client_registry import load_registry

DEFAULT = Path(__file__).resolve().parents[1] / 'data/reviewed-identities.json'


def production_registry(catalog, path=DEFAULT):
    registry = load_registry()
    data = json.loads(path.read_text())
    if set(data) != {'version', 'entries'} or data['version'] != 1:
        raise ValueError('Unsupported reviewed registry')
    seen = {fingerprint(e['clientId']): (e['clientId'], e['label']) for e in registry['entries']}
    reviewed = {'client': {}, 'service': {}}
    for row in data['entries']:
        role, literal, name, tier = (row[k] for k in ('role', 'literal', 'label', 'confidence'))
        fields = {'role', 'literal', 'label', 'confidence'}
        if role == 'client':
            fields.add('source')
            if not re.fullmatch(r'https://[a-z0-9.-]+/', row['source']):
                raise ValueError('Invalid reviewed source')
        if (role not in reviewed or set(row) != fields
                or not re.fullmatch(r'[a-z0-9][a-z0-9.:-]{0,79}', literal)
                or not re.fullmatch(r'[A-Za-z0-9 .():_-]{1,80}', name)
                or tier not in {'confirmed','probable','unrated','generic'}
                or (tier == 'generic' and (name != literal or role != 'service'))):
            raise ValueError('Invalid reviewed identity')
        fp = fingerprint(literal)
        existing = resolve(catalog, fp)
        if (seen.setdefault(fp, (literal, name)) != (literal, name)
                or fp in reviewed[role]
                or (role == 'client' and any(fingerprint(e['clientId']) == fp for e in registry['entries']))
                or (existing['status'] != 'unknown' and
                    (existing['status'] != 'resolved' or existing['label'] != name))):
            raise ValueError('FINGERPRINT CONFLICT ' + fp)
        reviewed[role][fp] = row
    # A property of the full release, never a permanent fingerprint mapping.
    taskmarket = fingerprint('api.taskmarket.dev')
    if taskmarket in reviewed['service']:
        registry['randomizedRule'] = dict(version=1, server=taskmarket, minimum=2)
    return {**registry, 'reviewed': reviewed}


def service(catalog, fp, registry):
    match = (registry or {}).get('reviewed', {}).get('service', {}).get(fp)
    base = resolve(catalog, fp)
    if not match or base['status'] != 'unknown':
        return base
    from analytics.client_registry import display
    return dict(key='service:reviewed:' + fp, label=display(match),
                status='generic' if match['confidence'] == 'generic' else 'resolved')
