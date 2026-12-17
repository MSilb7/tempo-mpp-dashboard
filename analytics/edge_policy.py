"""Compile the approved interpretation policy using the same resolvers as SQLMesh."""
import json
from pathlib import Path
import sys
from analytics.reviewed import production_registry, service
from analytics.catalog import load_catalog, _groups, canonical, sha, fingerprint
from analytics.client_registry import load_registry, resolve_client
from analytics.tokens import approved_tokens, DEFAULT_REGISTRY


def policy(catalog):
    clients = production_registry(catalog)
    servers = set(_groups(catalog)) | clients['reviewed']['service'].keys()
    fps = {fingerprint(e['clientId']) for e in clients['entries']} | clients['reviewed']['client'].keys()
    tokens = approved_tokens(json.loads(DEFAULT_REGISTRY.read_bytes()))
    return dict(
        catalog={k:catalog[k] for k in ('source','observedAt','snapshotSha256','maxAgeDays')},
        sourceHash=catalog['sourceSha256'],
        snapshot={k:v for k,v in catalog.items() if k not in ('snapshotSha256','maxAgeDays')},
        servers={k:service(catalog,k,clients) for k in servers},
        unknown=service(catalog,None,clients),
        clients={k:resolve_client(k,clients) for k in fps},
        missing=resolve_client(None,clients),
        registryDigest=sha(canonical(clients)),
        randomizedRule=clients.get('randomizedRule'),
        # Gross history contains no attribution. Preserve the existing history pin.
        historyRegistryDigest=sha(canonical(load_registry())),
        tokens={a:{k:t.get(k) for k in ('symbol','decimals','usdPeg','usdBasis')}
                for (c,a),t in tokens.items() if c=='4217'})


if __name__=='__main__':
    print(canonical(policy(load_catalog(Path(sys.argv[1])))).decode())
