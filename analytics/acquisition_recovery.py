"""Read-only assessment of saved campaign/catalog dependencies, never a resume permit.

An internally valid old backup cannot prove how many requests were spent later.
No independent continuity authority or writer fencing exists in this command.
"""
import argparse
from contextlib import contextmanager
import fcntl
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess

from analytics import catalog

ROOT = Path(__file__).resolve().parent.parent
MAX_FILES = 20000
MAX_BYTES = 2 * 1024**3
BLOCKERS = ['independent_budget_continuity_unverified', 'global_writer_fencing_unverified']


def _inventory(home, max_files, max_bytes):
    """Bound all dependencies before invoking existing offline validators."""
    home = Path(home).absolute()
    if home.is_symlink() or not home.is_dir():
        raise ValueError('invalid_store')
    if (home/'.writer-lock').exists():
        raise ValueError('busy_store')
    records = []
    total = 0
    directories = 0
    def fail_walk(error):
        raise error
    for root, dirs, files in os.walk(home, followlinks=False, onerror=fail_walk):
        directories += 1
        if directories + len(records) > max_files:
            raise ValueError('inventory_budget_exceeded')
        for name in dirs + files:
            path = Path(root)/name
            mode = path.lstat().st_mode
            if stat.S_ISLNK(mode) or not (stat.S_ISDIR(mode) or stat.S_ISREG(mode)):
                raise ValueError('unsupported_file')
        for name in sorted(files):
            path = Path(root)/name
            size = path.stat().st_size
            total += size
            if directories + len(records) >= max_files or total > max_bytes:
                raise ValueError('inventory_budget_exceeded')
            digest = hashlib.sha256()
            read = 0
            with path.open('rb') as stream:
                while chunk := stream.read(min(1024**2, size-read+1)):
                    read += len(chunk)
                    if read > size:
                        raise ValueError('store_changed')
                    digest.update(chunk)
            if read != size:
                raise ValueError('store_changed')
            records.append((str(path.relative_to(home)), size, digest.hexdigest()))
    return sorted(records)


@contextmanager
def _catalog_read_lock(home):
    """Coordinate with catalog's existing exclusive writer without creating files."""
    lock = Path(home)/'.lock'
    if lock.is_symlink() or not stat.S_ISREG(lock.stat().st_mode):
        raise ValueError('invalid_catalog_lock')
    with lock.open('rb') as stream:
        try:
            fcntl.flock(stream, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError('busy_catalog') from None
        try:
            yield
        finally:
            fcntl.flock(stream, fcntl.LOCK_UN)


def _catalog_summary(home, as_of):
    pointers = {name: catalog._pointer(home, name) for name in ('approved', 'candidate')}
    if pointers['approved'] is None:
        raise ValueError('catalog_approved_missing')
    ids = {p['snapshotSha256'] for p in pointers.values() if p is not None}
    if pointers['candidate'] and pointers['candidate']['expectedApproved']:
        ids.add(pointers['candidate']['expectedApproved'])
    # Also validate retained versions, not merely the mutable current pointers.
    for path in (Path(home)/'snapshots').glob('*.json'):
        if not catalog.HEX64.fullmatch(path.stem):
            raise ValueError('invalid_catalog_snapshot_name')
        ids.add(path.stem)
    snapshots = {key: catalog._read_snapshot(home, key, as_of=as_of, check_freshness=False) for key in sorted(ids)}
    approved = snapshots[pointers['approved']['snapshotSha256']]
    fresh = 0 <= (as_of - catalog.timestamp(approved['observedAt'])).total_seconds() <= catalog.MAX_AGE_DAYS * 86400
    return dict(approvedSnapshot=pointers['approved']['snapshotSha256'],
                candidateSnapshot=pointers['candidate']['snapshotSha256'] if pointers['candidate'] else None,
                approvedObservedAt=approved['observedAt'], approvedFreshAtAssessment=fresh,
                retainedVersions=len(snapshots), approvalChanged=False)


def assess(campaign, catalog_home, *, as_of=None, max_files=MAX_FILES, max_bytes=MAX_BYTES):
    """Inspect trusted quiescent copies. Return sanitized evidence; never mutate stores.

    Even successful integrity checks leave resumeAllowed false. No report, checksum,
    recent timestamp or copied ledger is an external freshness/ownership authority.
    """
    result = dict(schemaVersion=1, kind='acquisition-recovery-assessment', status='invalid',
                  integrityVerified=False, resumeAllowed=False, blockers=list(BLOCKERS))
    phase = 'inventory'
    try:
        if type(max_files) is not int or not 0 < max_files <= MAX_FILES or type(max_bytes) is not int or not 0 < max_bytes <= MAX_BYTES:
            raise ValueError('invalid_limits')
        when = catalog.timestamp(as_of)
        result['assessedAt'] = when.isoformat()
        roots = [Path(campaign).absolute(), Path(catalog_home).absolute()]
        if any(root.is_symlink() for root in roots):
            raise ValueError('symlink_store')
        roots = [root.resolve(strict=True) for root in roots]
        if roots[0] == roots[1] or roots[0].is_relative_to(roots[1]) or roots[1].is_relative_to(roots[0]):
            raise ValueError('stores_must_be_disjoint')
        with _catalog_read_lock(roots[1]):
            before = [_inventory(root, max_files, max_bytes) for root in roots]
            phase = 'campaign'
            proc = subprocess.run(['node', str(ROOT/'scripts/assess-campaign.mjs'), str(roots[0])],
                                  capture_output=True, timeout=120, check=True, text=True)
            campaign_report = json.loads(proc.stdout)
            if campaign_report['resumeAllowed'] is not False:
                raise ValueError('invalid_campaign_report')
            phase = 'catalog'
            catalog_report = _catalog_summary(roots[1], when)
            phase = 'stability'
            after = [_inventory(root, max_files, max_bytes) for root in roots]
            if before != after:
                raise ValueError('store_changed')
            result.update(status='blocked', integrityVerified=True, campaign=campaign_report, catalog=catalog_report,
                          inventorySha256=hashlib.sha256(json.dumps(before, separators=(',', ':')).encode()).hexdigest(),
                          files=sum(map(len, before)), bytes=sum(r[1] for inventory in before for r in inventory))
            if not catalog_report['approvedFreshAtAssessment']:
                result['blockers'].append('approved_catalog_stale')
    except (ValueError, OSError, KeyError, TypeError, subprocess.SubprocessError):
        # Never echo raw source records, paths, arbitrary subprocess output or URLs.
        result['blockers'].append(phase + '_verification_failed')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--campaign', type=Path, required=True)
    parser.add_argument('--catalog', type=Path, required=True)
    args = parser.parse_args()
    result = assess(args.campaign, args.catalog)
    print(json.dumps(result, sort_keys=True, indent=2))
    # No success code can be mistaken for permission to launch acquisition.
    raise SystemExit(2 if result['integrityVerified'] else 1)


if __name__ == '__main__':
    main()
