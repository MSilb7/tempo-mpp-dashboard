MODEL (name tempo.public_daily_client_server_metrics, kind FULL,
 grain (event_date,token,client_key,service_key));
SELECT event_date,token,client_key,service_key,
 count(*) AS movements,count(DISTINCT transaction_id) AS transactions,
 count(DISTINCT payer) AS payers,sum(amount_atomic) AS amount_atomic,
 coalesce(sum(usd_micro),0) AS usd_micro,count(*) FILTER(WHERE usd_micro IS NULL) AS unvalued,
 count(DISTINCT client_fingerprint) AS client_fingerprints,
 'model-inferred' AS evidence_basis,'unverified-memo' AS confidence
FROM tempo.public_payment_facts
GROUP BY event_date,token,client_key,service_key;
