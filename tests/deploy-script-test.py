"""Offline checks for the deployment script's credential and failure boundaries."""
import contextlib
import importlib.util
import io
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
