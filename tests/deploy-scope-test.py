"""Offline release tests: fake transports never authenticate or access a service."""
import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import deploy_scope as scope
import deploy_release as release


class FakeTransport:
    def __init__(self, fail=None):
        self.calls, self.fail, self.writes = [], fail, []

    def native(self, mode, *paths):
        self.calls.append(('native', mode))
        if mode == 'plan':
            paths[-1].mkdir()
            info = {'rows': [{'changed': True}]}
            plan_bytes = json.dumps(info).encode()
            Path(str(paths[-1]) + '.json').write_bytes(plan_bytes)
            source = paths[0].read_bytes()
            snapshot = {'schema': 'cicapos-native-snapshot-v1', 'inputSha256': scope.digest(source),
                        'sourceSha256': json.loads(source)['plan']['sourceSha256'], 'planSha256': scope.digest(plan_bytes),
                        'plan': info, 'liveFiles': {}, 'proposedFiles': {}}
            Path(str(paths[-1]) + '.snapshot.json').write_text(json.dumps(snapshot))
        if self.fail == 'native-conflict' and mode == 'plan':
            raise RuntimeError('conflict')

    def prepare_flow(self, source, output):
        output.write_bytes(source.read_bytes())

    def export(self, folder):
        self.calls.append(('export', folder.name))
        folder.mkdir(parents=True)
        return folder

    def upload(self, site):
        self.writes.append('native')
        if self.fail == 'publish':
            raise RuntimeError('publish failed')

    def sdk(self, mode, input, output):
        self.calls.append(('sdk', mode))
        if mode == 'prepare':
            if 'app' in json.loads(input.read_bytes())['domains']:
                raise RuntimeError('APP_MEMBER_PUBLICATION_VERSION_BINDING_UNPROVEN')
            output.write_bytes(input.read_bytes())
        if self.fail == 'sdk-drift' and mode == 'preflight':
            raise RuntimeError('drift')
        if mode == 'apply':
            self.writes.append('sdk')
            domains = json.loads(input.read_bytes())['domains']
            output.write_text(json.dumps({'state': 'verified', 'completed': [d for d in domains if d != 'native']}))


