MODEL (name tempo.usage_movements, kind FULL, grain transfer_id,
  audits (unique_values(columns := (transfer_id)), not_null(columns := (transfer_id,transaction_id))));
WITH observed AS (
  SELECT m.transfer_id, '4217:' || m.tx AS transaction_id, s.synthetic, w.start_utc,
    CAST(json_extract_string(m.record,'$.timestamp') AS BIGINT) AS event_timestamp,
    '4217:' || json_extract_string(m.record,'$.payer') AS payer,
    '4217:' || json_extract_string(m.record,'$.recipient') AS recipient,
    '4217:' || json_extract_string(m.record,'$.token') AS token,
    'tempo-4217-' || json_extract_string(m.record,'$.attribution.serverFingerprint') AS service_id,
    json_extract_string(m.record,'$.attribution.clientFingerprint') AS client_fingerprint,
    json_extract_string(m.record,'$.amountAtomic') AS amount_text,
    json_extract_string(m.record,'$.movement') AS movement,
    json_extract_string(m.record,'$.attribution.status') AS memo_status
  FROM raw.usage_movements m
  JOIN raw.usage_sources s ON s.manifest_id=m.manifest_id
  JOIN raw.usage_receipts r ON m.manifest_id=r.manifest_id AND m.tx=r.tx
  JOIN raw.usage_candidates c ON m.manifest_id=c.manifest_id AND m.tx=c.tx
  JOIN raw.usage_windows w ON c.manifest_id=w.manifest_id AND c.from_block=w.from_block
  WHERE w.scope='broad'
)
SELECT transfer_id,transaction_id,synthetic,start_utc,event_timestamp,CAST(start_utc AS DATE) AS event_date,
  payer,recipient,token,service_id,client_fingerprint,
  CASE WHEN movement='transfer' AND memo_status='mpp-v1' AND payer<>recipient
       THEN CAST(amount_text AS DECIMAL(38,0)) END AS amount_atomic,
  CASE WHEN movement IS DISTINCT FROM 'transfer' THEN 'non-transfer'
       WHEN memo_status IS DISTINCT FROM 'mpp-v1' THEN 'non-mpp-v1'
       WHEN amount_text='0' THEN 'zero-value'
       WHEN payer=recipient THEN 'self' ELSE NULL END AS exclusion_reason
FROM observed;
