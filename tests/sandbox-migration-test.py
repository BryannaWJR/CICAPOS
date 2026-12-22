"""One-time coordinator simulations: no authentication and no real transport."""
import json
import base64
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import sandbox_migration as migration
import deploy_scope as scope


class FakeTransport:
    def __init__(self, fail=None, existing=False):
        self.events, self.writes = [], []
        self.fail, self.existing = fail, existing
        self.resume_candidate = False

    def export(self, folder):
        self.events.append('export')
        folder.mkdir(parents=True, exist_ok=True)
        (folder / 'web-files').mkdir(exist_ok=True)
        (folder / 'web-files/citf-portal.css').write_bytes(b'candidate-css')
        return folder

    def native(self, mode, *paths):
        self.events.append('native-' + mode)
        if self.fail == mode:
            raise RuntimeError('synthetic native failure')
        if mode == 'plan':
            paths[-1].mkdir()
            (paths[-1] / 'css').write_bytes(b'candidate-css')
            rows = [{'path': 'web-files/citf-portal.css', 'live_path': 'web-files/citf-portal.css',
                     'sha256': migration.CSS_HASH, 'changed': not self.resume_candidate}]
            scope.save(Path(str(paths[-1]) + '.json'), {'rows': rows})
            scope.save(Path(str(paths[-1]) + '.snapshot.json'), {'plan': {'rows': rows}})

    def prepare_flow(self, source, output):
        output.write_bytes(source.read_bytes())

    def upload(self, folder):
        self.events.append('upload-css'); self.writes.append('css')
        if self.fail == 'css':
            raise RuntimeError('ambiguous upload failure')

    def migration(self, mode, source, output):
        self.events.append('sdk-' + mode)
        if self.fail == mode:
            raise RuntimeError('synthetic SDK failure')
        if mode == 'prepare':
            scope.save(output, {'captured': True}); return
        if mode in ('dependency', 'backend', 'flow'):
            if mode != 'dependency' or not self.existing:
                self.writes.append(mode)
            self.existing = True
        if mode == 'observe':
            scope.save(output, {'flow': 'original-observed', 'backend': 'original-observed', 'dependency': 'missing-observed'}); return
        scope.save(output, {'state': 'verified', 'stage': mode})


