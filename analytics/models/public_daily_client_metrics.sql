MODEL (name tempo.public_daily_client_metrics, kind FULL,
 grain (event_date,token,client_key));
SELECT event_date,token,client_key,client_name,client_status,client_source,client_registry_digest,
 count(*) AS movements,count(DISTINCT transaction_id) AS transactions,
 count(DISTINCT payer) AS payers,count(DISTINCT service_key) FILTER(WHERE attribution_status='resolved') AS resolved_services,
 sum(amount_atomic) AS amount_atomic,coalesce(sum(usd_micro),0) AS usd_micro,
 count(*) FILTER(WHERE usd_micro IS NULL) AS unvalued,
 'model-inferred' AS evidence_basis,'unverified-memo' AS confidence,'unverified' AS historical_validity
FROM tempo.public_payment_facts
GROUP BY event_date,token,client_key,client_name,client_status,client_source,client_registry_digest;
