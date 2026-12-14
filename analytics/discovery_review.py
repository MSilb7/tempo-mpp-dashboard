"""Private observations only. Metadata cannot modify eligibility, decimals or valuation."""
from collections import Counter
from datetime import datetime, timezone
import re

from analytics.pipeline import read, write
from analytics.tokens import DEFAULT_REGISTRY, refresh_sources


def daily_metadata(root):
    """One fixed anonymous token list attempt per runner UTC day, even across retries."""
    directory = root/'token-observations'
    directory.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).date().isoformat()
    path = directory/(stamp+'.json')
    if path.exists():
        return read(path)
    failed = dict(day=stamp, available=False, reviewQueue=[])
    # Called under the cursor transaction. Never redispatch an ambiguous attempt.
    write(path, failed)
    try:
        report = refresh_sources(read(DEFAULT_REGISTRY), directory, tokenlist_only=True)
        if not report['refreshComplete']:
            return failed
        observed = dict(day=stamp, available=True, digest=report['upstreamDigest'],
                        reviewQueue=report['reviewQueue'])
        write(path, observed)
        return observed
    except (ValueError, TypeError, KeyError, OSError, AttributeError, OverflowError):
        return failed


def record_review(root, manifest, identifier):
    """Use only after manifest validation. Retain pending observations separately from facts."""
    if manifest['config']['tokens'] != 'all-native' or not re.fullmatch('[0-9a-f]{64}', identifier):
        raise ValueError('Expected a verified broad discovery manifest')
    path = root/('review-'+identifier+'.json')
    if path.exists():
        return read(path)['summary']
    versions = Counter()
    unsupported = 0
    addresses = set()
    for window in manifest['windows']:
        discovery = window['discovery']
        if discovery is None:
            continue
        for item in discovery['review']:
            if item['version'] != 1:
                versions[str(item['version'])] += 1
            unsupported += int(not item['native'])
        for candidate in discovery['candidates']:
            addresses.update(log['address'] for log in candidate['evidence'])
    chain = manifest['config']['chainId']
    metadata = (daily_metadata(root) if addresses and not manifest['synthetic'] and chain == '4217'
                else dict(available=False, reviewQueue=[]))
    listed = {row['address']:row for row in metadata['reviewQueue'] if row['chainId'] == chain}
    known = {row['address'] for row in read(DEFAULT_REGISTRY)['tokens']
             if row['chainId'] == chain and row['status'] == 'approved'}
    review = [listed.get(address, dict(chainId=chain, address=address, reason='unresolved'))
              for address in sorted(addresses) if address not in known or address in listed]
    summary = dict(versionLogCounts=dict(versions), unsupportedEmitterLogs=unsupported,
                   tokensForReview=len(review), metadataAvailable=metadata['available'])
    write(path, dict(manifestSha256=identifier, summary=summary, tokens=review,
                     metadataDigest=metadata.get('digest'), observedDay=metadata.get('day')))
    return summary