class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.receipt = self.root / '.local/releases/verified.json'
        self.folder = self.root / 'frozen-run'
        self.candidate = {scope.FLOW: b'flow', migration.JS: b'companion', migration.CSS: b'candidate-css', migration.AI: b'ai'}
        self.before = {**self.candidate, scope.FLOW: b'old'}
        scope.save(self.receipt, {'schema': 'cicapos-release-v1', 'status': 'verified', 'environment': scope.ENVIRONMENT,
                   'site': scope.SITE, 'sourceSha256': scope.fingerprint(self.before), 'files': scope.encode(self.before)})
        self.original = self.receipt.read_bytes()
        self.assembly = self.root / 'candidate.dll'; self.assembly.write_bytes(b'candidate-assembly')
        runner = self.root / 'plugins/CICAPOS.Register/bin/Release/net8.0'
        runner.mkdir(parents=True); (runner / 'CICAPOS.Register.dll').write_bytes(b'frozen-runner')
        for key, value in [('SOURCE', scope.fingerprint(self.candidate)), ('CSS_HASH', scope.digest(b'candidate-css')),
                           ('BACKEND', scope.digest(b'candidate-assembly'))]:
            helper = patch.object(migration, key, value); helper.start(); self.addCleanup(helper.stop)
        helper = patch.object(migration, 'capture', return_value=(self.before, self.candidate))
        helper.start(); self.addCleanup(helper.stop)

    def prepared(self, transport):
        return migration.prepare(self.root, self.receipt, self.assembly, self.folder, transport)

    def test_missing_dependency_all_preflight_before_first_write_and_exact_order(self):
        t = FakeTransport(); token = self.prepared(t)
        self.assertEqual(t.writes, [])
        migration.apply(self.root, self.receipt, self.folder, token, t)
        self.assertEqual(t.writes, ['css', 'dependency', 'backend', 'flow'])
        first = t.events.index('upload-css')
        self.assertIn('sdk-prepare', t.events[:first]); self.assertIn('sdk-preflight', t.events[:first])
        self.assertLess(t.events.index('native-verify-proposed'), t.events.index('sdk-dependency'))
        marker = json.loads(self.receipt.read_bytes())
        self.assertEqual(marker['sourceSha256'], migration.SOURCE)
        self.assertEqual(marker['backendSha256'], migration.BACKEND)
        self.assertFalse((self.receipt.parent / 'pending.json').exists())

    def test_existing_correct_companion_never_written(self):
        t = FakeTransport(existing=True); token = self.prepared(t)
        migration.apply(self.root, self.receipt, self.folder, token, t)
        self.assertEqual(t.writes, ['css', 'backend', 'flow'])

    def test_preflight_failure_never_writes_or_advances_receipt(self):
        for fail in ('prepare', 'preflight', 'verify-live', 'verify-upload'):
            with self.subTest(fail=fail):
                t = FakeTransport(fail=fail)
                folder = self.root / ('bad-' + fail)
                with self.assertRaises(RuntimeError):
                    migration.prepare(self.root, self.receipt, self.assembly, folder, t)
                self.assertEqual(t.writes, []); self.assertEqual(self.receipt.read_bytes(), self.original)

    def test_each_failed_stage_preserves_receipt_and_exact_next_step_never_retries(self):
        for fail in ('css', 'dependency', 'backend', 'flow', 'verify'):
            with self.subTest(fail=fail):
                self.folder = self.root / ('fail-' + fail)
                t = FakeTransport(); token = self.prepared(t); t.fail = fail
                with self.assertRaises(RuntimeError):
                    migration.apply(self.root, self.receipt, self.folder, token, t)
                self.assertEqual(self.receipt.read_bytes(), self.original)
                report = json.loads((self.folder / 'report.json').read_bytes())
                self.assertEqual(report['stage'], fail); self.assertIn(fail, report['next'])
                old_writes = list(t.writes)
                with self.assertRaises(ValueError):
                    migration.apply(self.root, self.receipt, self.folder, token, t)
                self.assertEqual(t.writes, old_writes)
                (self.receipt.parent / 'pending.json').unlink()

    def test_frozen_bytes_or_runner_tamper_zero_writes(self):
        for name in ('companion.js', 'sdk-plan.json', 'native-site/css', 'sdk-runner/CICAPOS.Register.dll'):
            with self.subTest(name=name):
                self.folder = self.root / ('tamper-' + name.replace('/', '-'))
                t = FakeTransport(); token = self.prepared(t)
                (self.folder / name).write_bytes(b'changed')
                with self.assertRaises(ValueError):
                    migration.apply(self.root, self.receipt, self.folder, token, t)
                self.assertEqual(t.writes, []); self.assertEqual(self.receipt.read_bytes(), self.original)

    def test_ordinary_mode_keeps_companion_guard(self):
        path = migration.JS
        before = {path: b'old', path + '.webfile.yml': b'metadata'}
        with self.assertRaisesRegex(ValueError, 'Companion changes require a matching Flow publication'):
            scope.select(before, {**before, path: b'new'})

    def test_dependency_recovery_preserves_failed_run_and_does_not_reupload_css(self):
        old = self.root / 'dependency-failure'; self.folder = old
        transport = FakeTransport(); token = self.prepared(transport); transport.fail = 'dependency'
        with self.assertRaises(RuntimeError):
            migration.apply(self.root, self.receipt, old, token, transport)
        scope.save(old / 'failure-readback.json', {'flow': 'original-observed', 'backend': 'original-observed',
                                                'dependency': 'conflict-or-unconfirmed'})
        original = {name: (old / name).read_bytes() for name in ('attempt.json', 'report.json', 'seal.json')}
        with patch.object(migration, 'FAILED_SOURCE', migration.SOURCE), patch.object(migration, 'DEPENDENCY_FAILED_SEAL', token), patch.object(migration, 'DEPENDENCY_FAILED_PENDING',
                scope.digest((self.receipt.parent / 'pending.json').read_bytes())):
            transport = FakeTransport(); transport.resume_candidate = True
            fresh = self.root / 'dependency-recovery'
            token = migration.prepare(self.root, self.receipt, self.assembly, fresh, transport, resume_dependency=old)
            self.assertEqual(transport.writes, [])
            self.assertTrue(json.loads((fresh / 'sdk-input.json').read_bytes())['recoverEmptyDependency'])
            with self.assertRaises(ValueError):
                migration.apply(self.root, self.receipt, fresh, token, transport)
            migration.apply(self.root, self.receipt, fresh, token, transport, resume_dependency=old)
        self.assertEqual(transport.writes, ['dependency', 'backend', 'flow'])
        self.assertNotIn('upload-css', transport.events)
        self.assertEqual(original, {name: (old / name).read_bytes() for name in original})

    def failed_css(self):
        old = self.root / 'old-css-failure'; self.folder = old
        transport = FakeTransport(); token = self.prepared(transport); transport.fail = 'css'
        with self.assertRaises(RuntimeError):
            migration.apply(self.root, self.receipt, old, token, transport)
        for name, value in [('CSS_FAILED_SEAL', token),
                            ('CSS_FAILED_PENDING', scope.digest((self.receipt.parent / 'pending.json').read_bytes())),
                            ('CSS_FAILED_OBSERVATION', scope.digest((old / 'failure-readback.json').read_bytes()))]:
            helper = patch.object(migration, name, value); helper.start(); self.addCleanup(helper.stop)
        return old

    def test_resume_css_new_prepare_never_uploads_and_preserves_old_attempt(self):
        old = self.failed_css()
        original_old = {name: (old / name).read_bytes() for name in ('attempt.json', 'report.json', 'seal.json')}
        transport = FakeTransport(); transport.resume_candidate = True
        fresh = self.root / 'resumed'
        with patch.object(migration, 'css_rebind_check') as check:
            token = migration.prepare(self.root, self.receipt, self.assembly, fresh, transport, resume_css=old)
            self.assertEqual(transport.writes, [])
            self.assertGreaterEqual(check.call_count, 2)
            with self.assertRaises(ValueError):
                migration.apply(self.root, self.receipt, fresh, token, transport)
            migration.apply(self.root, self.receipt, fresh, token, transport, resume_css=old)
        self.assertEqual(transport.writes, ['dependency', 'backend', 'flow'])
        self.assertNotIn('upload-css', transport.events)
        self.assertEqual(original_old, {name: (old / name).read_bytes() for name in original_old})
        report = json.loads((fresh / 'report.json').read_bytes())
        self.assertEqual(report['resumedFrom']['pendingSha256'], migration.CSS_FAILED_PENDING)
        self.assertEqual(report['completed'], ['css', 'dependency', 'backend', 'flow', 'verify'])

    def test_default_prepare_rejects_pending_and_resume_rejects_changed_css_plan(self):
        old = self.failed_css()
        with self.assertRaises(ValueError):
            migration.prepare(self.root, self.receipt, self.assembly, self.root / 'ordinary', FakeTransport())
        with patch.object(migration, 'css_rebind_check'), self.assertRaisesRegex(ValueError, 'unchanged CSS'):
            migration.prepare(self.root, self.receipt, self.assembly, self.root / 'bad-resume', FakeTransport(), resume_css=old)

    def test_resume_pending_tamper_or_new_later_failure_stops_without_writes(self):
        old = self.failed_css(); transport = FakeTransport(); transport.resume_candidate = True
        fresh = self.root / 'resumed'
        with patch.object(migration, 'css_rebind_check'):
            token = migration.prepare(self.root, self.receipt, self.assembly, fresh, transport, resume_css=old)
            pending = self.receipt.parent / 'pending.json'; original = pending.read_bytes()
            pending.write_bytes(original + b' ')
            with self.assertRaises(ValueError):
                migration.apply(self.root, self.receipt, fresh, token, transport, resume_css=old)
            self.assertEqual(transport.writes, [])
            pending.write_bytes(original); transport.fail = 'backend'
            with self.assertRaises(RuntimeError):
                migration.apply(self.root, self.receipt, fresh, token, transport, resume_css=old)
            self.assertEqual(self.receipt.read_bytes(), self.original)
            self.assertEqual(transport.writes, ['dependency'])
            with self.assertRaises(ValueError):
                migration.prepare(self.root, self.receipt, self.assembly, self.root / 'later', FakeTransport(), resume_css=old)


