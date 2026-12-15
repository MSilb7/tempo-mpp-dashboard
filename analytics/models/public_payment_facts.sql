MODEL (name tempo.public_payment_facts, kind FULL, grain transfer_id,
  audits (unique_values(columns := (transfer_id)), not_null(columns := (transfer_id,service_key,attribution_status))));
WITH inputs AS (
  SELECT t.transfer_id,t.event_date,t.token,t.amount_atomic,t.payer,c.recipient,c.transaction_id,
    c.event_timestamp,t.synthetic,t.client_fingerprint,t.service_id
  FROM raw.transfers t JOIN raw.payment_context c USING(transfer_id)
  UNION ALL
  SELECT transfer_id,event_date,token,amount_atomic,payer,recipient,transaction_id,
    event_timestamp,synthetic,client_fingerprint,service_id
  FROM tempo.usage_movements WHERE exclusion_reason IS NULL AND amount_atomic>0
)
SELECT t.transfer_id,t.event_date,t.token,t.amount_atomic,t.payer,t.recipient,t.transaction_id,
  t.event_timestamp,t.synthetic,t.client_fingerprint,
  COALESCE(cm.client_key,CASE WHEN t.client_fingerprint IS NULL THEN 'missing' ELSE 'unknown' END) AS client_key,
  COALESCE(cm.client_name,CASE WHEN t.client_fingerprint IS NULL THEN 'Missing app identity' ELSE 'Unknown app' END) AS client_name,
  COALESCE(cm.client_status,CASE WHEN t.client_fingerprint IS NULL THEN 'missing' ELSE 'unknown' END) AS client_status,
  cm.client_source,cs.registry_digest AS client_registry_digest,
  COALESCE(m.service_key,'unknown') AS service_key,
  COALESCE(m.service_name,'Unknown service') AS service_name,
  COALESCE(m.attribution_status,'unknown') AS attribution_status,
  m.catalog_digest,'model-inferred' AS evidence_basis,'unverified-memo' AS confidence,
  'unverified' AS historical_validity,v.usd_basis,
  CASE WHEN v.decimals IS NOT NULL THEN
    t.amount_atomic * CAST(CASE v.decimals WHEN 0 THEN 1000000 WHEN 1 THEN 100000
      WHEN 2 THEN 10000 WHEN 3 THEN 1000 WHEN 4 THEN 100 WHEN 5 THEN 10 WHEN 6 THEN 1 END AS DECIMAL(38,0))
    ELSE NULL END AS usd_micro
FROM inputs t
CROSS JOIN raw.public_client_state cs
LEFT JOIN raw.public_client_map cm ON t.client_fingerprint=cm.client_fingerprint
LEFT JOIN raw.public_service_map m ON t.service_id=m.service_id
LEFT JOIN raw.public_valuations v ON t.token=v.token
WHERE t.payer<>t.recipient;
