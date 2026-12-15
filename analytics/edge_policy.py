"""Compile the approved interpretation policy using the same resolvers as SQLMesh."""
import json
from pathlib import Path
import sys
from analytics.catalog import load_catalog, resolve, _groups, canonical, sha, fingerprint
from analytics.client_registry import load_registry, resolve_client
from analytics.tokens import approved_tokens, DEFAULT_REGISTRY


def policy(catalog):
    clients = load_registry()
    tokens = approved_tokens(json.loads(DEFAULT_REGISTRY.read_bytes()))
    return dict(
        catalog={k:catalog[k] for k in ('source','observedAt','snapshotSha256','maxAgeDays')},
        sourceHash=catalog['sourceSha256'],
        snapshot={k:v for k,v in catalog.items() if k not in ('snapshotSha256','maxAgeDays')},
        servers={k:resolve(catalog,k) for k in _groups(catalog)},
        unknown=resolve(catalog,None),
        clients={k:resolve_client(k,clients) for k in [fingerprint(e['clientId']) for e in clients['entries']]},
        missing=resolve_client(None,clients),
        registryDigest=sha(canonical(clients)),
        tokens={a:{k:t.get(k) for k in ('symbol','decimals','usdPeg','usdBasis')}
                for (c,a),t in tokens.items() if c=='4217'})


if __name__=='__main__':
    print(canonical(policy(load_catalog(Path(sys.argv[1])))).decode())
