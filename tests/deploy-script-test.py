"""Offline checks for the deployment script's credential and failure boundaries."""
import contextlib
import importlib.util
import io
import json
import os
import shutil
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))

spec = importlib.util.spec_from_file_location('deploy', Path(__file__).resolve().parents[1] / 'scripts/deploy.py')
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class DeploymentTests(unittest.TestCase):
    def pipeline(self, check, fail_packaging=False, fail_dates=False, domains=('apps',)):
        """All process/network boundaries mocked: this cannot authenticate or upload."""
        calls = []
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            config = root / '.env.local'
            config.write_text('CICAPOS_USERNAME=offline@example.com\nCICAPOS_ALLOW_NO_AI=true\n')
            package = root / '.local/deploy-tools/node_modules/terser/package.json'
            package.parent.mkdir(parents=True)
            package.write_text('{"version":"5.51.4"}')
            (root / 'tests').mkdir()
            (root / 'tests/portal-offline.cjs').write_text('// Mocked subprocess fixture')
            def record(command, env, **kwargs):
                calls.append((command, dict(env), kwargs))
                if fail_dates and command[-1] == "tests/d365-ticket-dates.cjs":
                    raise RuntimeError("ticket date regression")
                if fail_packaging and command[-1] == 'scripts/prepare-flow.cjs':
                    raise RuntimeError('packaging budget rejected')
            with patch.object(deploy, 'ROOT', root), patch.object(deploy, 'CONFIG', config), \
                 patch.object(deploy.os, 'chdir'), patch.object(deploy, 'dotnet_path', return_value='/offline/dotnet'), \
                 patch.object(deploy.shutil, 'which', return_value='/offline/node'), \
                 patch.object(deploy, 'run', side_effect=record), \
                 patch.object(deploy.subprocess, 'run', return_value=SimpleNamespace(returncode=0)), \
                 patch.object(deploy.deploy_release, 'source_plan', return_value=({}, {}, {'domains': list(domains), 'rows': [{'domain': 'apps', 'path': 'solution/CICAPOS/src/WebResources/cicapos_d365ops.html'}]})), \
                 patch.object(deploy.deploy_release, 'deploy', side_effect=lambda root, before, candidate, plan, transport, **kwargs:
                     calls.append((['scoped-deploy', *plan['domains']], transport.env, kwargs))), \
                 patch.object(deploy, 'deployment_network') as network, \
                 contextlib.redirect_stdout(io.StringIO()):
                network.return_value.__enter__.return_value = {'OFFLINE_NETWORK_CONTEXT': 'mock'}
                if fail_packaging or fail_dates:
                    with self.assertRaisesRegex(RuntimeError, 'ticket date regression' if fail_dates else 'packaging budget rejected'):
                        deploy.execute(SimpleNamespace(check=check, network_check=False))
                else:
                    deploy.execute(SimpleNamespace(check=check, network_check=False))
                used_network = network.called
        return calls, used_network

    def test_check_pipeline_never_reaches_auth_or_network_and_tests_prepared_artifact(self):
        calls, network = self.pipeline(check=True)
        commands = [c for c, _, _ in calls]
        self.assertFalse(network)
        self.assertFalse(any('run' in c for c in commands))
        pack = next(i for i, c in enumerate(commands) if c[-1] == 'scripts/prepare-flow.cjs')
        self.assertEqual(commands[pack + 1][-1], 'tests/prepare-flow-test.cjs')
        tests = next(env for c, env, _ in calls if c[1:2] == ['test'])
        self.assertTrue(tests['CICAPOS_FLOW_HTML'].endswith('/.local/deploy/Flow.html'))

    def test_budget_failure_stops_before_build_auth_and_cloud_for_both_modes(self):
        for check in (True, False):
            calls, network = self.pipeline(check=check, fail_packaging=True)
            self.assertFalse(network)
            self.assertFalse(any(c[1:2] in (['build'], ['test'], ['run']) for c, _, _ in calls))

    def test_ticket_dates_runs_and_failure_stops_before_auth_or_writes(self):
        for check in (True, False):
            calls, _ = self.pipeline(check=check)
            commands = [c for c, _, _ in calls]
            dates = next(i for i, c in enumerate(commands) if c[-1] == "tests/d365-ticket-dates.cjs")
            portal = next(i for i, c in enumerate(commands) if c[-1].endswith('portal-offline.cjs'))
            prerequisites = next(i for i, c in enumerate(commands) if c[1:2] == ['-e'])
            self.assertLess(prerequisites, portal)
            self.assertLess(portal, dates)
            self.assertLess(dates, next(i for i, c in enumerate(commands) if c[-1] == "scripts/prepare-flow.cjs"))
            calls, network = self.pipeline(check=check, fail_dates=True)
            self.assertFalse(network)
            self.assertFalse(any(c[1:2] in (["build"], ["test"], ["run"]) for c, _, _ in calls))

    def test_node_tools_repairs_partial_install_and_verifies_loaded_versions(self):
        for code in (0, 1):
            calls = []
            with patch.object(deploy.subprocess, "run", return_value=SimpleNamespace(returncode=code)), \
                 patch.object(deploy.shutil, "which", return_value="/offline/npm"), \
                 patch.object(deploy.shutil, "rmtree"), \
                 patch.object(deploy, "run", side_effect=lambda c, e: calls.append(c)):
                deploy.ensure_node_tools("/offline/node", {})
            self.assertEqual(len(calls), 1 if code == 0 else 2)
            if code:
                self.assertIn("acorn@8.19.2", calls[0])
                self.assertIn("terser@5.51.4", calls[0])
                for dependency in ("liquidjs@10.21.1", "fast-xml-parser@4.5.3", "yaml@2.7.1"):
                    self.assertIn(dependency, calls[0])
                self.assertIn("--ignore-scripts", calls[0])
            self.assertEqual(calls[-1][1], "-e")
            self.assertEqual(json.loads(calls[-1][-1]), {
                "acorn": "8.19.2", "terser": "5.51.4", "liquidjs": "10.21.1",
                "fast-xml-parser": "4.5.3", "yaml": "2.7.1"})

    def test_real_node_tools_upgrade_preserves_link_targets(self):
        # Real ensure/probe/process/filesystem; the installer is an offline fixture,
        # so running these unit tests never requires npm cache or registry access.
        node = shutil.which("node")
        self.assertIsNotNone(node)
        which = shutil.which
        def old_packages(folder):
            for name, version in (("acorn", "8.19.2"), ("terser", "5.51.4")):
                package = folder / name
                package.mkdir(parents=True)
                (package / "package.json").write_text(json.dumps({"version": version}))
                (package / "index.js").write_text("module.exports = {};\n")
            (folder / "preserve-marker").write_text("old target must not be written")
        def snapshot(folder):
            return {str(p.relative_to(folder)): (p.read_bytes(), p.stat().st_mtime_ns)
                    for p in folder.rglob("*") if p.is_file()}
        for kind in ("valid-link", "dangling-link", "directory"):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as folder:
                base = Path(folder)
                root = base / "repo"
                tools = root / ".local/deploy-tools"
                tools.mkdir(parents=True)
                modules, target = tools / "node_modules", base / "old-target"
                if kind == "directory":
                    old_packages(modules)
                else:
                    if kind == "valid-link":
                        old_packages(target)
                    modules.symlink_to(target, target_is_directory=True)
                before = snapshot(target)
                installer = base / "offline-npm"
                installer.write_text("#!" + sys.executable + "\n" +
                    "import json,sys\nfrom pathlib import Path\n" +
                    "tools=Path(sys.argv[sys.argv.index('--prefix')+1])\n" +
                    "modules=tools/'node_modules'\nassert not modules.is_symlink()\n" +
                    "modules.mkdir(parents=True,exist_ok=True)\n" +
                    "for spec in sys.argv[1:]:\n" +
                    " if '@' in spec and not spec.startswith('--'):\n" +
                    "  name,version=spec.rsplit('@',1);p=modules/name;p.mkdir()\n" +
                    "  (p/'package.json').write_text(json.dumps({'version':version}))\n" +
                    "  (p/'index.js').write_text('module.exports = {};')\n" +
                    "(tools/'fixture-install.json').write_text(json.dumps(sys.argv[1:]))\n")
                installer.chmod(0o700)
                with patch.object(deploy, "ROOT", root), patch.object(deploy.shutil, "which",
                        side_effect=lambda name: str(installer) if name == "npm" else which(name)):
                    deploy.ensure_node_tools(node, deploy.test_environment(os.environ))
                self.assertFalse(modules.is_symlink())
                self.assertTrue(modules.is_dir())
                self.assertFalse((modules / "preserve-marker").exists())
                self.assertEqual(snapshot(target), before, "No link target file or mtime changed")
                if kind == "dangling-link":
                    self.assertFalse(target.exists(), "Do not create the dangling link target")
                installed = json.loads((tools / "fixture-install.json").read_text())
                self.assertIn("liquidjs@10.21.1", installed)
                self.assertIn("--ignore-scripts", installed)

    def test_normal_entry_selects_scoped_coordinator_after_checks(self):
        calls, network = self.pipeline(check=False)
        self.assertTrue(network)
        command, env, kwargs = calls[-1]
        self.assertEqual(command, ['scoped-deploy', 'apps'])
        self.assertEqual(env, {'OFFLINE_NETWORK_CONTEXT': 'mock'})
        self.assertEqual(kwargs, {'resume': None})

    def test_default_no_changes_never_builds_authenticates_or_enters_network(self):
        calls, network = self.pipeline(check=False, domains=())
        self.assertFalse(network)
        self.assertEqual([command for command, _, _ in calls], [['scoped-deploy']])

    def test_first_run_creates_private_template_and_stops_before_deployment(self):
        with tempfile.TemporaryDirectory() as folder:
            config = Path(folder) / '.env.local'
            with patch.object(deploy, 'CONFIG', config), patch.object(deploy, 'deployment_network') as network:
                with self.assertRaisesRegex(ValueError, '已创建 .env.local'):
                    deploy.execute(SimpleNamespace(check=False, network_check=False))
                self.assertEqual(config.read_text(), deploy.EXAMPLE.read_text())
                self.assertEqual(config.stat().st_mode & 0o777, 0o600)
                network.assert_not_called()

    def test_unit_tests_do_not_inherit_live_ai_credentials(self):
        original = {'NOVA_API_KEY': 'chat', 'NOVA_OCR_API_KEY': 'ocr',
                    'OPENAI_API_KEY': 'other', 'AWS_ACCESS_KEY_ID': 'aws',
                    'AwsSecretAccessKey': 'secret', 'AI_ALLOW_DEMO': 'true', 'PATH': '/bin'}
        self.assertEqual(deploy.test_environment(original), {'PATH': '/bin'})
        self.assertEqual(original['NOVA_API_KEY'], 'chat', 'Deployment credentials must remain intact')

    def test_credentials_are_literal_not_shell_commands(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'config'
            marker = Path(folder) / 'must-not-exist'
            literal = '$(touch ' + str(marker) + ') ; `echo secret`'
            path.write_text("NOVA_OCR_API_KEY='" + literal + "'\nNOVA_API_KEY=ak-test\n")
            self.assertEqual(deploy.read_config(path)['NOVA_OCR_API_KEY'], literal)
            self.assertFalse(marker.exists())
            path.write_text('rm -rf /\n')
            with self.assertRaises(ValueError):
                deploy.read_config(path)

    def test_missing_ai_keys_stop_deploy_unless_explicitly_disabled(self):
        account = {'CICAPOS_USERNAME': 'test@example.com'}
        with self.assertRaises(ValueError):
            deploy.validate(account)
        with self.assertRaises(ValueError):
            deploy.validate(dict(account, NOVA_API_KEY='test'))
        deploy.validate(dict(account, NOVA_API_KEY='chat', NOVA_OCR_API_KEY='ocr'))
        deploy.validate(dict(account, CICAPOS_ALLOW_NO_AI='true'))
        with self.assertRaises(ValueError):
            deploy.validate({'NOVA_API_KEY': 'chat', 'NOVA_OCR_API_KEY': 'ocr'})

    def test_concurrent_deployments_are_rejected_and_lock_is_released(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(deploy, 'ROOT', Path(folder)):
            with deploy.deployment_lock():
                with self.assertRaises(RuntimeError):
                    with deploy.deployment_lock():
                        self.fail('Concurrent deployment acquired the lock')
            with deploy.deployment_lock():
                pass

    def test_subprocess_failure_and_partial_publish_do_not_report_success(self):
        env = dict(deploy.os.environ, NOVA_API_KEY='fake-sensitive-key')
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            with self.assertRaises(RuntimeError):
                deploy.run([sys.executable, '-c', 'print("fake-sensitive-key"); raise SystemExit(7)'], env)
            with self.assertRaises(RuntimeError):
                deploy.run([sys.executable, '-c', 'print("Header update skipped: test")'], env, check_warnings=True)
        self.assertNotIn('fake-sensitive-key', output.getvalue())
        self.assertIn('[REDACTED]', output.getvalue())


if __name__ == '__main__':
    unittest.main()