class CssAttachmentProofTests(unittest.TestCase):
    """Real existing native verifier, synthetic PAC model 2 trees; no cloud."""
    def test_only_known_unique_css_rebind_is_accepted(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); site = root / 'live'; site.mkdir()
            css_id = 'a5100001-e2e1-4111-8111-6045bd591090'
            language = '54124646-8ab8-40d3-bb55-bcdf19b50545'
            page = '00000000-0000-4000-8000-000000000001'
            template = '00000000-0000-4000-8000-000000000002'
            publishing = '00000000-0000-4000-8000-000000000003'
            payload = b'candidate-css'
            def data(value): return json.dumps(value).encode()
            css_path = 'web-files/citf-portal.css.webfile.yml'
            row = {'adx_webfileid': css_id, 'objectid': css_id, 'objecttypecode': 'adx_webfile',
                   'annotationid': migration.CSS_OLD_ANNOTATION, 'adx_parentpageid': page,
                   'adx_partialurl': 'citf-portal.css', 'mimetype': 'text/css'}
            files = {'website.yml': data({'adx_websiteid': scope.SITE, 'adx_defaultlanguage': language}),
                     'websitelanguage.yml': data([{'adx_websitelanguageid': language}]),
                     'publishingstate.yml': data([{'adx_publishingstateid': publishing}]),
                     'page-templates/main.pagetemplate.yml': data({'adx_pagetemplateid': template}),
                     'web-pages/home/Home.webpage.yml': data({'adx_webpageid': page, 'adx_isroot': True,
                         'adx_partialurl': '/', 'adx_pagetemplateid': template, 'adx_publishingstateid': publishing}),
                     css_path: data(row), 'web-files/citf-portal.css': payload,
                     '.portalconfig/manifest.yml': b'{}'}
            snapshot = root / 'old.snapshot.json'
            scope.save(snapshot, {'proposedFiles': {name: base64.b64encode(value).decode() for name, value in files.items()}})
            current = {**files, css_path: data({**row, 'annotationid': migration.CSS_NEW_ANNOTATION})}
            tables = [('adx_website', scope.SITE), ('adx_websitelanguage', language), ('adx_publishingstate', publishing),
                      ('adx_pagetemplate', template), ('adx_webpage', page), ('adx_webfile', css_id), ('annotation', migration.CSS_NEW_ANNOTATION)]
            tracking = {table: [{'RecordId': identity, 'DisplayName': 'synthetic', 'CheckSum': 'a' * 64, 'IsDeleted': False}]
                        for table, identity in tables}
            current['.portalconfig/org1f690222.crm5.dynamics.com-manifest.yml'] = data(tracking)
            def write(values):
                for path in site.rglob('*'):
                    if path.is_file(): path.unlink()
                for name, value in values.items():
                    target = site / name; target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(value)
            with patch.object(migration, 'CSS_HASH', scope.digest(payload)):
                write(current); migration.css_rebind_check(snapshot, site)
                for name, values in [
                    ('other-field', {**current, css_path: data({**row, 'annotationid': migration.CSS_NEW_ANNOTATION, 'mimetype': 'text/plain'})}),
                    ('wrong-binding', {**current, css_path: data({**row, 'annotationid': migration.CSS_NEW_ANNOTATION, 'objectid': page})}),
                    ('unknown-guid', {**current, css_path: data({**row, 'annotationid': page})}),
                    ('old-guid', {**current, css_path: data(row)}),
                    ('payload', {**current, 'web-files/citf-portal.css': b'other'}),
                    ('other-file', {**current, 'unexpected.txt': b'drift'}),
                    ('duplicate', {**current, 'web-files/duplicate.webfile.yml': data({**row, 'annotationid': migration.CSS_NEW_ANNOTATION})})]:
                    with self.subTest(name=name):
                        write(values)
                        with self.assertRaises(ValueError): migration.css_rebind_check(snapshot, site)


if __name__ == '__main__':
    unittest.main()
