"""Independent publication checks against source facts and temporal assertions."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json


def audit_snapshot_facts(db, rows):
    """Reconcile typed facts to retained, previously verified movement evidence.

    This deliberately does not call the loader's conversion code: otherwise a
    conversion bug could agree with itself through every downstream model.
    Receipt decoding is verified at import; this gate checks the next boundary.
    """
    failure = "Canonical evidence/typed fact audit failed; previous publication retained"
    modes = db.execute("SELECT schema_version,synthetic FROM raw.store").fetchall()
    if len(modes) != 1 or modes[0][0] != 1 or not isinstance(modes[0][1], bool):
        raise ValueError(failure)
    synthetic = modes[0][1]
    expected = []
    try:
        for key, record, included, reason in db.execute("""
            SELECT transfer_id,record,included,exclusion_reason
            FROM raw.movements ORDER BY transfer_id
        """).fetchall():
            movement = json.loads(record)
            chain = movement['chainId']
            identity = f"{chain}:{movement['transactionHash']}:{movement['logIndex']}"
            if key != identity or movement['id'] != identity:
                raise ValueError(failure)
            if movement['evidence'] != ('synthetic' if synthetic else 'chain-verified'):
                raise ValueError(failure)
            amount = int(movement['amountAtomic'])
            if amount < 0:
                raise ValueError(failure)
            attribution = movement['attribution']
            if movement['movement'] != 'transfer':
                expected_reason = 'non-transfer'
            elif attribution['status'] != 'mpp-v1':
                expected_reason = 'non-mpp-v1'
            elif amount == 0:
                expected_reason = 'zero-value'
            else:
                expected_reason = None
            if included != (expected_reason is None) or reason != expected_reason:
                raise ValueError(failure)
            if expected_reason is not None:
                continue
            if amount >= 10**38:
                raise ValueError(failure)
            client = attribution['clientFingerprint']
            expected.append(dict(
                transfer_id=identity,
                event_date=datetime.fromtimestamp(int(movement['timestamp']), timezone.utc).date(),
                service_id=f"tempo-{chain}-{attribution['serverFingerprint']}",
                payer=f"{chain}:{movement['payer']}", token=f"{chain}:{movement['token']}",
                amount_atomic=amount, synthetic=synthetic, client_fingerprint=client,
                interface_status='absent' if client is None else 'unresolved'))
    except (KeyError, TypeError, ValueError, OverflowError, OSError):
        # Never include private retained evidence in an exception or CI log.
        raise ValueError(failure) from None
    actual = rows(db, "SELECT * FROM raw.transfers ORDER BY transfer_id")
    if actual != expected:
        raise ValueError(failure)


def audit_models(db, rows):
    expected_facts = rows(db, """
      SELECT t.*, 'unknown' AS originating_interface,
        COALESCE(l.category, 'unknown') AS category,
        l.assertion_id AS label_assertion_id,
        l.evidence_level AS label_evidence_level, l.source AS label_source
      FROM raw.transfers t LEFT JOIN raw.service_labels l
        ON t.service_id=l.service_id AND t.event_date>=l.valid_from
        AND (l.valid_to IS NULL OR t.event_date<l.valid_to)
      ORDER BY t.transfer_id
    """)
    actual_facts = rows(db, "SELECT * FROM tempo.enriched_transfers ORDER BY transfer_id")
    if expected_facts != actual_facts:
        raise ValueError("Label/provenance audit failed; previous publication retained")

    # Python arithmetic and sets provide a check independent of model SQL.
    daily, rolling = defaultdict(list), defaultdict(list)
    calendar = {r[0] for r in db.execute("SELECT event_date FROM raw.calendar").fetchall()}
    for fact in expected_facts:
        day, token, category = (fact[k] for k in ('event_date', 'token', 'category'))
        daily[(day, token, category)].append(fact)
        for offset in range(7):
            window = day + timedelta(days=offset)
            if window in calendar:
                rolling[(window, token, category)].append(fact)
    for model, groups in [('daily_metrics', daily), ('rolling_7d', rolling)]:
        expected = []
        for (day, token, category), facts in sorted(groups.items()):
            amount = sum(int(f['amount_atomic']) for f in facts)
            row = dict(event_date=day, token=token, category=category,
                payment_count=len(facts), amount_atomic=amount,
                active_payers=len({f['payer'] for f in facts}),
                active_services=len({f['service_id'] for f in facts}),
                unknown_interface_payment_count=len(facts),
                unknown_interface_amount_atomic=amount)
            if model == 'daily_metrics':
                row.update(absent_client_fingerprint_count=sum(f['interface_status']=='absent' for f in facts),
                    unresolved_client_fingerprint_count=sum(f['interface_status']=='unresolved' for f in facts))
            expected.append(row)
        actual = rows(db, f"SELECT * FROM tempo.{model} ORDER BY event_date, token, category")
        if actual != expected:
            raise ValueError(f"{model} audit failed; previous publication retained")
