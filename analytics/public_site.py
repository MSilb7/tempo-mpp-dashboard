"""Explicit public release: chain-only aggregate cells, never private preview rows."""
import argparse
import calendar
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import shutil

from analytics.dashboard import atomic, load_dashboard
from analytics.tokens import approved_tokens

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ('index.html', 'app.js', '404.html', 'robots.txt', '_headers')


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


def public_aggregates(data):
    if data.get('schemaVersion') != 1 or type(data.get('synthetic')) is not bool:
        raise ValueError('Unsupported source projection')
    rows = data['payments']
    if len({p['id'] for p in rows}) != len(rows):
        raise ValueError('Duplicate canonical movement')
    for p in rows:
        date.fromisoformat(p['date'])
        if int(atomic(p['amount'])) <= 0 or p['payer'] == p['recipient']:
            raise ValueError('Unsupported primary population')
    dates = sorted({p['date'] for p in rows})
    if not dates:
        raise ValueError('No observed MPP payments to publish')
    # Metadata comes from the shared public registry, never a private policy label.
    registry = json.loads((ROOT / 'data/token-registry.json').read_text())
    metadata = {c + ':' + a: t for (c, a), t in approved_tokens(registry).items()}
    token_map = {t: f'token-{i + 1}' for i, t in enumerate(sorted({p['token'] for p in rows}))}
    tokens = [dict(id=token_map[t], symbol=metadata.get(t, {}).get('symbol'),
                   decimals=metadata.get(t, {}).get('decimals')) for t in token_map]
    windows = [('all', dates[0], dates[-1], 'All observed dates')]
    for cadence in ('day', 'week', 'month'):
        for start, end in sorted({bounds(d, cadence) for d in dates}):
            windows.append((f'{cadence}:{start}', start, end, f'{cadence.title()}: {start} through {end}'))
    if len(windows) > 1500:
        raise ValueError('Public window budget exceeded')
    published = []
    for key, start, end, label in windows:
        cells = []
        for token, public_id in token_map.items():
            selected = [p for p in rows if p['token'] == token and start <= p['date'] <= end]
            series = {}
            for cadence in ('day', 'week', 'month'):
                grouped = {}
                for p in selected:
                    period = bounds(p['date'], cadence)[0]
                    grouped.setdefault(period, []).append(p)
                series[cadence] = [dict(period=period, **totals(group)) for period, group in sorted(grouped.items())]
            cells.append(dict(token=public_id, **totals(selected), series=series))
        published.append(dict(id=key, start=start, end=end, label=label, cells=cells))
    return dict(schemaVersion=1, release='public-chain-aggregates-v1', synthetic=data['synthetic'],
                generatedAt=datetime.now(timezone.utc).isoformat(),
                coverage=dict(start=dates[0], end=dates[-1], completeForDays=False,
                              acquiredFrom=data['coverage']['acquiredFrom'],
                              acquiredThrough=data['coverage']['acquiredThrough']),
                tokens=tokens, windows=published)


def build_site(home, output, allow_live=False):
    # load_dashboard checks latest against its immutable audited artifact. No RPC,
    # credentials, source refresh or model rebuild occurs during public export.
    data = public_aggregates(load_dashboard(home, private=allow_live))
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
    args = parser.parse_args()
    if not args.output.resolve().is_relative_to((ROOT / '.local').resolve()):
        parser.error('Generated public releases must stay under ignored .local/')
    result = build_site(args.home, args.output, args.allow_live_public_aggregates)
    print(json.dumps(dict(release=result['release'], synthetic=result['synthetic'],
                         tokens=len(result['tokens']), windows=len(result['windows']))))
