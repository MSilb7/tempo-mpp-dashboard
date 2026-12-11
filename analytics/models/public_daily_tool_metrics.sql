MODEL (name tempo.public_daily_tool_metrics, kind FULL,
 grain (event_date,token,service_key));
SELECT event_date,token,service_key,service_name,attribution_status,catalog_digest,
 evidence_basis,confidence,historical_validity,usd_basis,
 count(*) AS movements,sum(amount_atomic) AS amount_atomic,
 count(DISTINCT transaction_id) AS transactions,count(DISTINCT payer) AS payers,
 count(DISTINCT recipient) AS recipients,coalesce(sum(usd_micro),0) AS usd_micro,
 count(*) FILTER(WHERE usd_micro IS NULL) AS unvalued
FROM tempo.public_payment_facts
GROUP BY event_date,token,service_key,service_name,attribution_status,catalog_digest,
 evidence_basis,confidence,historical_validity,usd_basis;
