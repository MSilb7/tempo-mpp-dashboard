"""Shared narrow raw schema. Live receipt evidence is stored separately in snapshots."""


def create_raw(db):
    db.execute("""
        CREATE SCHEMA raw;
        CREATE TABLE raw.transfers (
          transfer_id VARCHAR PRIMARY KEY, event_date DATE NOT NULL,
          service_id VARCHAR NOT NULL, payer VARCHAR NOT NULL, token VARCHAR NOT NULL,
          amount_atomic DECIMAL(38,0) NOT NULL CHECK(amount_atomic > 0),
          synthetic BOOLEAN NOT NULL,
          client_fingerprint VARCHAR,
          interface_status VARCHAR NOT NULL DEFAULT 'absent');
        CREATE TABLE raw.service_labels (
          assertion_id VARCHAR PRIMARY KEY, service_id VARCHAR NOT NULL,
          category VARCHAR NOT NULL, valid_from DATE NOT NULL, valid_to DATE,
          recorded_at TIMESTAMPTZ NOT NULL, evidence_level VARCHAR NOT NULL, source VARCHAR NOT NULL);
        CREATE TABLE raw.label_changes (
          assertion_id VARCHAR PRIMARY KEY, payload VARCHAR NOT NULL,
          start_date DATE NOT NULL, end_date DATE NOT NULL,
          status VARCHAR NOT NULL CHECK(status IN ('pending','applied')), publication_id VARCHAR);
        CREATE TABLE raw.calendar (event_date DATE PRIMARY KEY);
    """)

    from analytics.attribution import ensure_schema
    ensure_schema(db)


def ensure_usage(db):
    """Unfiltered discovery and receipt observations, including targeted comparisons."""
    db.execute("""
      CREATE TABLE IF NOT EXISTS raw.usage_mode (synthetic BOOLEAN NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.usage_sources (
        manifest_id VARCHAR PRIMARY KEY, revision VARCHAR NOT NULL, synthetic BOOLEAN NOT NULL);
      CREATE TABLE IF NOT EXISTS raw.usage_windows (
        manifest_id VARCHAR, from_block BIGINT, to_block BIGINT NOT NULL,
        start_utc TIMESTAMPTZ NOT NULL, end_utc TIMESTAMPTZ NOT NULL,
        scope VARCHAR NOT NULL, queried BOOLEAN NOT NULL, observed_at TIMESTAMPTZ NOT NULL,
        version_review VARCHAR NOT NULL, PRIMARY KEY(manifest_id,from_block));
      CREATE TABLE IF NOT EXISTS raw.usage_candidates (
        manifest_id VARCHAR, tx VARCHAR, from_block BIGINT NOT NULL, evidence VARCHAR NOT NULL,
        PRIMARY KEY(manifest_id,tx));
      CREATE TABLE IF NOT EXISTS raw.usage_receipts (
        manifest_id VARCHAR, tx VARCHAR, origin VARCHAR NOT NULL, snapshot_id VARCHAR NOT NULL,
        acquired_at TIMESTAMPTZ NOT NULL, record VARCHAR NOT NULL, PRIMARY KEY(manifest_id,tx));
      CREATE TABLE IF NOT EXISTS raw.usage_blocks (
        manifest_id VARCHAR, height VARCHAR, record VARCHAR NOT NULL, PRIMARY KEY(manifest_id,height));
      CREATE TABLE IF NOT EXISTS raw.usage_movements (
        manifest_id VARCHAR, transfer_id VARCHAR, tx VARCHAR NOT NULL, record VARCHAR NOT NULL,
        PRIMARY KEY(manifest_id,transfer_id));
    """)
