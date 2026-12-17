"""Explicit public release: chain-only aggregate cells, never private preview rows."""
import argparse
import calendar
from datetime import date, datetime, timedelta, timezone
import json
import re
import hashlib
from pathlib import Path
import shutil

from analytics.dashboard import atomic
from analytics.tokens import approved_tokens

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ('client-server.mjs', 'chart-format.mjs', 'index.html', 'app.js', '404.html', 'robots.txt', '_headers')
INTRADAY_DAYS = {'minute': 31, 'hour': 366}
MAX_SERIES_ROWS = 150_000
MAX_EXPORT_BYTES = 20 * 1024 * 1024


def bounds(day, cadence):
    d = date.fromisoformat(day)
    if cadence == 'week':
        start = d - timedelta(days=d.weekday())
        return start.isoformat(), (start + timedelta(days=6)).isoformat()
    if cadence == 'month':
        return d.replace(day=1).isoformat(), d.replace(day=calendar.monthrange(d.year, d.month)[1]).isoformat()
    return day, day


def totals(rows):
    return dict(amountAtomic=str(sum(int(p['amount']) for p in rows)),
                movements=len(rows), transactions=len({p['transaction'] for p in rows}),
                payerAddresses=len({p['payer'] for p in rows}),
                recipientAddresses=len({p['recipient'] for p in rows}))


def load_public_projection(home, allow_live=False):
    """Select only chain fields from the immutable audited publication.

    Never copy private tool/role assertions, job relationships or FIFO inputs.
    Unlike the private dashboard projection this path needs no funding policy.
    """
    home = Path(home)
    content = (home / 'latest.json').read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    if (home / 'publications' / (digest + '.json')).read_bytes() != content:
        raise ValueError('Publication does not match its immutable artifact')
    payload = json.loads(content)
    if payload.get('schema_version') != 2 or type(payload.get('synthetic')) is not bool:
        raise ValueError('Audited snapshot publication required')
    if not payload['synthetic'] and not allow_live:
        raise ValueError('Live public aggregates require explicit authorization')
    if payload.get('population') != 'positive-mpp-v1-tagged-transfers':
        raise ValueError('Unsupported public population')
    payments = []
    for item in payload['transfer_evidence']:
        if not item['included_in_mpp_metrics']:
            continue
        t = item['transfer']
        if t['attribution']['status'] != 'mpp-v1' or t['movement'] != 'transfer' or int(t['amountAtomic']) <= 0:
            raise ValueError('Unsupported primary evidence')
        if t['payer'] == t['recipient']:
            continue
        chain = str(t['chainId']) + ':'
        payments.append(dict(id=t['id'], transaction=chain+t['transactionHash'],
            payer=chain+t['payer'], recipient=chain+t['recipient'], token=chain+t['token'],
            date=datetime.fromtimestamp(int(t['timestamp']), timezone.utc).date().isoformat(),
            timestamp=datetime.fromtimestamp(int(t['timestamp']), timezone.utc).isoformat(),
            amount=atomic(t['amountAtomic']), clientFingerprint=t['attribution'].get('clientFingerprint'), serverFingerprint=t['attribution']['serverFingerprint']))
    coverage = dict(acquiredFrom=payload['provenance']['acquired_from'],
                    acquiredThrough=payload['provenance']['acquired_through'])
    if 'acquisition' in payload:
        from analytics.acquisition import validate_public_acquisition
        coverage['acquisition'] = validate_public_acquisition(payload['acquisition'])
    result = dict(schemaVersion=1, synthetic=payload['synthetic'], payments=payments, coverage=coverage)
    public = payload.get('public_tools')
    if public and 'client_registry' in public:
        from analytics.catalog import sha,canonical
        if sha(canonical(public['client_registry'])) != public['client_registry_digest']:
            raise ValueError('Pinned client registry digest mismatch')
        result['clientRegistry'] = public['client_registry']
    return result


