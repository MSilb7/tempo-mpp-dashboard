"""Private append-only index of verified Usage evidence."""
import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3

from analytics.acquisition import ROOT, _manifest, _snapshot_records, canonical, digest


def ensure_schema(db):
    db.execute('CREATE TABLE IF NOT EXISTS history_scope (id INTEGER PRIMARY KEY, scope TEXT NOT NULL)')
    db.execute('CREATE TABLE IF NOT EXISTS manifests (id TEXT PRIMARY KEY, coverage TEXT NOT NULL)')
    db.execute('''CREATE TABLE IF NOT EXISTS facts (
        kind TEXT, id TEXT, evidence TEXT NOT NULL, PRIMARY KEY (kind, id))''')
    db.execute('''CREATE TABLE IF NOT EXISTS fact_sources (
        kind TEXT, fact_id TEXT, manifest_id TEXT, PRIMARY KEY (kind, fact_id, manifest_id))''')


def append_campaign(database, manifest_path):
    raw, manifest, summary = _manifest(manifest_path)
    manifest_id = digest(raw)
    snapshots = _snapshot_records(manifest_path, manifest)
    scope = canonical([manifest['config']['chainId'], manifest['synthetic']])
    counts = {'receipt': 0, 'movement': 0}
    with closing(sqlite3.connect(database)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        ensure_schema(db)
        db.execute('INSERT INTO history_scope VALUES (1, ?) ON CONFLICT DO NOTHING', (scope,))
        if db.execute('SELECT scope FROM history_scope WHERE id=1').fetchone() != (scope,):
            raise ValueError('History cannot mix chains or synthetic and live evidence')
        inserted = db.execute(
            'INSERT INTO manifests VALUES (?, ?) ON CONFLICT DO NOTHING', (manifest_id, canonical(summary)),
        ).rowcount
        if inserted:
            for _, _, snapshot, _ in snapshots:
                for kind, entries, key in (
                    ('receipt', snapshot['rawEvidence']['receipts'], 'transactionHash'),
                    ('movement', snapshot['transfers'], 'id'),
                ):
                    for entry in entries:
                        fact_id, evidence = entry[key], canonical(entry)
                        counts[kind] += db.execute(
                            'INSERT INTO facts VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
                            (kind, fact_id, evidence),
                        ).rowcount
                        stored = db.execute(
                            'SELECT evidence FROM facts WHERE kind=? AND id=?', (kind, fact_id),
                        ).fetchone()
                        if stored != (evidence,):
                            raise ValueError('Conflicting overlapping evidence')
                        db.execute(
                            'INSERT INTO fact_sources VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
                            (kind, fact_id, manifest_id),
                        )
    return {'manifestSha256': manifest_id, 'newFacts': counts, 'replay': not inserted}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--manifest', type=Path, required=True)
    args = parser.parse_args()
    if not args.database.resolve().is_relative_to((ROOT/'.local').resolve()):
        parser.error('Keep verified history in ignored .local/')
    try:
        result = append_campaign(args.database, args.manifest)
    except (ValueError, OSError, sqlite3.Error):
        parser.exit(1, 'Usage history append failed. No partial batch was committed.\n')
    print(json.dumps(result))


if __name__ == '__main__':
    main()
