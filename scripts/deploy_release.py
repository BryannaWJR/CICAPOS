"""Scoped release coordinator. Transport boundaries are injectable for offline tests."""
from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
import tempfile

import deploy_scope as scope


def verified_flow_copy(root, before):
    """Read the previously verified rendered bytes, never rebuild history with a new packer."""
    marker = Path(root) / '.local/releases/verified.json'
    if not marker.exists():
        return None
    receipt = json.loads(marker.read_bytes())
    artifact = receipt.get('renderedFlow')
    if artifact:
        path = Path(artifact['path'])
        data = path.read_bytes()
        if (not path.resolve().is_relative_to((Path(root) / '.local').resolve())
                or artifact['sourceFlowSha256'] != scope.digest(before[scope.FLOW])
                or artifact['sha256'] != scope.digest(data)):
            raise ValueError('Verified rendered Flow artifact changed or belongs to another source')
        return data
    if not receipt.get('migration'):
        return None
    folder = Path(receipt['report']).parent
    if not folder.resolve().is_relative_to((Path(root) / '.local').resolve()):
        raise ValueError('Migration evidence is outside the private target directory')
    seal = (folder / 'seal.json').read_bytes()
    if scope.digest(seal) != receipt['migration']['seal']:
        raise ValueError('Verified migration seal changed')
    manifest = json.loads(seal)['files']
    for name in ('sdk-plan.json', 'candidate.json'):
        if scope.digest((folder / name).read_bytes()) != manifest[name]:
            raise ValueError('Verified migration evidence changed: ' + name)
    candidate = scope.decode(json.loads((folder / 'candidate.json').read_bytes()))
    if candidate != before or scope.fingerprint(candidate) != receipt['sourceSha256']:
        raise ValueError('Verified migration source does not match the deployment baseline')
    plan = json.loads((folder / 'sdk-plan.json').read_bytes())['Flow']
    patches = plan['Patches']
    if (plan['Environment'] != scope.ENVIRONMENT or len(patches) != 1
            or patches[0]['Domain'] != 'flow' or patches[0]['Table'] != 'powerpagecomponent'
            or patches[0]['Id'] != 'a5100001-e2e1-4111-8111-6045bd5910f2' or patches[0]['Field'] != 'content'):
        raise ValueError('Verified migration Flow target mismatch')
    return json.loads(patches[0]['Candidate'])['copy'].encode('utf8')


def source_plan(root, baseline_revision=None):
    marker = root / '.local/releases/verified.json'
    if baseline_revision and marker.exists():
        raise ValueError('A target release receipt already exists; --deployed-baseline is only for first migration and cannot override verified deployment history')
    if baseline_revision:
        before = scope.snapshot(root, baseline_revision)
    elif marker.exists():
        before = scope.load_baseline(marker)
    else:
        raise ValueError('No verified deployment baseline for this environment. First migration requires '
                         './deploy.sh --deployed-baseline <last-verified-deployed-commit>. '
                         'This is an explicit declaration of deployed source, not HEAD/origin/main inference. '
                         'Do not name a revision that has only been pushed.')
    candidate = scope.snapshot(root)
    plan = scope.select(before, candidate)
    if marker.exists() and not baseline_revision:
        plan['baselineBackendSha256'] = json.loads(marker.read_bytes()).get('backendSha256')
    return before, candidate, plan


