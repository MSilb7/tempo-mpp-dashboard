MODEL (name tempo.daily_spend, kind FULL);
SELECT event_date, token, role, tool,
  COALESCE(role_evidence_level, 'unknown') AS role_evidence_level,
  COALESCE(role_confidence, 'unknown') AS role_confidence,
  COALESCE(tool_evidence_level, 'unknown') AS tool_evidence_level,
  COALESCE(tool_confidence, 'unknown') AS tool_confidence,
  COUNT(*) AS payment_count, SUM(amount_atomic) AS amount_atomic,
  COUNT(DISTINCT transaction_id) AS transaction_count,
  COUNT(DISTINCT payer) AS payer_count, COUNT(DISTINCT recipient) AS recipient_count
FROM tempo.payment_facts
GROUP BY event_date, token, role, tool,
  COALESCE(role_evidence_level, 'unknown'), COALESCE(role_confidence, 'unknown'),
  COALESCE(tool_evidence_level, 'unknown'), COALESCE(tool_confidence, 'unknown');
