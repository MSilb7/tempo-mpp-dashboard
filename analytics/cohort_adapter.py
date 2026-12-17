"""Private, offline cohort adapter for the broad production warehouse."""
import argparse
from collections import Counter, defaultdict
from dataclasses import asdict
from datetime import date, datetime, timedelta, timezone
from fractions import Fraction
import json
import os
from pathlib import Path
import re
import tempfile
import time

from analytics.catalog import canonical, sha
from analytics.path_restatement import (
    Attribution, Movement, Projection, Versions, _Replay, inventory_digest,
)
from analytics.tokens import DEFAULT_REGISTRY, approved_tokens

UTC = timezone.utc
DAYS = 66  # entry days 0..6 plus follow-up through relative day 59
REVIEW = "cohort-review.json"
RESULT = "cohort-status.json"


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate review field")
        result[key] = value
    return result


def _id(value):
    if (not isinstance(value, str) or value in {"unknown", "unresolved", "shared", "missing", "inferred"}
            or not re.fullmatch(r"[a-z0-9][a-z0-9_.:-]{0,127}", value)):
        raise ValueError("expected opaque reviewed identifier")
    return value


def _binding(row, fact, micro):
    if row is None:
        return Attribution(fact["id"], "unknown", None, None, None, None, False)
    fields = {"movement_sha256", "role", "role_ref"}
    role = row["role"]
    if role == "customer_charge":
        fields |= {"account", "account_ref", "client", "service", "path_ref"}
        for field in fields - {"movement_sha256"}:
            _id(row[field])
        account, path = row["account"], (row["client"], row["service"])
    elif role in ("provider_settlement", "refund"):
        account = path = None
    else:
        raise ValueError("unsupported reviewed role")
    if set(row) != fields or row["movement_sha256"] != sha(canonical(fact)):
        raise ValueError("stale or malformed movement binding")
    return Attribution(fact["id"], role, _id(row["role_ref"]), account, path,
                       micro, True, "refund" if role == "refund" else None)


def _coverage(db, first, end, synthetic):
    windows = db.execute("""
        SELECT w.start_utc,w.end_utc,w.manifest_id,w.from_block,w.to_block,w.queried,
               s.synthetic,s.revision,w.observed_at,count(c.tx),count(r.tx),max(r.acquired_at)
        FROM raw.usage_windows w LEFT JOIN raw.usage_sources s USING(manifest_id)
        LEFT JOIN raw.usage_candidates c USING(manifest_id,from_block)
        LEFT JOIN raw.usage_receipts r ON c.manifest_id=r.manifest_id AND c.tx=r.tx
        WHERE w.scope='broad' AND w.start_utc>=? AND w.start_utc<?
        GROUP BY ALL ORDER BY w.start_utc,w.from_block""", [first, end]).fetchall()
    hours = defaultdict(list)
    sources = {}
    now = datetime.now(UTC)
    for start, stop, key, lo, hi, queried, mode, revision, seen, n, verified, last in windows:
        if (mode is not synthetic or not revision or hi < lo
                or start.minute or start.second or start.microsecond):
            raise ValueError("source mismatch")
        sources[key] = revision
        complete = (queried and n == verified and stop == start + timedelta(hours=1)
                    and stop <= now and seen <= now and (last is None or last <= now))
        hours[start].append((key, lo, hi, complete))
    days, previous = [], None
    for day in range(DAYS):
        valid = True
        for hour in range(24):
            parts = hours[first + timedelta(days=day, hours=hour)]
            valid &= len({part[0] for part in parts}) == 1
            for _, lo, hi, complete in parts:
                valid &= complete and (previous is None or previous + 1 == lo)
                previous = hi
        if valid:
            days.append(day)
    return tuple(days), sha(canonical(sources)), sha(canonical([list(map(str, w)) for w in windows]))


