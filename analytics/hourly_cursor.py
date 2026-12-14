"""Resume prepared hourly campaigns in order on a persistent local runner."""
import argparse
from contextlib import closing
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3


def ensure_schema(db):
    db.execute('CREATE TABLE IF NOT EXISTS cursor (id INTEGER PRIMARY KEY, first TEXT, next TEXT)')
    db.execute('CREATE TABLE IF NOT EXISTS completed_hours (hour TEXT PRIMARY KEY, coverage TEXT NOT NULL)')


def advance(database, first_hour, now, process_hour):
    """Commit the cursor only after the callback durably indexes the hour.

    A restart repeats the current hour against its existing campaign and budget.
    Partial coverage is recorded alongside the successful checkpoint.
    """
    for stamp in (first_hour, now):
        if stamp.utcoffset() != timedelta(0):
            raise ValueError('Explicit UTC timestamps required')
    if first_hour != first_hour.replace(minute=0, second=0, microsecond=0):
        raise ValueError('First hour must be aligned')
    with closing(sqlite3.connect(database, timeout=0)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        ensure_schema(db)
        first = first_hour.isoformat()
        db.execute('INSERT INTO cursor VALUES (1,?,?) ON CONFLICT DO NOTHING', (first, first))
        origin, pending = db.execute('SELECT first,next FROM cursor WHERE id=1').fetchone()
        if origin != first:
            raise ValueError('Cursor origin cannot change')
        hour = datetime.fromisoformat(pending)
        end = hour + timedelta(hours=1)
        if end > now:
            return None
        coverage = process_hour(hour, end)
        db.execute('INSERT INTO completed_hours VALUES (?,?)', (pending, json.dumps(coverage, sort_keys=True)))
        db.execute('UPDATE cursor SET next=? WHERE id=1', (end.isoformat(),))
        return coverage


def process_prepared_hour(coordinator, history, budgets, hour, end):
    from analytics.pipeline import owner, read
    from analytics.usage_history import append_campaign
    with owner(coordinator) as session:
        campaign = Path(session.spec['stores']['campaign'])
        config = read(coordinator/'config.json')
        segments = config['segments']
        if (len(segments) != 1
                or datetime.fromisoformat(segments[0]['startUtc']) != hour
                or datetime.fromisoformat(segments[0]['endUtc']) != end):
            raise ValueError('Prepared coordinator does not match cursor hour')
        checkpoint = campaign/'checkpoint.json'
        saved = read(checkpoint) if checkpoint.exists() else {}
        if saved.get('servingValid') and saved.get('latestManifest'):
            if read(campaign/saved['latestManifest']['file'])['snapshots']:
                session.import_latest()
        else:
            session.run_hour(end, budgets)
        state = read(checkpoint)
        manifest = campaign/state['latestManifest']['file']
        append_result = append_campaign(history, manifest)
        with closing(sqlite3.connect(history)) as db:
            coverage, = db.execute('SELECT coverage FROM manifests WHERE id=?',
                                   (append_result['manifestSha256'],)).fetchone()
        from analytics.acquisition import ALL_NATIVE
        summary = json.loads(coverage)
        totals = summary['totals']
        totals['searchScope'] = 'broad' if summary['scope'] == ALL_NATIVE else 'targeted'
        if config['tokens'] == 'all-native':
            from analytics.discovery_review import record_review
            totals['discoveryReview'] = record_review(history.parent, read(manifest), append_result['manifestSha256'])
        return totals


def prepare_hour(root, template, budgets, hour, end):
    """Pin the next campaign to a finalized hour and retain lookup debits."""
    from hashlib import sha256
    from urllib.request import Request, urlopen

    from analytics.hourly_plan import plan_hour, register_and_resolve
    from analytics.pipeline import initialize, read, write

    key = hour.strftime('%Y-%m-%dT%H')
    coordinator = root/key
    endpoint = 'https://rpc.tempo.xyz'
    if template['endpoint'].rstrip('/') != endpoint or template['chainId'] != '4217':
        raise ValueError('Expected anonymous Tempo mainnet template')
    if coordinator.exists():
        existing = read(coordinator/'config.json')
        if any(existing[k] != template[k] for k in ('tokens', 'fingerprints')
               if isinstance(existing[k], str) or isinstance(template[k], str)):
            raise ValueError('Refusing to change the scope of a prepared hour')
        return coordinator
    scope = sha256(json.dumps(template, sort_keys=True).encode()).hexdigest()
    zero = dict(rpc=0, logs=0, receipts=0)
    lookup = plan_hour(end, scope, dict(fresh=dict(rpc=72, logs=0, receipts=0),
                                       reconcile=zero, backlog=zero))
    pinned = root/(key+'.bounds.json')
    if pinned.exists():
        record = read(pinned)
        if record['planSha256'] != lookup['planSha256']:
            raise ValueError('Pinned hour preparation scope changed')
        bounds = record['bounds']
    else:
        def read_block(height):
            block_id = height if height == 'finalized' else hex(height)
            payload = json.dumps(dict(jsonrpc='2.0', id=1, method='eth_getBlockByNumber',
                                      params=[block_id, False])).encode()
            request = Request(endpoint, data=payload, headers={'Content-Type':'application/json'})
            with urlopen(request, timeout=15) as response:
                body = response.read(2 * 1024 * 1024 + 1)
            if len(body) > 2 * 1024 * 1024:
                raise ValueError('Block response exceeds byte cap')
            block = json.loads(body)['result']
            return dict(height=int(block['number'],16), timestamp=int(block['timestamp'],16), hash=block['hash'])

        bounds = register_and_resolve(root/'boundary-budget.sqlite', lookup, read_block)
        write(pinned, dict(planSha256=lookup['planSha256'], bounds=bounds))
    if bounds['fromBlock'] is None:
        raise ValueError('Finalized hour has no blocks; retain for coverage review')
    config = dict(template, segments=[dict(id=hour.date().isoformat(),
        startUtc=hour.isoformat().replace('+00:00','Z'),
        endUtc=end.isoformat().replace('+00:00','Z'),
        fromBlock=bounds['fromBlock'], toBlock=bounds['toBlock'])],
        runCaps=dict(budgets['fresh']), campaignCaps=dict(budgets['fresh']))
    initialize(coordinator, config, root/(key+'-campaign'), root/(key+'-warehouse'))
    return coordinator


def main():
    from analytics.pipeline import ROOT, read

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--first-hour', type=datetime.fromisoformat, required=True)
    args = parser.parse_args()
    root = args.root.resolve()
    if not root.is_relative_to((ROOT/'.local').resolve()):
        parser.error('Keep cursor and prepared hours in ignored .local')
    budgets = read(root/'budgets.json')

    template = read(root/'template.json')
    # A targeted template must never spend even a boundary lookup on the Usage schedule.
    from analytics.pipeline import check_search
    check_search(template, 'broad')

    def process(hour, end):
        coordinator = prepare_hour(root, template, budgets, hour, end)
        return process_prepared_hour(coordinator, root/'history.sqlite', budgets, hour, end)

    result = advance(root/'cursor.sqlite', args.first_hour, datetime.now(timezone.utc), process)
    print(json.dumps(result))


if __name__ == '__main__':
    main()