def public_aggregates(data, catalog=None, as_of=None, include_destinations=False, include_graph=False):
    result, _, _ = _aggregate_snapshot(data, catalog, as_of, include_destinations, include_graph)
    return result


def _aggregate_snapshot(data, catalog, as_of, include_destinations, include_graph):
    if data.get('schemaVersion') != 1 or type(data.get('synthetic')) is not bool:
        raise ValueError('Unsupported source projection')
    if include_graph and not data['synthetic'] and 'clientRegistry' not in data:
        raise ValueError('Live graph requires an audited pinned client registry; restate the warehouse first')
    if include_graph and (not include_destinations or catalog is None):
        raise ValueError('App/tool graph requires reviewed catalog and destination contract')
    if include_destinations and catalog is None:
        raise ValueError('Public destinations require a reviewed catalog')
    rows = [dict(p) for p in data['payments']]
    if len({p['id'] for p in rows}) != len(rows):
        raise ValueError('Duplicate canonical movement')
    for p in rows:
        if include_destinations and not re.fullmatch(r'[1-9][0-9]{0,19}:0x[0-9a-f]{40}', p['recipient']):
            raise ValueError('Canonical chain-qualified public recipient required')
        if date.fromisoformat(p['date']).isoformat() != p['date']:
            raise ValueError('Canonical payment date required')
        p.pop('_timestamp', None)
        if p.get('timestamp') is not None:
            stamp = datetime.fromisoformat(p['timestamp'].replace('Z', '+00:00'))
            if stamp.utcoffset() is None:
                raise ValueError('Payment timestamp must have a timezone')
            stamp = stamp.astimezone(timezone.utc)
            if stamp.date().isoformat() != p['date']:
                raise ValueError('Payment timestamp/date mismatch')
            p['_timestamp'] = stamp
        if int(atomic(p['amount'])) <= 0 or p['payer'] == p['recipient']:
            raise ValueError('Unsupported primary population')
    acquisition = None
    if 'acquisition' in data['coverage']:
        from analytics.acquisition import ALL_NATIVE, validate_public_acquisition
        acquisition = validate_public_acquisition(data['coverage']['acquisition'])
        if catalog is None:
            raise ValueError('Campaign coverage requires the v2 public service contract')
        if acquisition['scope'] == ALL_NATIVE:
            raise ValueError('Broad acquisition requires a reviewed public coverage contract')
        if len({p['token'] for p in rows}) > acquisition['tokenCount']:
            raise ValueError('Observed tokens exceed campaign selection')
        selected_days = {d['date']: d for d in acquisition['requestedDays']}
        for p in rows:
            if p['date'] not in selected_days:
                raise ValueError('Payment outside campaign requested days')
        for day, progress in selected_days.items():
            if len({p['transaction'] for p in rows if p['date'] == day}) > progress['receiptsVerified']:
                raise ValueError('Payments exceed verified campaign receipts')
    attribution = None
    if catalog is not None:
        from analytics.catalog import validate_catalog
        from analytics.reviewed import service as reviewed_service
        validate_catalog(catalog, as_of=as_of)
        identities = {}
        for p in rows:
            result = reviewed_service(catalog, p.get('serverFingerprint'), data.get('clientRegistry'))
            identities[result['key']] = result
            p['_serviceKey'] = result['key']
        service_ids = {key: f'service-{i + 1}' for i, key in enumerate(sorted(identities))}
        for p in rows:
            p['_service'] = service_ids[p['_serviceKey']]
        attribution = dict(schemaVersion=1, method='public-catalog-memo-v2' if catalog['schemaVersion']==2 else 'public-catalog-memo-v1',
            evidence='model-inferred', confidence='unverified-memo', historicalValidity='unverified',
            catalog=dict(source=catalog['source'], observedAt=catalog['observedAt'],
                         snapshotSha256=catalog['snapshotSha256'], maxAgeDays=7),
            services=[dict(id=service_ids[key], label=identities[key]['label'],
                           status=identities[key]['status']) for key in sorted(identities)])

    def metrics(selected, destinations=False):
        result = totals(selected)
        result.update(valuedMovements=sum(p['_valued'] for p in selected),
                      unvaluedMovements=sum(not p['_valued'] for p in selected))
        if attribution is not None:
            groups = {}
            for p in selected:
                groups.setdefault(p['_service'], []).append(p)
            result['serviceBreakdown'] = [dict(service=key, **totals(group),
                valuedMovements=sum(p['_valued'] for p in group),
                unvaluedMovements=sum(not p['_valued'] for p in group)) for key, group in sorted(groups.items())]
            if destinations and include_destinations:
                for g in result['serviceBreakdown']:
                    recipients = {}
                    for p in groups[g['service']]:
                        recipients.setdefault(p['recipient'], []).append(p)
                    g['destinations'] = [dict(chainId=key.split(':')[0], address=key.split(':')[1],
                        **totals(items), valuedMovements=sum(p['_valued'] for p in items),
                        unvaluedMovements=sum(not p['_valued'] for p in items))
                        for key, items in sorted(recipients.items())]
            assert sum(g['movements'] for g in result['serviceBreakdown']) == result['movements']
            assert sum(int(g['amountAtomic']) for g in result['serviceBreakdown']) == int(result['amountAtomic'])
        return result

    dates = sorted({p['date'] for p in rows})
    if not dates:
        raise ValueError('No observed MPP payments to publish')
    # Metadata comes from the shared public registry, never a private policy label.
    registry = json.loads((ROOT / 'data/token-registry.json').read_text())
    metadata = {c + ':' + a: t for (c, a), t in approved_tokens(registry).items()}
    token_map = {t: f'token-{i + 1}' for i, t in enumerate(sorted({p['token'] for p in rows}))}
    tokens = [dict(id=token_map[t], symbol=metadata.get(t, {}).get('symbol'),
                   decimals=metadata.get(t, {}).get('decimals'),
                   usdPeg=metadata.get(t, {}).get('usdPeg'), usdBasis=metadata.get(t, {}).get('usdBasis')) for t in token_map]
    usd_decimals = max((t['decimals'] for t in tokens if t['usdPeg'] == '1'), default=6)
    tokens.insert(0, dict(id='all', symbol='USD', decimals=usd_decimals, usdPeg=None, usdBasis=None))
    for p in rows:
        p['_valued'] = metadata.get(p['token'], {}).get('usdPeg') == '1'
        p['_usdAmount'] = str(int(p['amount']) * 10 ** (usd_decimals - metadata[p['token']]['decimals'])) if p['_valued'] else '0'
    windows = [('all', dates[0], dates[-1], 'All observed dates')]
    for cadence in ('day', 'week', 'month'):
        for start, end in sorted({bounds(d, cadence) for d in dates}):
            windows.append((f'{cadence}:{start}', start, end, f'{cadence.title()}: {start} through {end}'))
    if len(windows) > 1500:
        raise ValueError('Public window budget exceeded')
    published = []
    series_rows = 0
    for key, start, end, label in windows:
        cells = []
        span = (date.fromisoformat(end) - date.fromisoformat(start)).days + 1
        for token, public_id in [(None, 'all'), *token_map.items()]:
            selected = [p for p in rows if (token is None or p['token'] == token) and start <= p['date'] <= end]
            if token is None:
                selected = [dict(p, amount=p['_usdAmount']) for p in selected]
            series = {}
            for cadence in ('minute', 'hour', 'day', 'week', 'month'):
                if cadence in INTRADAY_DAYS and ((cadence == 'minute' and data.get('omitMinute')) or span >= INTRADAY_DAYS[cadence] or
                        any('_timestamp' not in p for p in selected)):
                    series[cadence] = None
                    continue
                grouped = {}
                for p in selected:
                    if cadence in INTRADAY_DAYS:
                        stamp = p['_timestamp'].replace(second=0, microsecond=0)
                        if cadence == 'hour':
                            stamp = stamp.replace(minute=0)
                        period = stamp.isoformat().replace('+00:00', 'Z')
                    else:
                        period = bounds(p['date'], cadence)[0]
                    grouped.setdefault(period, []).append(p)
                series[cadence] = [dict(period=period, **metrics(group, destinations=cadence == 'day')) for period, group in sorted(grouped.items())]
                series_rows += len(grouped)
                if series_rows > MAX_SERIES_ROWS:
                    raise ValueError('Public series row budget exceeded')
            cells.append(dict(token=public_id, **metrics(selected, destinations=True), series=series))
        published.append(dict(id=key, start=start, end=end, label=label, cells=cells))
    result = dict(schemaVersion=4 if include_destinations else 3,
                release='public-destination-aggregates-v4' if include_destinations else 'public-usage-aggregates-v3', synthetic=data['synthetic'],
                generatedAt=datetime.now(timezone.utc).isoformat(),
                valuation=dict(method='reviewed-token-peg-v1', currency='USD', marketPrice=False),
                coverage=dict(start=dates[0], end=dates[-1], completeForDays=False,
                              acquiredFrom=data['coverage']['acquiredFrom'],
                              acquiredThrough=data['coverage']['acquiredThrough']),
                tokens=tokens, windows=published)
    if acquisition is not None:
        result['coverage']['acquisition'] = acquisition
    if attribution is not None:
        result['serviceAttribution'] = attribution
    if include_graph:
        from analytics.client_server import graph_export
        result['clientServer'] = graph_export(rows,published,token_map,usd_decimals,data['coverage'],data['synthetic'],registry=data.get('clientRegistry'))
        result.update(schemaVersion=5,release='public-client-server-v5')
    if len(json.dumps(result).encode()) > MAX_EXPORT_BYTES:
        raise ValueError('Public export byte budget exceeded')
    return result, rows, token_map


