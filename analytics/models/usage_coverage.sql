MODEL (name tempo.usage_coverage, kind FULL, grain (manifest_id, from_block));
SELECT w.manifest_id, w.from_block, w.to_block, w.start_utc, w.end_utc, w.scope,
  w.queried, w.observed_at, MAX(r.acquired_at) AS last_verified,
  COUNT(c.tx) AS discovered, COUNT(r.tx) AS verified, COUNT(c.tx)-COUNT(r.tx) AS pending
FROM raw.usage_windows w
LEFT JOIN raw.usage_candidates c ON w.manifest_id=c.manifest_id AND w.from_block=c.from_block
LEFT JOIN raw.usage_receipts r ON c.manifest_id=r.manifest_id AND c.tx=r.tx
GROUP BY w.manifest_id,w.from_block,w.to_block,w.start_utc,w.end_utc,w.scope,w.queried,w.observed_at;