def project(db, review, synthetic):
    """Read from the locked warehouse. Review rows never define the fact population."""
    if (set(review) != {"schema", "synthetic", "start", "role_policy", "identity",
                        "revision", "bindings"} or review["schema"] != "reviewed-charges-v1"
            or type(synthetic) is not bool or review["synthetic"] is not synthetic
            or db.execute("SELECT synthetic FROM raw.usage_mode").fetchall() != [(synthetic,)]):
        raise ValueError("unexpected review schema or mode")
    first = datetime.combine(date.fromisoformat(review["start"]), datetime.min.time(), UTC)
    end = first + timedelta(days=DAYS)
    days, snapshot, coverage = _coverage(db, first, end, synthetic)
    catalog, tokens, registry = db.execute(
        "SELECT catalog_json,registry_digest,registry_json FROM raw.public_catalog_state").fetchone()
    clients, client_digest = db.execute(
        "SELECT registry_json,registry_digest FROM raw.public_client_state").fetchone()
    registry = json.loads(registry)
    if (sha(canonical(json.loads(clients))) != client_digest or sha(canonical(registry)) != tokens
            or registry != json.loads(DEFAULT_REGISTRY.read_text())):
        raise ValueError("warehouse policies require restatement")
    metadata = approved_tokens(registry)
    versions = Versions(snapshot, coverage, "broad-mpp-v1", client_digest,
                        json.loads(catalog)["snapshotSha256"], _id(review["role_policy"]),
                        sha(canonical(review)), _id(review["identity"]), tokens, "entry-week-30-30-v1")
    _id(review["revision"])
    rows = db.execute("""
        SELECT m.transfer_id,m.tx,m.record,w.start_utc,w.end_utc,w.from_block,w.to_block,
               json_extract_string(r.record,'$.transactionHash'),json_extract_string(r.record,'$.status')
        FROM raw.usage_movements m JOIN raw.usage_candidates c USING(manifest_id,tx)
        JOIN raw.usage_windows w USING(manifest_id,from_block)
        LEFT JOIN raw.usage_receipts r ON r.manifest_id=m.manifest_id AND r.tx=m.tx
        WHERE w.scope='broad' AND w.start_utc>=? AND w.start_utc<?
        ORDER BY m.transfer_id""", [first, end]).fetchall()
    model_rows = db.execute("""
        SELECT transfer_id, amount_atomic, token, synthetic FROM tempo.usage_movements
        WHERE start_utc>=? AND start_utc<? AND exclusion_reason IS NULL""", [first, end]).fetchall()
    modeled = {key: (amount, token, mode) for key, amount, token, mode in model_rows}
    if len(modeled) != len(model_rows):
        raise ValueError("duplicate model movement")
    facts, records = [], []
    orders = sorted({(int(t["blockNumber"]), int(t["logIndex"]))
                     for t in (json.loads(row[2]) for row in rows)})
    ranks = {order: i for i, order in enumerate(orders)}
    for key, tx, raw, start, stop, lo, hi, verified, status in rows:
        t = json.loads(raw)
        block, index = int(t["blockNumber"]), int(t["logIndex"])
        stamp = datetime.fromtimestamp(int(t["timestamp"]), UTC)
        if (status != "0x1" or key != t["id"] or tx != verified or tx != t["transactionHash"]
                or t["chainId"] != "4217" or key != f"4217:{tx}:{index}"
                or not lo <= block <= hi or not start <= stamp < stop
                or t["finalityStatus"] != "rpc-finalized"
                or t["evidence"] != ("synthetic" if synthetic else "chain-verified")):
            raise ValueError("invalid broad movement")
        eligible = (t["movement"] == "transfer" and t["attribution"]["status"] == "mpp-v1"
                    and t["payer"] != t["recipient"] and int(t["amountAtomic"]) > 0)
        if eligible and modeled.pop(key, None) != (int(t["amountAtomic"]), "4217:"+t["token"], synthetic):
            raise ValueError("model and movement inventory differ")
        facts.append(Movement(key, (stamp-first).days, ranks[block, index], "4217:"+t["token"],
                              int(t["amountAtomic"]), t["movement"],
                              None if eligible else "ineligible", synthetic))
        records.append(t)
    if modeled:
        raise ValueError("unmatched model movement")
    facts = tuple(facts)
    inventory = inventory_digest(facts)
    if not isinstance(review["bindings"], dict) or not all(
            isinstance(row, dict) for row in review["bindings"].values()):
        raise ValueError("expected complete review map")
    bindings = review["bindings"].copy()
    labels = []
    for f, t in zip(facts, records):
        row = bindings.pop(f.transfer_id, None)
        if row and f.exclusion_reason and not (f.movement == "mint" and row["role"] == "refund"):
            raise ValueError("review assigned an excluded movement")
        meta = metadata.get(("4217", t["token"]), {})
        micro = f.amount_atomic * 10**(6-meta["decimals"]) if meta.get("usdPeg") == "1" else None
        labels.append(_binding(row, t, micro))
    if bindings:
        raise ValueError("unknown review movements")
    return Projection(versions, days, facts, tuple(labels), inventory)