def build_site(home, output, allow_live=False, catalog_home=None, include_destinations=False, include_graph=False):
    # load_public_projection checks the immutable audited artifact. No RPC,
    # credentials, source refresh or model rebuild occurs during public export.
    if catalog_home is None:
        data = public_aggregates(load_public_projection(home, allow_live=allow_live), include_destinations=include_destinations, include_graph=include_graph)
    else:
        from analytics.catalog import load_catalog
        data = public_aggregates(load_public_projection(home, allow_live), catalog=load_catalog(catalog_home), include_destinations=include_destinations, include_graph=include_graph)
    output = Path(output)
    output.mkdir(parents=True, exist_ok=False)
    try:
        for name in ASSETS:
            shutil.copyfile(ROOT / 'public-site' / name, output / name)
        shutil.copyfile(ROOT / 'overview.css', output / 'style.css')
        (output / 'public-data.json').write_text(json.dumps(data, sort_keys=True) + '\n')
    except BaseException:
        shutil.rmtree(output)
        raise
    return data


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--allow-live-public-aggregates', action='store_true')
    parser.add_argument('--catalog-home', type=Path, help='Approved versioned public catalog; enables public service aggregates')
    parser.add_argument('--include-public-destinations', action='store_true', help='Explicitly publish chain recipient addresses and aggregate metrics')
    parser.add_argument('--include-client-server', action='store_true', help='Publish reviewed app/tool aggregate graph')
    args = parser.parse_args()
    if not args.output.resolve().is_relative_to((ROOT / '.local').resolve()):
        parser.error('Generated public releases must stay under ignored .local/')
    result = build_site(args.home, args.output, args.allow_live_public_aggregates, args.catalog_home, args.include_public_destinations, args.include_client_server)
    print(json.dumps(dict(release=result['release'], synthetic=result['synthetic'],
                         tokens=len(result['tokens']), windows=len(result['windows']))))
