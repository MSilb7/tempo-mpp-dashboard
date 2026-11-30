MODEL (name tempo.allocated_spend, kind FULL);
SELECT a.*, COALESCE(p.role,'unknown') AS role, COALESCE(p.tool,'unknown') AS tool,
  COALESCE(p.role_evidence_level,'unknown') AS role_evidence_level,
  COALESCE(p.role_confidence,'unknown') AS role_confidence,
  COALESCE(p.tool_evidence_level,'unknown') AS tool_evidence_level,
  COALESCE(p.tool_confidence,'unknown') AS tool_confidence
FROM raw.funding_allocations a
LEFT JOIN tempo.payment_facts p ON a.transfer_id=p.transfer_id;