def _encode(value):
    if isinstance(value, Fraction):
        return {"numerator": str(value.numerator), "denominator": str(value.denominator)}
    if isinstance(value, dict):
        if any(isinstance(k, tuple) for k in value):
            return [{"key": k, "value": _encode(v)} for k, v in sorted(value.items())]
        return {k: _encode(v) for k, v in value.items()}
    if isinstance(value, tuple):
        return [_encode(item) for item in value]
    return value


def _write(home, result):
    with tempfile.NamedTemporaryFile(dir=home, delete=False) as out:
        out.write(canonical(result))
        out.flush()
        os.fsync(out.fileno())
    Path(out.name).replace(home / RESULT)


def refresh(home, db, synthetic):
    """Caller holds the warehouse lock. A missing review retracts previous output."""
    source = home / REVIEW
    output = home / RESULT
    if not source.is_symlink() and not source.exists() and not output.exists():
        return
    try:
        if source.is_symlink():
            raise ValueError("expected local review")
        if not source.exists():
            _write(home, {"status": "withdrawn", "metrics": None})
            return
        raw = source.read_bytes()
        review = json.loads(raw, object_pairs_hook=_unique)
        projection = project(db, review, synthetic)
        result = _Replay(lambda: projection, synthetic=synthetic).current
        if source.read_bytes() != raw:
            raise ValueError("review changed during refresh")
        counts = Counter(result["dispositions"].values())
        blockers = list(result["blockers"])
        if len(projection.covered_days) != DAYS and "coverage" not in blockers:
            blockers.append("coverage")
        payload = dict(status="blocked" if blockers else "ready", synthetic=synthetic,
                       revision=result["revision"], versions=asdict(projection.versions),
                       start=review["start"], complete_days=len(projection.covered_days),
                       required_days=DAYS, scope="observed broad receipts only",
                       basis="gross nominal USD micros", counts=dict(counts), blockers=blockers,
                       atomic=[dict(token=t, reason=r, amount=str(n))
                               for (t,r), n in sorted(result["atomic_by_token_and_reason"].items())],
                       metrics=None if blockers else _encode(result["metrics"]))
        if output.is_symlink() or not output.exists() or output.read_bytes() != canonical(payload):
            _write(home, payload)
        return payload["status"]
    except Exception:
        _write(home, {"status": "invalid", "metrics": None})
        raise


def poll_locked(home, db, synthetic, last):
    """Fingerprint the input under the producer lock, including withdrawals."""
    source = home / REVIEW
    if source.is_symlink():
        _write(home, {"status": "invalid", "metrics": None})
        raise ValueError("expected local review")
    digest = sha(source.read_bytes()) if source.exists() else "absent"
    if last != digest:
        refresh(home, db, synthetic)
    return digest


if __name__ == "__main__":
    from analytics.workflow import locked, connect
    from analytics.production import ROOT
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("home", type=Path)
    parser.add_argument("--watch", action="store_true", help="Watch for review replacements every 30 seconds")
    parser.add_argument("--synthetic", action="store_true")
    args = parser.parse_args()
    if not args.home.resolve().is_relative_to((ROOT / ".local").resolve()):
        parser.error("expected private warehouse under .local")
    last = None
    while True:
        try:
            with locked(args.home) as home, connect(home) as db:
                if not args.watch:
                    print(refresh(home, db, args.synthetic) or "no active review", flush=True)
                    break
                last = poll_locked(home, db, args.synthetic, last)
        except Exception:
            if not args.watch:
                raise
            last = None
            print("Review unavailable. Retrying.", flush=True)
        time.sleep(30)