class Transport:
    def __init__(self, root, dotnet, node, env, run):
        self.root, self.dotnet, self.node, self.env, self.run = root, dotnet, node, env, run
        self.sdk_hashes = {}
        self.pac = shutil.which('pac')
        for candidate in (root / '.local/pac/pac', Path.home() / '.dotnet/tools/pac'):
            if not self.pac and candidate.is_file():
                self.pac = str(candidate)

    def sdk(self, mode, input_path, output):
        input_path = Path(input_path)
        if mode == 'prepare':
            expected = scope.digest(input_path.read_bytes())
        else:
            expected = self.sdk_hashes.get(str(input_path))
            if not expected:
                raise RuntimeError('SDK plan was not produced and sealed by this release run')
        self.run([self.dotnet, 'run', '--no-build', '--project', 'plugins/CICAPOS.Register',
                  '-c', 'Release', '--', '--scoped', mode, str(input_path), str(output), expected],
                 self.env, check_warnings=True)
        if mode == 'prepare':
            self.sdk_hashes[str(output)] = scope.digest(Path(output).read_bytes())

    def native(self, mode, *paths):
        self.run([self.node, 'scripts/native-plan.cjs', mode, *map(str, paths)], self.env)

    def export(self, folder):
        if not self.pac:
            raise ValueError('Power Platform CLI (pac) is required for native/Flow identity verification. '
                             'Install PAC and authenticate this environment with pac auth create '
                             '--environment ' + scope.ENVIRONMENT + ' --deviceCode on first use.')
        # No profile override, forceUploadAll, or cross-environment manifests.
        self.run([self.pac, 'pages', 'download', '--path', str(folder), '--webSiteId', scope.SITE,
                  '--modelVersion', '2', '--environment', scope.ENVIRONMENT], self.env)
        sites = [p.parent for p in folder.rglob('website.yml')]
        if len(sites) != 1:
            raise RuntimeError('Fresh PAC export did not contain exactly one site')
        self.native('identity', sites[0])
        return sites[0]

    def upload(self, site):
        self.run([self.pac, 'pages', 'upload', '--path', str(site), '--modelVersion', '2',
                  '--environment', scope.ENVIRONMENT], self.env, check_warnings=True)

    def prepare_flow(self, source, output):
        self.run([self.node, '-e',
                  "const fs=require('node:fs');require('./scripts/prepare-flow.cjs').prepare("
                  "fs.readFileSync(process.argv[1],'utf8')).then(x=>fs.writeFileSync(process.argv[2],x))"
                  ".catch(()=>process.exitCode=1)", str(source), str(output)], self.env)


