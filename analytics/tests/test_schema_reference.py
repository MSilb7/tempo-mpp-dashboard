import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from analytics.schema_reference import ROOT, check_reference, main, render_reference


class SchemaReferenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reference = render_reference()

    def test_real_initializers_and_model_lineage(self):
        for table in ('transfers', 'payment_assertions', 'funding_allocations', 'acquisition_manifests'):
            self.assertIn(f'### `raw.{table}`', self.reference)
        for table in ('daily.daily_plans', 'hourly.hours', 'hourly.consumed', 'cursor.cursor',
                      'cursor.completed_hours', 'history.history_scope',
                      'history.manifests', 'history.facts', 'history.fact_sources'):
            self.assertIn(f'### `{table}`', self.reference)
        self.assertEqual(self.reference.count('### `checkpoint.'), 3)
        self.assertEqual(self.reference.count('### `tempo.'), len(list((ROOT / 'analytics/models').rglob('*.sql'))))
        self.assertIn('| `amount_atomic` | `DECIMAL(38,0)` | no |', self.reference)
        self.assertIn('| `snapshot_id` | `VARCHAR` | no | 1 |', self.reference)
        self.assertIn('| `transfer_id` | `VARCHAR` | no | 2 |', self.reference)
        self.assertIn('Kind: `INCREMENTAL_BY_TIME_RANGE`', self.reference)
        self.assertIn('Dependencies: `raw.payment_assertions`, `raw.payment_context`, `raw.transfers`.', self.reference)
        self.assertIn('```mermaid\nflowchart LR', self.reference)
        self.assertIn('`funding_evidence_level`', self.reference)
        self.assertIn('`funding_confidence`', self.reference)
        self.assertIn('CHECK((amount_atomic > 0))', self.reference)
        self.assertIn('UNIQUE(supersedes_id)', self.reference)
        self.assertIn('CHECK((singleton = 1))', self.reference)
        self.assertIn("CHECK((status IN ('pending', 'applied')))", self.reference)
        self.assertIn('CREATE TABLE batches', self.reference)

    def test_deterministic_and_ignores_runtime_configuration(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory) / 'must-not-be-read-or-created'
            with patch.dict(os.environ, {
                'HOME': str(home), 'TEMPO_ANALYTICS_DIR': str(home),
                'TEMPO_BACKEND': 'motherduck', 'TEMPO_ENABLE_REMOTE': '1',
                'motherduck_token': 'synthetic-test-token',
                'TEMPO_MOTHERDUCK_DATABASE': 'invalid;must_not_connect',
                'SQLMESH_HOME': str(home),
            }):
                self.assertEqual(render_reference(), self.reference)
            self.assertFalse(home.exists())
            self.assertNotIn('synthetic-test-token', self.reference)
            self.assertNotIn(str(home), self.reference)

    def test_stale_check_fails_and_write_repairs(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'schema.md'
            with patch('analytics.schema_reference.render_reference', return_value=self.reference):
                self.assertEqual(main(['--check', '--output', str(output)]), 1)
                self.assertEqual(main(['--write', '--output', str(output)]), 0)
                self.assertEqual(main(['--check', '--output', str(output)]), 0)
                output.write_text(output.read_text().replace('DECIMAL(38,0)', 'DOUBLE'))
                self.assertFalse(check_reference(output, self.reference))
                self.assertEqual(main(['--check', '--output', str(output)]), 1)
                self.assertEqual(main(['--write', '--output', str(output)]), 0)
                self.assertEqual(main(['--check', '--output', str(output)]), 0)

    def test_literal_table_declarations_are_documented(self):
        # Catch a new store even if its author forgot to register its initializer.
        # Only conventional literal project DDL is covered, not dynamic SQL.
        ddl = re.compile(r'\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([\w.]+)\s*\(', re.I)
        tables = set(re.findall(r'^### `([\w.]+)`$', self.reference, re.M))
        sqlite_names = {name.split('.', 1)[1] for name in tables
                        if not name.startswith(('raw.', 'tempo.'))}
        for path in (ROOT / 'analytics').rglob('*.py'):
            if 'tests' in path.relative_to(ROOT).parts:
                continue
            for name in ddl.findall(path.read_text()):
                with self.subTest(source=path.name, table=name):
                    self.assertIn(name, tables if '.' in name else sqlite_names,
                                  'Register the schema initializer in analytics.schema_reference')

    def test_initializer_and_model_inventory_changes_are_derived(self):
        # Run a copied implementation, changing its real DDL/model inputs rather
        # than mocking introspection results or depending on docs inside Docker.
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / 'analytics'
            shutil.copytree(ROOT / 'analytics', target,
                            ignore=shutil.ignore_patterns('__pycache__', '*.pyc', 'tests'))
            (root / 'data').mkdir()
            shutil.copyfile(ROOT / 'data/client-registry.json', root / 'data/client-registry.json')
            schema = target / 'schema.py'
            schema.write_text(schema.read_text().replace(
                'CREATE SCHEMA raw;',
                'CREATE SCHEMA raw; CREATE TABLE raw.added_fixture (id BIGINT PRIMARY KEY);').replace(
                'CREATE TABLE raw.calendar (event_date DATE PRIMARY KEY);',
                'CREATE TABLE raw.calendar (event_date DATE PRIMARY KEY, schema_probe BOOLEAN UNIQUE);').replace(
                'CHECK(amount_atomic > 0)', 'CHECK(amount_atomic > 7)'))
            ingestion = target / 'ingestion.py'
            ingestion.write_text(ingestion.read_text().replace(
                'anchor TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL);',
                'anchor TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL, checkpoint_probe TEXT CHECK(checkpoint_probe IS NOT NULL));'))
            (target / 'models/nested').mkdir()
            (target / 'models/nested/added_fixture.sql').write_text(
                'MODEL (name tempo.added_fixture, kind FULL, grain transfer_id);\n'
                'SELECT transfer_id, CAST(1 AS SMALLINT) AS model_probe FROM tempo.enriched_transfers;\n')
            (target / 'models/rolling_7d.sql').unlink()
            output = root / 'schema.md'
            result = subprocess.run([sys.executable, '-m', 'analytics.schema_reference', '--write', '--output', str(output)],
                                    cwd=root, env={**os.environ, 'PYTHONPATH': str(root)},
                                    text=True, capture_output=True, timeout=120)
            self.assertEqual(result.returncode, 0, result.stderr)
            changed = output.read_text()
            self.assertNotEqual(changed, self.reference)
            self.assertIn('### `raw.added_fixture`', changed)
            self.assertIn('| `schema_probe` | `BOOLEAN` |', changed)
            self.assertIn('CHECK((amount_atomic > 7))', changed)
            self.assertNotIn('CHECK((amount_atomic > 0))', changed)
            self.assertIn('UNIQUE(schema_probe)', changed)
            self.assertIn('CHECK(checkpoint_probe IS NOT NULL)', changed)
            self.assertIn('| `checkpoint_probe` | `TEXT` |', changed)
            self.assertIn('### `tempo.added_fixture`', changed)
            self.assertIn('../analytics/models/nested/added_fixture.sql', changed)
            self.assertIn('| `model_probe` | `SMALLINT` |', changed)
            self.assertIn('Dependencies: `tempo.enriched_transfers`.', changed)
            self.assertNotIn('tempo.rolling_7d', changed)

    def test_missing_model_dependency_is_a_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            models = Path(directory)
            (models / 'bad.sql').write_text(
                'MODEL (name tempo.invalid, kind FULL); SELECT id FROM raw.missing;')
            with self.assertRaisesRegex(RuntimeError, 'Unresolved or cyclic SQLMesh dependencies'):
                render_reference(models)


if __name__ == '__main__':
    unittest.main()
