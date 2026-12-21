#!/usr/bin/env python3
"""One-command deploy for the existing CICAPOS environment. Never sources .env as shell code."""
import argparse
from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
from deploy_network import deployment_network
import deploy_release
import deploy_scope

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / '.env.local'
EXAMPLE = ROOT / '.env.deploy.example'

SECRET_KEYS = ('NOVA_API_KEY', 'NOVA_OCR_API_KEY', 'NOVA_OCR_KEY')


def read_config(path):
    values = {}
    for number, line in enumerate(path.read_text().splitlines(), 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        match = re.fullmatch(r'(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=(.*)', line)
        if not match:
            raise ValueError(f'配置第 {number} 行格式错误，需要 KEY=value（不要写 shell 命令）')
        key, value = match.groups()
        value = value.strip()
        if value.startswith(('"', "'")):
            if len(value) < 2 or value[-1] != value[0]:
                raise ValueError(f'配置第 {number} 行引号未闭合')
            value = value[1:-1]
        values[key] = value
    return values


def validate(env, *, require_ai=True):
    if not env.get('CICAPOS_USERNAME', '').strip():
        raise ValueError('请填写 CICAPOS_USERNAME（具有部署权限的 Microsoft 工作账号）')
    if require_ai and env.get('CICAPOS_ALLOW_NO_AI', 'false').lower() != 'true':
        if not env.get('NOVA_API_KEY') or not env.get('NOVA_OCR_API_KEY'):
            raise ValueError('请填写两个 NOVA Key；有意不配置 AI 时设置 CICAPOS_ALLOW_NO_AI=true')


def test_environment(env):
    # Unit tests choose demo/fake providers; deployment keys must not enable live calls.
    prefixes = ('NOVA_', 'OPENAI_', 'DEEPSEEK_', 'AWS_', 'BEDROCK_')
    aliases = {'AI_ALLOW_DEMO', 'BedrockRegion', 'BedrockModelId',
               'AwsAccessKeyId', 'AwsSecretAccessKey', 'AwsSessionToken'}
    return {key: value for key, value in env.items()
            if not key.startswith(prefixes) and key not in aliases}


def run(command, env, *, check_warnings=False):
    secrets = [env[key] for key in SECRET_KEYS if env.get(key)]
    with subprocess.Popen(command, cwd=ROOT, env=env, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True, errors='replace', start_new_session=True) as proc:
        try:
            return monitor(proc, secrets, check_warnings)
        except BaseException:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGTERM)
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid, signal.SIGKILL)
                    proc.wait()
            raise


def monitor(proc, secrets, check_warnings):
    warnings = False
    for line in proc.stdout:
        if check_warnings and re.search(r'(?i)(publish warning|update skipped|skip WR upload|CSS annotation not found)', line):
            warnings = True
        for secret in sorted(secrets, key=len, reverse=True):
            line = line.replace(secret, '[REDACTED]')
        print(line, end='', flush=True)
    code = proc.wait()
    if code:
        raise RuntimeError('步骤失败，后续步骤已停止（退出码 ' + str(code) + '）')
    if warnings:
        raise RuntimeError('部署有跳过或发布失败；可能已部分更新，请检查上方日志，修复后重试')


def dotnet_path(env):
    candidates = [shutil.which('dotnet'),
                  str(Path.home() / '.dotnet/dotnet'), str(ROOT / '.local/dotnet/dotnet')]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            result = subprocess.run([candidate, '--list-sdks'], capture_output=True, text=True)
            if result.returncode == 0 and any(line.startswith('8.') for line in result.stdout.splitlines()):
                return candidate
    folder = ROOT / '.local/dotnet'
    folder.mkdir(parents=True, exist_ok=True)
    installer = folder / 'dotnet-install.sh'
    print('首次运行：从 Microsoft 下载 .NET 8 SDK 到 .local/dotnet …', flush=True)
    if not shutil.which('curl'):
        raise ValueError('自动安装 .NET 8 需要 curl，请安装 curl 或手动安装 SDK')
    run(['curl', '--fail', '--silent', '--show-error', '--location',
         'https://dot.net/v1/dotnet-install.sh', '--output', str(installer)], env)
    run(['bash', str(installer), '--channel', '8.0', '--install-dir', str(folder), '--no-path'], env)
    return str(folder / 'dotnet')


def ensure_node_tools(node, env):
    tools = ROOT / '.local/deploy-tools'
    # One pinned tool tree for packaging, Liquid/native-contract tests and bundles.
    expected = {'acorn': '8.19.2', 'terser': '5.51.4',
                'liquidjs': '10.21.1', 'fast-xml-parser': '4.5.3', 'yaml': '2.7.1'}
    probe = '''const path = require('node:path');
const tools = process.argv[1], expected = JSON.parse(process.argv[2]);
for (const [name, version] of Object.entries(expected)) {
  const folder = path.resolve(tools, 'node_modules', name);
  if (require(path.join(folder, 'package.json')).version !== version) process.exit(1);
  require(folder);
  console.log('Deployment prerequisite loaded: ' + name + '@' + version);
}'''
    command = [node, '-e', probe, str(tools), json.dumps(expected)]
    # Loading modules also detects incomplete installs with intact package metadata.
    result = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, text=True)
    if result.returncode:
        npm = shutil.which('npm')
        if not npm:
            raise ValueError('需要 npm 安装部署用的 JavaScript 工具')
        # npm can consider a damaged package already installed. Rebuild this
        # disposable tool tree, while retaining npm's download cache.
        modules = tools / 'node_modules'
        if modules.is_symlink():
            modules.unlink()  # Never traverse a shared or dangling link target.
        elif modules.exists():
            shutil.rmtree(modules)
        run([npm, 'install', '--prefix', str(tools), '--no-save', '--package-lock=false', '--ignore-scripts',
             '--no-audit', '--no-fund', *[f'{name}@{version}' for name, version in expected.items()]], env)
    run(command, env)