def deploy(root, before, candidate, plan, transport, *, resume=None):
    """Preflight every domain, then write each selected domain once and verify it."""
    root = Path(root)
    releases = root / '.local/releases'
    releases.mkdir(parents=True, exist_ok=True, mode=0o700)
    pending = releases / 'pending.json'
    if pending.exists():
        previous = pending.read_bytes()
        if resume != scope.digest(previous):
            raise RuntimeError('Previous release is incomplete; inspect ' + str(pending)
                               + ' and its readback reports. To explicitly start a freshly preflighted run use '
                               '--resume-report ' + scope.digest(previous) + '. No writes were retried.')
    elif resume:
        raise ValueError('No incomplete report matches --resume-report')
    if not plan['domains']:
        if pending.exists():
            raise RuntimeError('An incomplete cloud release remains even though source matches the baseline; reconcile the recorded cloud state before continuing')
        print('No deployable source changes against the verified target baseline; no authentication or cloud writes.')
        return
    folder = Path(tempfile.mkdtemp(prefix='run-', dir=releases))
    request = folder / 'source.json'
    scope.save(request, {'baseline': scope.encode(before), 'candidate': scope.encode(candidate), 'plan': plan})
    request_sha = scope.digest(request.read_bytes())
    sdk_request = {'domains': plan['domains']}
    if 'companion' in plan['domains']:
        asset=folder / 'candidate-companion.js'
        asset.write_bytes(candidate[scope.COMPANION])
        sdk_request.update(candidateCompanion=str(asset),candidateCompanionSha256=scope.digest(asset.read_bytes()))
    if 'flow' in plan['domains']:
        for label, files in (('baseline', before), ('candidate', candidate)):
            if scope.FLOW not in files:
                raise ValueError('Flow must be an existing component: ' + scope.FLOW)
            raw = folder / (label + '-flow.html')
            raw.write_bytes(files[scope.FLOW])
            prepared = folder / (label + '-flow-prepared.html')
            rendered = verified_flow_copy(root, before) if label == 'baseline' else None
            if rendered is not None:
                prepared.write_bytes(rendered)
                sdk_request['baselineFlowRendered'] = True
            else:
                transport.prepare_flow(raw, prepared)
            sdk_request[label + 'Flow'] = str(prepared)
            sdk_request[label + 'FlowSha256'] = scope.digest(prepared.read_bytes())
    if 'apps' in plan['domains']:
        if scope.APPS not in before:
            raise ValueError('Apps Web Resource must already exist')
        apps = folder / 'apps.html'
        apps.write_bytes(candidate[scope.APPS])
        sdk_request.update(candidateApps=str(apps), candidateAppsSha256=scope.digest(candidate[scope.APPS]),
                           baselineAppsSha256=scope.digest(before[scope.APPS]))
    if 'backend' in plan['domains']:
        # The built assembly is frozen before authentication and never reread from source.
        assembly = folder / 'CICAPOS.Plugins.dll'
        assembly_bytes = (root / 'plugins/CICAPOS.Plugins/bin/Release/net462/CICAPOS.Plugins.dll').read_bytes()
        assembly.write_bytes(assembly_bytes)
        sdk_request['candidateAssembly'] = str(assembly)
        sdk_request['candidateAssemblySha256'] = scope.digest(assembly_bytes)
        sdk_request['baselineAssemblySha256'] = plan.get('baselineBackendSha256')
    if 'app' in plan['domains']:
        if scope.SITEMAP not in before:
            raise ValueError('App sitemap must already exist in the declared baseline')
        for label, files in (('baseline', before), ('candidate', candidate)):
            xml = folder / (label + '-sitemap.xml')
            xml.write_bytes(files[scope.SITEMAP])
            sdk_request[label + 'Sitemap'] = str(xml)
            sdk_request[label + 'SitemapSha256'] = scope.digest(files[scope.SITEMAP])
    sdk_input, sdk_plan, sdk_report = folder / 'sdk-input.json', folder / 'sdk-plan.json', folder / 'sdk-report.json'
    scope.save(sdk_input, sdk_request)
    journal = {'schema': 'cicapos-release-journal-v1', 'environment': scope.ENVIRONMENT,
               'site': scope.SITE, 'sourceSha256': plan['sourceSha256'], 'domains': plan['domains'],
               'completed': [], 'stage': 'preflight', 'run': str(folder), 'status': 'preflight'}
    sdk_needed = any(d in plan['domains'] for d in ('companion', 'flow', 'apps', 'backend', 'app'))
    portal_needed = any(d in plan['domains'] for d in ('native', 'flow'))
    native_stage = folder / 'native-site'
    native_snapshot_path = Path(str(native_stage) + '.snapshot.json')
    native_snapshot_sha = None
    native_snapshot_bytes = None
    try:
        live = transport.export(folder / 'before') if portal_needed else None
        if portal_needed:
            transport.native('plan', request, live, native_stage)
            native_snapshot_bytes = native_snapshot_path.read_bytes()
            native_snapshot_sha = scope.digest(native_snapshot_bytes)
            native_snapshot = json.loads(native_snapshot_bytes)
            if (native_snapshot.get('schema') != 'cicapos-native-snapshot-v1'
                    or native_snapshot.get('inputSha256') != request_sha
                    or native_snapshot.get('sourceSha256') != plan['sourceSha256']):
                raise RuntimeError('Native snapshot is not bound to the captured source plan')
            native_plan = native_snapshot['plan']
            journal['nativeSnapshotSha256'] = native_snapshot_sha
            journal['nativePlanSha256'] = native_snapshot['planSha256']
        if sdk_needed:
            transport.sdk('prepare', sdk_input, sdk_plan)
        # Verify the same full source snapshot, never a later partially changed checkout.
        if scope.fingerprint(scope.snapshot(root)) != plan['sourceSha256']:
            raise RuntimeError('Source changed during checks/preflight; zero writes, rerun checks')
        if portal_needed:
            immediate = transport.export(folder / 'immediate')
            transport.native('verify-live', native_snapshot_path, immediate, native_snapshot_sha)
        if sdk_needed:
            transport.sdk('preflight', sdk_plan, sdk_report)
        if portal_needed:
            # SDK preflight is an external process boundary: revalidate every actual
            # upload byte and the plan against the first immutable native snapshot.
            transport.native('verify-upload', native_snapshot_path, native_stage, native_snapshot_sha)
        # This durable journal exists before the first actual write, including ambiguous failures.
        journal['status'] = 'writing'
        scope.save(pending, journal)
        if 'native' in plan['domains']:
            journal['stage'] = 'native'
            scope.save(pending, journal)
            if any(row['changed'] for row in native_plan['rows']):
                transport.native('verify-upload', native_snapshot_path, native_stage, native_snapshot_sha)
                transport.upload(native_stage)
                transport.native('verify-upload', native_snapshot_path, native_stage, native_snapshot_sha)
            after = transport.export(folder / 'native-readback')
            transport.native('verify-proposed', native_snapshot_path, after, native_snapshot_sha)
            journal['completed'].append('native')
            scope.save(pending, journal)
        if sdk_needed:
            journal['stage'] = 'sdk'
            scope.save(pending, journal)
            transport.sdk('apply', sdk_plan, sdk_report)
            report = json.loads(sdk_report.read_bytes())
            if report.get('state') != 'verified':
                raise RuntimeError('SDK release lacks verified readback')
            if set(report.get('completed', [])) != set(plan['domains']) - {'native'}:
                raise RuntimeError('SDK readback scopes do not match selected scopes')
            journal['completed'].extend(report['completed'])
        # A complete marker is written only after every selected readback, never on command acceptance.
        journal.update(status='verified', stage='complete')
        scope.save(folder / 'report.json', journal)
        previous_receipt = json.loads((releases / 'verified.json').read_bytes()) if (releases / 'verified.json').exists() else {}
        previous_backend = previous_receipt.get('backendSha256', plan.get('baselineBackendSha256'))
        backend_hash = report.get('backendSha256') if sdk_needed and 'backend' in plan['domains'] else previous_backend
        rendered_flow = previous_receipt.get('renderedFlow')
        if 'flow' in plan['domains']:
            flow_plan = json.loads(sdk_plan.read_bytes())
            patches = [p for p in flow_plan.get('Patches', []) if p['Domain'] == 'flow']
            if patches:
                data = json.loads(patches[0]['Candidate'])['copy'].encode('utf8')
                artifact = folder / 'verified-flow-rendered.html'
                artifact.write_bytes(data)
                rendered_flow = {'path': str(artifact), 'sha256': scope.digest(data),
                                 'sourceFlowSha256': scope.digest(candidate[scope.FLOW])}
        scope.save(releases / 'verified.json', {'schema': 'cicapos-release-v1', 'status': 'verified',
                   'environment': scope.ENVIRONMENT, 'site': scope.SITE, 'sourceSha256': plan['sourceSha256'],
                   'files': scope.encode(candidate), 'verifiedScopes': plan['domains'],
                   'backendSha256': backend_hash,
                   'renderedFlow': rendered_flow,
                   'capturedAt': datetime.now(timezone.utc).isoformat(), 'report': str(folder / 'report.json')})
        pending.unlink()
        print('Verified scoped deployment: ' + ', '.join(plan['domains']) + '. Report: ' + str(folder / 'report.json'))
    except BaseException:
        was_writing = pending.exists() and journal['status'] == 'writing'
        journal.update(status='failed' if was_writing else 'preflight-failed')
        if sdk_report.exists():
            journal['sdkReadbackReport'] = str(sdk_report)
            try:
                observed_sdk = json.loads(sdk_report.read_bytes())
                journal['sdkState'] = observed_sdk.get('state')
                journal['completed'] = list(dict.fromkeys(journal['completed'] + [d for d in observed_sdk.get('completed', []) if d in plan['domains']]))
            except (ValueError, TypeError):
                journal['sdkState'] = 'report-unreadable; outcome unconfirmed'
        scope.save(folder / 'report.json', journal)
        if was_writing:
            # PAC/SDK writes are never replayed, including on a dropped response.
            if journal['stage'] == 'native':
                try:
                    observed = transport.export(folder / 'failure-readback')
                    # Never use the potentially mutated upload directory as an expectation.
                    recovery_snapshot = folder / 'failure-frozen-expectation.json'
                    recovery_snapshot.write_bytes(native_snapshot_bytes)
                    transport.native('verify-proposed', recovery_snapshot, observed, native_snapshot_sha)
                    journal['nativeFailureReadback'] = 'candidate-observed'
                except Exception:
                    journal['nativeFailureReadback'] = 'unconfirmed; inspect fresh export before resuming'
            scope.save(pending, journal)
        raise
