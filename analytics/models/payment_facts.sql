MODEL (
  name tempo.payment_facts,
  kind FULL,
  grain transfer_id,
  audits (unique_values(columns := (transfer_id)), not_null(columns := (transfer_id, role, tool)))
);
WITH active AS (
  SELECT a.* FROM raw.payment_assertions a
  WHERE NOT EXISTS (SELECT 1 FROM raw.payment_assertions n WHERE n.supersedes_id = a.assertion_id)
)
SELECT t.transfer_id, t.event_date, c.transaction_id, c.recipient, c.event_timestamp,
  c.block_number, c.log_index, t.payer, t.token, t.amount_atomic, t.synthetic,
  COALESCE(r.value, 'unknown') AS role, COALESCE(k.value, 'unknown') AS tool,
  r.assertion_id AS role_assertion_id, r.evidence_level AS role_evidence_level,
  r.confidence AS role_confidence, r.source AS role_source,
  k.assertion_id AS tool_assertion_id, k.evidence_level AS tool_evidence_level,
  k.confidence AS tool_confidence, k.source AS tool_source
FROM raw.transfers t
JOIN raw.payment_context c ON t.transfer_id = c.transfer_id
LEFT JOIN active r ON t.transfer_id = r.transfer_id AND r.attribute = 'role'
LEFT JOIN active k ON t.transfer_id = k.transfer_id AND k.attribute = 'tool';