@contextmanager
def deployment_lock():
    folder = ROOT / '.local'
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / 'deploy.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError('另一个部署或检查正在运行，请等待它结束后再执行') from None
        try:
            yield
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)


def main():
    parser = argparse.ArgumentParser(description='CICAPOS 原云端环境一键部署')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true', help='仅构建及测试，不登录、不写入云端')
    mode.add_argument('--network-check', action='store_true', help='仅检查网络及自动绕行，不登录、不发布')
    mode.add_argument('--plan', action='store_true', help='只读源码作用域计划；不认证、不验证云端状态、不部署')
    parser.add_argument('--deployed-baseline', metavar='REV', help='首次迁移：明确声明前次已验证部署的提交，不可使用仅已推送的提交')
    parser.add_argument('--resume-report', metavar='SHA256', help='失败后明确接受报告并重新完整预检；不会自动重放写操作')
    parser.add_argument('--deployed-backend-sha256', metavar='SHA256', help='首次后端迁移：明确提供前次已验证云端程序集字节 SHA256')
    args = parser.parse_args()
    os.umask(0o077)
    with deployment_lock():
        execute(args)


def execute(args):
    os.chdir(ROOT)
    os.umask(0o077)
    if getattr(args, 'plan', False):
        _, _, plan = deploy_release.source_plan(ROOT, getattr(args, 'deployed_baseline', None))
        print(json.dumps(plan, indent=2))
        print('Source plan only; live preflight and deployment have not run.')
        return
    if not CONFIG.exists() and not (args.check or args.network_check):
        with open(CONFIG, 'x', opener=lambda path, flags: os.open(path, flags, 0o600)) as target:
            target.write(EXAMPLE.read_text())
        raise ValueError('已创建 .env.local，请填写 AI Key 和 Microsoft 认证配置后重新运行 ./deploy.sh')
    env = dict(os.environ)
    if CONFIG.exists():
        CONFIG.chmod(0o600)
        env.update(read_config(CONFIG))
    if args.network_check:
        with deployment_network(env):
            print('网络检查通过；未登录或部署云端。')
        return
    # --check intentionally works with blank credentials and makes no auth calls.
    if not args.check:
        before, candidate, plan = deploy_release.source_plan(ROOT, getattr(args, 'deployed_baseline', None))
        plan['baselineBackendSha256'] = getattr(args, 'deployed_backend_sha256', None) or plan.get('baselineBackendSha256')
        if not plan['domains']:
            deploy_release.deploy(ROOT, before, candidate, plan,
                                  deploy_release.Transport(ROOT, '', '', env, run),
                                  resume=getattr(args, 'resume_report', None))
            return
        validate(env, require_ai='flow' in plan['domains'])
        print('目标：org1f690222.crm5.dynamics.com；认证方式：设备码登录（MFA）', flush=True)
    dotnet = dotnet_path(env)
    env['DOTNET_ROOT'] = str(Path(dotnet).resolve().parent)
    node = shutil.which('node')
    if not node:
        raise ValueError('需要安装 Node.js 才能运行前端测试')
    run(['git', 'diff', '--check'], env)
    run(['git', 'diff', '--cached', '--check'], env)
    test_env = test_environment(env)
    run([sys.executable, 'tests/deploy-script-test.py'], test_env)
    run([sys.executable, 'tests/deploy-network-test.py'], test_env)
    ensure_node_tools(node, test_env)
    run([sys.executable, 'tests/deploy-scope-test.py'], test_env)
    for test in sorted((ROOT / 'tests').glob('portal-*.cjs')):
        run([node, str(test)], test_env)
    run([node, 'tests/d365-ticket-dates.cjs'], test_env)
    run([node, 'scripts/prepare-flow.cjs'], test_env)
    run([node, 'tests/prepare-flow-test.cjs'], test_env)
    run([node, 'tests/native-deploy-test.cjs'], test_env)
    env['CICAPOS_FLOW_HTML'] = str(ROOT / '.local/deploy/Flow.html')
    test_env['CICAPOS_FLOW_HTML'] = env['CICAPOS_FLOW_HTML']
    run([dotnet, 'build', 'plugins/CICAPOS.Plugins', '-c', 'Release'], env)
    run([dotnet, 'build', 'plugins/CICAPOS.Register', '-c', 'Release'], env)
    run([dotnet, 'test', 'plugins/CICAPOS.Plugins.Tests', '-c', 'Release'], test_env)
    if args.check:
        print('检查完成；未登录或部署云端。')
        return
    print('Selected deployment scopes: ' + ', '.join(plan['domains']), flush=True)
    for row in plan['rows']:
        print('  ' + row['domain'] + ': ' + row['path'], flush=True)
    with deployment_network(env) as deploy_env:
        transport = deploy_release.Transport(ROOT, dotnet, node, deploy_env, run)
        deploy_release.deploy(ROOT, before, candidate, plan, transport,
                              resume=getattr(args, 'resume_report', None))


if __name__ == '__main__':
    try:
        main()
    except (ValueError, RuntimeError, OSError, subprocess.TimeoutExpired) as error:
        print('错误：' + str(error), file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print('已停止。若已开始上传，云端可能存在部分更新。', file=sys.stderr)
        sys.exit(130)