class ScopeTests(unittest.TestCase):
    def test_scope_selection_including_already_pushed_changes(self):
        base = {scope.FLOW: b'old flow', scope.APPS: b'old apps',
                scope.PORTAL + 'sitesetting.yml': b'old settings', 'plugins/CICAPOS.Plugins/Rules.cs': b'old code', scope.SITEMAP: b'old sitemap'}
        for domains, paths in (([], []), (['flow'], [scope.FLOW]), (['native'], [scope.PORTAL + 'sitesetting.yml']),
                               (['apps'], [scope.APPS]), (['backend'], ['plugins/CICAPOS.Plugins/Rules.cs']),
                               (['native', 'flow', 'apps', 'backend'], [p for p in base if p != scope.SITEMAP])):
            candidate = dict(base)
            for p in paths:
                candidate[p] += b' changed'
            self.assertEqual(scope.select(base, candidate)['domains'], domains)
            # Neither HEAD nor origin/main is read by the selector.
            with patch.object(scope, 'git', side_effect=AssertionError('Git ref is not a deployment receipt')):
                self.assertEqual(scope.select(base, candidate)['domains'], domains)

    def test_companion_requires_matching_flow_and_native_metadata_is_not_rewritten(self):
        asset = scope.PORTAL + 'web-files/citf-field-checks.js'
        metadata = asset + '.webfile.yml'
        base = {asset: b'old', metadata: b'same metadata', scope.FLOW: b'old flow'}
        candidate=dict(base);candidate[metadata]+=b'changed'
        with self.assertRaisesRegex(ValueError,'companion updates are unsupported'):
            scope.select(base,candidate)
        candidate=dict(base);candidate[asset]=b'new script'
        with self.assertRaisesRegex(ValueError,'require a matching Flow'):
            scope.select(base,candidate)
        candidate[scope.FLOW]=b'<script src="/citf-field-checks.js?v='+scope.digest(candidate[asset]).encode()+b'"></script>'
        self.assertEqual(scope.select(base,candidate)['domains'],['companion','flow'])
        same=dict(candidate);same[scope.FLOW]+=b'<p>UI change</p>'
        self.assertEqual(scope.select(candidate,same)['domains'],['companion','flow'])
        candidate[asset]+=b'drift'
        with self.assertRaisesRegex(ValueError,'source pin or size mismatch'):
            scope.select(base,candidate)

    def test_unknown_deletion_and_schema_fail_before_transport(self):
        for path in ('solution/CICAPOS/src/Entities/new/Entity.xml', scope.PORTAL + 'unknown.yml',
                     'plugins/CICAPOS.Register/AiAssistSetup.cs', 'plugins/CICAPOS.Register/PortalSetup.cs', scope.SITEMAP, scope.PORTAL + '.portalconfig/manifest.yml', 'unknown.bin'):
            with self.assertRaisesRegex(ValueError, path):
                scope.select({}, {path: b'unknown'})
        with self.assertRaises(ValueError):
            scope.select({scope.APPS: b'old'}, {})

    def test_baseline_hash_and_environment_are_bound(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'receipt.json'
            files = {scope.APPS: b'old'}
            receipt = {'schema': 'cicapos-release-v1', 'status': 'verified', 'environment': scope.ENVIRONMENT,
                       'site': scope.SITE, 'files': scope.encode(files), 'sourceSha256': scope.fingerprint(files)}
            scope.save(path, receipt)
            self.assertEqual(scope.load_baseline(path), files)
            receipt['environment'] = 'https://other.crm.dynamics.com'
            scope.save(path, receipt)
            with self.assertRaises(ValueError):
                scope.load_baseline(path)

    def test_verified_receipt_cannot_be_overridden_by_pushed_flow_revision(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            base = {scope.FLOW: b'previously verified flow', scope.APPS: b'previous apps'}
            candidate = dict(base, **{scope.FLOW: b'pushed but not released flow', scope.APPS: b'changed apps'})
            marker = root / '.local/releases/verified.json'
            scope.save(marker, {'schema': 'cicapos-release-v1', 'status': 'verified', 'environment': scope.ENVIRONMENT,
                       'site': scope.SITE, 'files': scope.encode(base), 'sourceSha256': scope.fingerprint(base)})
            original = marker.read_bytes()
            with patch.object(scope, 'snapshot', return_value=candidate) as capture:
                with self.assertRaisesRegex(ValueError, 'cannot override'):
                    release.source_plan(root, 'pushed-head')
                capture.assert_not_called()
                before, current, plan = release.source_plan(root)
                self.assertEqual(plan['domains'], ['flow', 'apps'])
                self.assertEqual(before[scope.FLOW], base[scope.FLOW])
            self.assertEqual(marker.read_bytes(), original)

    def pipeline(self, domains, failure=None):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            base = {scope.FLOW: b'base', scope.APPS: b'base', scope.PORTAL + 'sitesetting.yml': b'base',
                    'plugins/CICAPOS.Plugins/Rules.cs': b'base', scope.SITEMAP: b'base'}
            candidate = dict(base)
            paths = {'flow': scope.FLOW, 'apps': scope.APPS, 'native': scope.PORTAL + 'sitesetting.yml',
                     'backend': 'plugins/CICAPOS.Plugins/Rules.cs', 'app': scope.SITEMAP}
            for domain in domains:
                candidate[paths[domain]] = b'candidate'
            assembly = root / 'plugins/CICAPOS.Plugins/bin/Release/net462/CICAPOS.Plugins.dll'
            assembly.parent.mkdir(parents=True)
            assembly.write_bytes(b'fake assembly')
            plan = scope.select(base, candidate)
            transport = FakeTransport(failure)
            with patch.object(scope, 'snapshot', return_value=candidate), contextlib.redirect_stdout(io.StringIO()):
                if failure:
                    with self.assertRaises(RuntimeError):
                        release.deploy(root, base, candidate, plan, transport)
                    self.assertFalse((root / '.local/releases/verified.json').exists())
                    pending = root / '.local/releases/pending.json'
                    if failure == 'publish':
                        self.assertTrue(pending.exists())
                        self.assertIn(('export', 'failure-readback'), transport.calls)
                        writes = list(transport.writes)
                        with self.assertRaisesRegex(RuntimeError, 'incomplete'):
                            release.deploy(root, base, candidate, plan, transport)
                        self.assertEqual(transport.writes, writes)
                    else:
                        self.assertEqual(transport.writes, [])
                else:
                    release.deploy(root, base, candidate, plan, transport)
                    if domains:
                        self.assertEqual(scope.load_baseline(root / '.local/releases/verified.json'), candidate)
                    previous = list(transport.calls)
                    release.deploy(root, candidate, candidate, scope.select(candidate, candidate), transport)
                    self.assertEqual(transport.calls, previous, 'Second run must be idempotent without authentication')
            return transport

    def test_no_change_portal_apps_mixed_backend(self):
        for domains in ([], ['native'], ['flow'], ['apps'], ['backend'], ['native', 'flow', 'apps', 'backend']):
            with self.subTest(domains=domains):
                transport = self.pipeline(domains)
                if domains == ['apps'] or domains == ['backend']:
                    self.assertFalse(any(c[0] == 'export' for c in transport.calls))
                if domains == ['native']:
                    self.assertFalse(any(c[0] == 'sdk' for c in transport.calls))

    def test_global_preflight_zero_writes_and_failure_requires_explicit_fresh_run(self):
        self.pipeline(['native', 'apps'], 'native-conflict')
        self.pipeline(['native', 'apps'], 'sdk-drift')
        self.pipeline(['native', 'apps'], 'publish')
        with self.assertRaisesRegex(ValueError, 'parent App CAS'):
            scope.select({scope.SITEMAP: b'old'}, {scope.SITEMAP: b'new'})

    def test_native_plan_and_upload_are_bound_to_one_frozen_snapshot(self):
        repo = Path(__file__).resolve().parents[1]
        guid = '00000000-0000-4000-8000-000000000001'
        def data(value):
            return json.dumps(value).encode()
        live = {'website.yml': data({'adx_websiteid': scope.SITE, 'adx_defaultlanguage': '54124646-8ab8-40d3-bb55-bcdf19b50545'}),
                'websitelanguage.yml': data([{'adx_websitelanguageid': '54124646-8ab8-40d3-bb55-bcdf19b50545'}]),
                'sitesetting.yml': data([{'adx_sitesettingid': guid, 'adx_name': 'Synthetic/Scope', 'adx_value': 'before'}]),
                '.portalconfig/manifest.yml': b'{}'}
        tracking = {}
        for table, identity in (('adx_website', scope.SITE), ('adx_websitelanguage', '54124646-8ab8-40d3-bb55-bcdf19b50545'), ('adx_sitesetting', guid)):
            tracking[table] = [{'RecordId': identity, 'DisplayName': 'synthetic', 'CheckSum': 'a' * 64, 'IsDeleted': False}]
        live['.portalconfig/org1f690222.crm5.dynamics.com-manifest.yml'] = data(tracking)
        changed = data([{'adx_sitesettingid': guid, 'adx_name': 'Synthetic/Scope', 'adx_value': 'after'}])

        class NativeTransport(FakeTransport):
            def __init__(self, mutation):
                super().__init__()
                self.mutation, self.remote, self.stage = mutation, dict(live), None

            def native(self, mode, *paths):
                self.calls.append(('native', mode))
                command = ['node', str(repo / 'scripts/native-plan.cjs'), mode, *map(str, paths)]
                result = subprocess.run(command, cwd=repo, capture_output=True, text=True)
                if result.returncode:
                    raise RuntimeError(result.stderr.strip())
                if mode == 'plan':
                    self.stage = paths[-1]

            def export(self, folder):
                self.calls.append(('export', folder.name))
                for name, value in self.remote.items():
                    target = folder / name
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(value)
                return folder

            def sdk(self, mode, input, output):
                super().sdk(mode, input, output)
                if mode == 'preflight' and self.mutation in ('tree-preflight', 'both-preflight'):
                    (self.stage / 'sitesetting.yml').write_bytes(live['sitesetting.yml'])
                if mode == 'preflight' and self.mutation in ('plan-preflight', 'both-preflight'):
                    Path(str(self.stage) + '.json').write_text('{"rows":[]}')
                if mode == 'preflight' and self.mutation == 'snapshot-preflight':
                    Path(str(self.stage) + '.snapshot.json').write_text('{}')

            def upload(self, site):
                self.writes.append('native')
                if self.mutation == 'upload-before-read':
                    (site / 'sitesetting.yml').write_bytes(live['sitesetting.yml'])
                self.remote = {str(p.relative_to(site)): p.read_bytes() for p in site.rglob('*') if p.is_file()}
                if self.mutation == 'upload-after-read':
                    (site / 'sitesetting.yml').write_bytes(live['sitesetting.yml'])

        for mutation in (None, 'tree-preflight', 'plan-preflight', 'both-preflight', 'snapshot-preflight', 'upload-before-read', 'upload-after-read'):
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                before = {scope.PORTAL + name: value for name, value in live.items()}
                before[scope.APPS] = b'old apps'
                candidate = dict(before)
                candidate[scope.PORTAL + 'sitesetting.yml'] = changed
                candidate[scope.APPS] = b'new apps'
                plan = scope.select(before, candidate)
                transport = NativeTransport(mutation)
                with patch.object(scope, 'snapshot', return_value=candidate), contextlib.redirect_stdout(io.StringIO()):
                    if mutation:
                        with self.assertRaises(RuntimeError):
                            release.deploy(root, before, candidate, plan, transport)
                        self.assertFalse((root / '.local/releases/verified.json').exists())
                        if 'preflight' in mutation:
                            self.assertEqual(transport.writes, [])
                        else:
                            self.assertEqual(transport.writes, ['native'])
                            pending = json.loads((root / '.local/releases/pending.json').read_bytes())
                            expected = 'candidate-observed' if mutation == 'upload-after-read' else 'unconfirmed; inspect fresh export before resuming'
                            self.assertEqual(pending['nativeFailureReadback'], expected)
                    else:
                        release.deploy(root, before, candidate, plan, transport)
                        self.assertTrue((root / '.local/releases/verified.json').exists())


class RenderedFlowBaselineTests(unittest.TestCase):
    def test_verified_rendered_bytes_survive_packer_change_and_reject_tampering(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            folder = root / '.local/releases/prior'; folder.mkdir(parents=True)
            artifact = folder / 'verified-flow-rendered.html'; artifact.write_bytes(b'actual deployed compact bytes')
            before = {scope.FLOW: b'original source'}
            receipt = {'renderedFlow': {'path': str(artifact), 'sha256': scope.digest(artifact.read_bytes()),
                                       'sourceFlowSha256': scope.digest(before[scope.FLOW])}}
            scope.save(root / '.local/releases/verified.json', receipt)
            self.assertEqual(release.verified_flow_copy(root, before), b'actual deployed compact bytes')
            with self.assertRaises(ValueError):
                release.verified_flow_copy(root, {scope.FLOW: b'other source'})
            artifact.write_bytes(b'tampered')
            with self.assertRaises(ValueError):
                release.verified_flow_copy(root, before)


if __name__ == '__main__':
    unittest.main()
