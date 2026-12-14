"""Reviewed token universe and offline comparison with the official token list."""
import argparse
from datetime import date
import hashlib
import json
from pathlib import Path
import re
import urllib.request
import urllib.error

from analytics.snapshots import canonical

DEFAULT_REGISTRY = Path(__file__).resolve().parents[1] / 'data/token-registry.json'


def validate_registry(registry):
    if registry.get('schemaVersion') != 1:
        raise ValueError('Unsupported registry')
    date.fromisoformat(registry['reviewedAt'])
    keys = set()
    for t in registry['tokens']:
        key = (t['chainId'], t['address'])
        if key in keys or t['chainId'] not in ('4217', '42431') or not re.fullmatch(r'0x20c0[0-9a-f]{36}', t['address']):
            raise ValueError('Invalid/duplicate token identity')
        keys.add(key)
        if t['status'] not in ('approved', 'review', 'excluded') or t['assetType'] not in ('stablecoin', 'credit', 'other'):
            raise ValueError('Invalid token decision')
        if type(t['decimals']) is not int or not 0 <= t['decimals'] <= 255 or not t['symbol'] or not t['sources']:
            raise ValueError('Token metadata and provenance required')
        date.fromisoformat(t['reviewedAt'])
        valuation_keys = {'usdPeg', 'usdBasis', 'usdReviewedAt', 'usdSources'}
        if valuation_keys & set(t):
            if not valuation_keys <= set(t) or t['usdPeg'] != '1' or t['usdBasis'] not in ('stablecoin-peg', 'credit-face-value') or not isinstance(t['usdSources'], list) or not t['usdSources'] or not all(isinstance(u,str) and u.startswith('https://') for u in t['usdSources']):
                raise ValueError('Invalid reviewed USD assumption')
            if t['status'] != 'approved' or (t['usdBasis'] == 'stablecoin-peg' and t['assetType'] != 'stablecoin') or (t['usdBasis'] == 'credit-face-value' and t['assetType'] != 'credit'):
                raise ValueError('USD assumption does not match reviewed asset')
            date.fromisoformat(t['usdReviewedAt'])
        if not t['scopes'] or not set(t['scopes']) <= {'wallet-funding', 'mercator-payment', 'mercator-auto-swap'}:
            raise ValueError('Invalid token scope')
    return registry


def approved_tokens(registry):
    validate_registry(registry)
    return {(t['chainId'], t['address']): t for t in registry['tokens'] if t['status'] == 'approved'}


def compare_tokenlist(registry, tokenlist):
    validate_registry(registry)
    known = {(t['chainId'], t['address']): t for t in registry['tokens']}
    seen, review = set(), []
    for t in tokenlist['tokens']:
        address = t['address'].lower()
        if not re.fullmatch(r'0x[0-9a-f]{40}', address):
            raise ValueError('Invalid upstream token')
        key = (str(t['chainId']), address)
        if key in seen:
            raise ValueError('Duplicate upstream token')
        seen.add(key)
        old = known.get(key)
        if old is None or any(old[k] != t[k] for k in ('symbol', 'decimals')):
            review.append({'chainId': key[0], 'address': address,
                           'reason': 'new_identity' if old is None else 'metadata_changed',
                           'observedSymbol': t['symbol'], 'observedDecimals': t['decimals'],
                           'status': 'review', 'automaticallyApproved': False})
    return {'schemaVersion': 1, 'registryDigest': hashlib.sha256(canonical(registry).encode()).hexdigest(),
            'upstreamDigest': hashlib.sha256(canonical(tokenlist).encode()).hexdigest(),
            'reviewQueue': review, 'missingUpstream': [list(k) for k in sorted(set(known)-seen)],
            'limitation': 'Official-list presence is not proof of Mercator acceptance. Review support docs even when no address changes.'}


def refresh_sources(registry, home, *, tokenlist_only=False):
    """Free public source refresh; changed lists/docs queue review, never approve."""
    home.mkdir(parents=True, exist_ok=True)
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    opener = urllib.request.build_opener(NoRedirect())
    sources = {'tokenlist': 'https://tokenlist.tempo.xyz/list/4217',
               'support': 'https://mercator.sh/docs.md'}
    if tokenlist_only:
        del sources['support']
    content, errors = {}, []
    for name, url in sources.items():
        try:
            request = urllib.request.Request(url, headers={'User-Agent': 'tempo-mpp-dashboard-token-review/1'})
            with opener.open(request, timeout=20) as response:
                body = response.read(8 * 1024 * 1024 + 1)
                if len(body) > 8 * 1024 * 1024:
                    raise ValueError('Source exceeds response budget')
        except (urllib.error.URLError, TimeoutError) as error:
            errors.append({'source': url, 'status': getattr(error, 'code', None), 'reviewRequired': True})
            continue
        digest = hashlib.sha256(body).hexdigest()
        path = home / (name + '-' + digest + ('.json' if name == 'tokenlist' else '.md'))
        if not path.exists():
            with path.open('xb') as f:
                f.write(body)
        content[name] = body
    report = compare_tokenlist(registry, json.loads(content['tokenlist'])) if 'tokenlist' in content else {'schemaVersion': 1, 'reviewQueue': [], 'missingUpstream': None}
    report['sourceErrors'] = errors
    report['refreshComplete'] = not errors
    if tokenlist_only:
        return report
    digest = hashlib.sha256(content['support']).hexdigest() if 'support' in content else None
    report['supportDocument'] = {'url': sources['support'], 'sha256': digest,
        'reviewRequired': digest is None or digest != registry.get('supportDocument', {}).get('sha256')}
    report['checkedOn'] = date.today().isoformat()
    report['registryReviewAgeDays'] = (date.today() - date.fromisoformat(registry['reviewedAt'])).days
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--registry', type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument('--tokenlist', type=Path)
    parser.add_argument('--refresh-home', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if bool(args.tokenlist) == bool(args.refresh_home):
        parser.error('Choose --tokenlist for offline comparison or --refresh-home for free public refresh')
    registry = json.loads(args.registry.read_text())
    validate_registry(registry)
    report = refresh_sources(registry, args.refresh_home) if args.refresh_home else compare_tokenlist(registry, json.loads(args.tokenlist.read_text()))
    with args.output.open('x') as f:
        json.dump(report, f, indent=2)
        f.write('\n')


if __name__ == '__main__':
    main()
