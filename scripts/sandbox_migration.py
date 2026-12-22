#!/usr/bin/env python3
"""Explicit df7 Sandbox migration. Default prepare is read-only; apply never retries writes."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import tempfile

import deploy_release as release
import deploy_scope as scope
from deploy import read_config, validate
from deploy_network import deployment_network

ROOT = Path(__file__).resolve().parents[1]
REVISION = '1a01976862a57e57bdcbf6d52704daeda280b86b'
SOURCE = '00a8be3b7d685ba28bc9bd09dabd364f66a8baa28924c2b8a104adc9650f1ad6'
BASELINE = 'b67d1d64d139faeb73360ea78aab67eb2f0302439b5d24c43f59f52c79e524b1'
BACKEND = '03fdb17defa5e96b86b12980fa4d6ec3facbbb8c33bf339ed3eb2384a871a1ad'
OLD_BACKEND = '7dc25d84643448ad977a7bef3747f90f706bc5d4c3e446303574f435e8197c5d'
CSS = scope.PORTAL + 'web-files/citf-portal.css'
JS = scope.PORTAL + 'web-files/citf-field-checks.js'
AI = scope.PORTAL + 'web-files/citf-ai-assist.js'
CSS_HASH = '5a4ee8b24d60a8622194fee767b196cff753c7c8eeec3bc609bddf443dc95cea'
COMPANION = 'd40d4a13a6367665aa8fb9b444050327794707436b097d63a4c014db219fea8e'
SCHEMA = 'cicapos-sandbox-df7-migration-v1'
CSS_OLD_ANNOTATION = 'df4e76c7-effc-f111-a2d0-6045bd5918b8'
CSS_NEW_ANNOTATION = '057ff73f-27fd-f111-a2d0-6045bd5918b8'
CSS_FAILED_SEAL = 'f0400e63aee95689581b65b6137f42ecce1bdc82ed7a7d2ef9cb37923e038a8f'
CSS_FAILED_PENDING = '6ed7deeb0656f2a73ddfc49d5b8c42b4fcd455258879932c06f74c535fc048de'
CSS_FAILED_OBSERVATION = 'da64713b89084cb0d66990c5f147ffdd04d0415dc8d825b195fc3013e02c4427'
DEPENDENCY_FAILED_PENDING = 'a4753720cfe23a50162812d667f7f0067309b676caf5adaacd6bec1904255098'
DEPENDENCY_FAILED_SEAL = 'e501e6c05bdd7d926add61377f6b0cf6ff5adbd95d0d84228f36bcbda56e64da'
FAILED_SOURCE = '9936b13ca52e3f27d77a3270c92b6f974f26352e8653985b60f00ba7e40904a1'

# Reuse the production semantic whole-tree verifier; only this known attachment
# identity may be normalized. PAC permission filenames/manifests retain its rules.
CSS_REBIND_CHECK = r'''
const fs=require('fs'),I=require('./scripts/native-identity.cjs'),P=require('./scripts/native-plan.cjs'),Y=require('./.local/deploy-tools/node_modules/yaml');
const [snapshot,site,hash,oldId,newId]=process.argv.slice(1);
const expected=new Map(Object.entries(JSON.parse(fs.readFileSync(snapshot)).proposedFiles).map(([p,b])=>[p,Buffer.from(b,'base64')]));
const actual=I.tree(site),before=I.index(expected),after=I.index(actual),id='a5100001-e2e1-4111-8111-6045bd591090';
const path='web-files/citf-portal.css.webfile.yml',payload='web-files/citf-portal.css';
for(const value of [oldId,newId])I.check(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value),'RESUME_CSS_INVALID_UUID');
I.check(oldId!==newId,'RESUME_CSS_SAME_ATTACHMENT');
for(const [index,annotation,other] of [[before,oldId,newId],[after,newId,oldId]]){
 const row=index.byTypeId.get('webfile:'+id);
 I.check(row?.path===path&&row.row.adx_webfileid===id&&row.row.objectid===id&&row.row.objecttypecode==='adx_webfile'&&row.row.annotationid===annotation,'RESUME_CSS_BINDING_MISMATCH');
 I.check(index.byId.get(id)?.length===1&&index.byId.get(annotation)?.length===1&&index.byTypeId.get('annotation:'+annotation)?.path===path&&!index.byId.has(other),'RESUME_CSS_ATTACHMENT_NOT_UNIQUE');
}
I.check(I.sha(expected.get(payload))===hash&&I.sha(actual.get(payload))===hash,'RESUME_CSS_BYTES_MISMATCH');
const row=I.parse(expected.get(path));row.annotationid=newId;
expected.set(path,Buffer.from(Y.stringify(row)));
P.verify(expected,actual);
console.log(JSON.stringify({verified:true,oldAnnotation:oldId,newAnnotation:newId,cssSha256:hash}));
'''


def need(ok, message):
    if not ok:
        raise ValueError(message)


class Transport(release.Transport):
    def migration(self, mode, source, output):
        self.run([self.dotnet, str(Path(source).parent / 'sdk-runner/CICAPOS.Register.dll'),
                  '--sandbox-migration-df7', mode, str(source), str(output), scope.digest(Path(source).read_bytes())],
                 self.env, check_warnings=True)


def capture(root, receipt):
    """Only this reviewed source revision, never infer deployed state from a git ref."""
    before = scope.load_baseline(receipt)
    need(scope.fingerprint(before) == BASELINE, 'Migration requires the original verified b67d1d64 source receipt')
    history = json.loads(receipt.read_bytes())
    need(history.get('backendSha256') is None and set(history.get('verifiedScopes', [])) == {'flow', 'apps'},
         'Migration requires the original flow/apps receipt with no inferred backend history')
    candidate = scope.snapshot(root, REVISION)
    need(scope.fingerprint(candidate) == SOURCE, 'Reviewed df7 archive fingerprint mismatch')
    current = scope.snapshot(root)
    # Adapter/docs/tests can change locally; every deployable byte must equal reviewed df7.
    paths = {p for p in current.keys() | candidate.keys() if scope.classify(p)}
    need(all(current.get(p) == candidate.get(p) for p in paths), 'Deployable checkout differs from reviewed df7')
    changes = {p for p in before.keys() | candidate.keys() if before.get(p) != candidate.get(p) and scope.classify(p)}
    expected = {CSS, JS, JS + '.webfile.yml', AI, scope.FLOW} | {
        'plugins/CICAPOS.Plugins/Ai/' + p + '.cs' for p in
        ('AiAssistService', 'AiFormSchemas', 'AiJson', 'AiQuality', 'ChineseScript', 'NovaOcrClient')}
    need(changes == expected, 'Migration change set differs from the eleven reviewed files')
    need(scope.digest(candidate[CSS]) == CSS_HASH and scope.digest(candidate[JS]) == COMPANION,
         'Reviewed CSS/companion bytes mismatch')
    return before, candidate


def seal(folder):
    """Private immutable input set; mutable stage outputs/journal are deliberately separate."""
    names = ['source.json', 'sdk-input.json', 'sdk-plan.json', 'candidate-flow.html',
             'candidate-flow-prepared.html', 'companion.js', 'CICAPOS.Plugins.dll',
             'native-site.snapshot.json', 'native-site.json', 'receipt-before.json', 'candidate.json']
    if (folder / 'resume-css.json').exists():
        names += ['resume-css.json', 'resume-pending.json', 'resume-failure-readback.json',
                  'resume-report.json', 'resume-attempt.json', 'resume-seal.json', 'resume-native.snapshot.json']
    if (folder / 'resume-dependency.json').exists():
        names += ['resume-dependency.json', 'resume-dependency-pending.json']
    values = {name: scope.digest((folder / name).read_bytes()) for name in names}
    for tree in ('native-site', 'sdk-runner'):
        for path in (folder / tree).rglob('*'):
            if path.is_file():
                values[str(path.relative_to(folder))] = scope.digest(path.read_bytes())
    tools = ['scripts/sandbox_migration.py', 'scripts/deploy_release.py', 'scripts/deploy_scope.py',
             'scripts/native-plan.cjs', 'scripts/native-identity.cjs', 'scripts/prepare-flow.cjs']
    scope.save(folder / 'seal.json', {'schema': SCHEMA, 'files': values,
                                    'tools': {p: scope.digest((ROOT / p).read_bytes()) for p in tools}})
    return scope.digest((folder / 'seal.json').read_bytes())


def verify_seal(folder, expected, *, historical_css=False):
    raw = (folder / 'seal.json').read_bytes()
    need(scope.digest(raw) == expected, 'Migration seal differs from the reviewed SHA256')
    manifest = json.loads(raw)
    need(manifest.get('schema') == SCHEMA, 'Unknown migration seal')
    for name, digest in manifest['tools'].items():
        if historical_css and name == 'scripts/sandbox_migration.py':
            continue  # Its exact old digest is authenticated by the fixed reviewed old seal.
        need(scope.digest((ROOT / name).read_bytes()) == digest, 'Migration adapter changed since preparation: ' + name)
    for name, digest in manifest['files'].items():
        path = folder / name
        need(path.resolve().is_relative_to(folder.resolve()) and path.is_file() and not path.is_symlink()
             and scope.digest(path.read_bytes()) == digest, 'Frozen migration input changed: ' + name)
    for tree in ('native-site', 'sdk-runner'):
        paths = {str(p.relative_to(folder)) for p in (folder / tree).rglob('*') if p.is_file()}
        need(paths == {p for p in manifest['files'] if p.startswith(tree + '/')}, 'Frozen path set changed: ' + tree)


def css_failed_evidence(receipt, old):
    old = old.resolve()
    verify_seal(old, CSS_FAILED_SEAL, historical_css=True)
    raw = (receipt.parent / 'pending.json').read_bytes()
    need(scope.digest(raw) == CSS_FAILED_PENDING, 'Resume requires the exact reviewed CSS-failure pending SHA256')
    expected = {'schema': SCHEMA, 'environment': scope.ENVIRONMENT, 'site': scope.SITE, 'sourceSha256': SOURCE,
                'run': str(old), 'seal': CSS_FAILED_SEAL, 'status': 'failed', 'stage': 'css', 'completed': [],
                'cssReadback': 'candidate-observed', 'sdkReadback': str(old / 'failure-readback.json'),
                'next': 'read-only reconcile stage css; no automatic retry or receipt advance'}
    need(json.loads(raw) == expected, 'Resume refuses unknown or later-stage failure')
    need((old / 'attempt.json').read_bytes() == raw and (old / 'report.json').read_bytes() == raw,
         'Original CSS failure journal differs from exact pending')
    observation = (old / 'failure-readback.json').read_bytes()
    need(scope.digest(observation) == CSS_FAILED_OBSERVATION and json.loads(observation) ==
         {'flow': 'original-observed', 'backend': 'original-observed', 'dependency': 'missing-observed'},
         'Original CSS failure observation changed')
    need((old / 'receipt-before.json').read_bytes() == receipt.read_bytes(), 'Original verified receipt changed')
    return {'oldRun': str(old), 'oldSeal': CSS_FAILED_SEAL, 'pendingSha256': CSS_FAILED_PENDING,
            'failureReadbackSha256': CSS_FAILED_OBSERVATION, 'oldAnnotation': CSS_OLD_ANNOTATION,
            'newAnnotation': CSS_NEW_ANNOTATION}


def css_rebind_check(snapshot, live):
    result = subprocess.run([shutil.which('node') or 'node', '-e', CSS_REBIND_CHECK, str(snapshot), str(live),
                             CSS_HASH, CSS_OLD_ANNOTATION, CSS_NEW_ANNOTATION], cwd=ROOT,
                            capture_output=True, text=True)
    need(result.returncode == 0, 'Resume CSS whole-tree/binding check failed; no writes')
    need(json.loads(result.stdout) == {'verified': True, 'oldAnnotation': CSS_OLD_ANNOTATION,
                                      'newAnnotation': CSS_NEW_ANNOTATION, 'cssSha256': CSS_HASH}, 'Resume CSS proof missing')


def css_no_upload(folder):
    native = json.loads((folder / 'native-site.snapshot.json').read_bytes())['plan']
    need(len(native['rows']) == 1 and native['rows'][0].get('path') == 'web-files/citf-portal.css'
         and native['rows'][0].get('live_path') == 'web-files/citf-portal.css'
         and native['rows'][0].get('sha256') == CSS_HASH and native['rows'][0].get('changed') is False,
         'Resume requires exactly one unchanged CSS row; CSS upload is forbidden')


def dependency_failed_evidence(receipt, old):
    raw = (receipt.parent / 'pending.json').read_bytes()
    need(scope.digest(raw) == DEPENDENCY_FAILED_PENDING, 'Unknown dependency failure; reconcile before recovery')
    journal = json.loads(raw)
    need(journal['run'] == str(old.resolve()) and journal['schema'] == SCHEMA
         and journal['environment'] == scope.ENVIRONMENT and journal['site'] == scope.SITE
         and journal['sourceSha256'] == FAILED_SOURCE and journal['seal'] == DEPENDENCY_FAILED_SEAL
         and journal['status'] == 'failed' and journal['stage'] == 'dependency'
         and journal['completed'] == ['css'] and journal['cssReadback'] == 'candidate-observed',
         'Dependency failure journal does not match reviewed target and stage')
    need(raw == (old / 'report.json').read_bytes() == (old / 'attempt.json').read_bytes(), 'Failure journals differ')
    manifest = json.loads((old / 'seal.json').read_bytes())
    need(scope.digest((old / 'seal.json').read_bytes()) == DEPENDENCY_FAILED_SEAL, 'Historical seal changed')
    for name, digest in manifest['files'].items():
        path = old / name
        need(path.resolve().is_relative_to(old.resolve()) and not path.is_symlink()
             and scope.digest(path.read_bytes()) == digest, 'Historical frozen input changed: ' + name)
    need(receipt.read_bytes() == (old / 'receipt-before.json').read_bytes(), 'Verified receipt changed')
    need(json.loads((old / 'failure-readback.json').read_bytes()) == {
        'flow': 'original-observed', 'backend': 'original-observed', 'dependency': 'conflict-or-unconfirmed'},
        'Historical failure readback changed')
    return {'oldRun': str(old.resolve()), 'pendingSha256': DEPENDENCY_FAILED_PENDING, 'oldSeal': DEPENDENCY_FAILED_SEAL}


def prepare(root, receipt, assembly, folder, transport, *, resume_css=None, resume_dependency=None):
    need(not folder.exists(), 'Run directory already exists; choose a new directory')
    need(not (resume_css and resume_dependency), 'Select one recovery mode')
    dependency_evidence = dependency_failed_evidence(receipt, resume_dependency) if resume_dependency else None
    evidence = css_failed_evidence(receipt, resume_css) if resume_css else None
    need(evidence is not None or dependency_evidence is not None or not (receipt.parent / 'pending.json').exists(),
         'Incomplete release exists; only the explicit reviewed resume-css path may prepare')
    before, candidate = capture(root, receipt)
    need(scope.digest(assembly.read_bytes()) == BACKEND, 'Candidate DLL is not the independently reviewed df7 build')
    folder.mkdir(parents=True, mode=0o700)
    shutil.copytree(root / 'plugins/CICAPOS.Register/bin/Release/net8.0', folder / 'sdk-runner')
    (folder / 'receipt-before.json').write_bytes(receipt.read_bytes())
    if dependency_evidence:
        scope.save(folder / 'resume-dependency.json', dependency_evidence)
        (folder / 'resume-dependency-pending.json').write_bytes((receipt.parent / 'pending.json').read_bytes())
    if evidence:
        scope.save(folder / 'resume-css.json', evidence)
        old = resume_css.resolve()
        for source, target in [('seal.json', 'resume-seal.json'), ('report.json', 'resume-report.json'),
                               ('attempt.json', 'resume-attempt.json'), ('failure-readback.json', 'resume-failure-readback.json'),
                               ('native-site.snapshot.json', 'resume-native.snapshot.json')]:
            (folder / target).write_bytes((old / source).read_bytes())
        (folder / 'resume-pending.json').write_bytes((receipt.parent / 'pending.json').read_bytes())
    scope.save(folder / 'candidate.json', scope.encode(candidate))
    # The sole PAC change is CSS. No Flow or JS is ever uploaded by PAC here.
    plan = {'schema': 'cicapos-scope-v1', 'environment': scope.ENVIRONMENT, 'site': scope.SITE,
            'sourceSha256': SOURCE, 'domains': ['native'], 'rows': [{'path': CSS, 'domain': 'native',
                'added': False, 'before': scope.digest(before[CSS]), 'candidate': CSS_HASH}]}
    request = folder / 'source.json'
    scope.save(request, {'baseline': scope.encode(before), 'candidate': scope.encode(candidate), 'plan': plan})
    live = transport.export(folder / 'before')
    if evidence:
        css_rebind_check(folder / 'resume-native.snapshot.json', live)
    stage = folder / 'native-site'
    transport.native('plan', request, live, stage)
    if evidence or dependency_evidence:
        css_no_upload(folder)
    (folder / 'candidate-flow.html').write_bytes(candidate[scope.FLOW])
    transport.prepare_flow(folder / 'candidate-flow.html', folder / 'candidate-flow-prepared.html')
    (folder / 'companion.js').write_bytes(candidate[JS])
    (folder / 'CICAPOS.Plugins.dll').write_bytes(assembly.read_bytes())
    sdk = {'baselineSourceSha256': BASELINE, 'sourceSha256': SOURCE, 'baselineAssemblySha256': OLD_BACKEND}
    if dependency_evidence:
        sdk['recoverEmptyDependency'] = True
    for key, name in [('candidateFlow', 'candidate-flow-prepared.html'), ('companion', 'companion.js'),
                      ('candidateAssembly', 'CICAPOS.Plugins.dll')]:
        sdk[key] = str(folder / name)
        sdk[key + 'Sha256'] = scope.digest((folder / name).read_bytes())
    scope.save(folder / 'sdk-input.json', sdk)
    transport.migration('prepare', folder / 'sdk-input.json', folder / 'sdk-plan.json')
    token = seal(folder)
    preflight(folder, transport)
    need(receipt.read_bytes() == (folder / 'receipt-before.json').read_bytes(), 'Receipt changed during prepare')
    capture(root, receipt)
    if evidence:
        need(css_failed_evidence(receipt, resume_css) == evidence, 'Original CSS failure evidence drifted during prepare')
    if dependency_evidence:
        need(dependency_failed_evidence(receipt, resume_dependency) == dependency_evidence, 'Dependency failure evidence drifted')
    scope.save(folder / 'report.json', {'schema': SCHEMA, 'state': 'prepared-read-only', 'seal': token,
               'next': 'apply with this run directory and reviewed seal; fresh read-only preflight runs again'})
    return token


def preflight(folder, transport):
    snapshot = folder / 'native-site.snapshot.json'
    digest = scope.digest(snapshot.read_bytes())
    live = transport.export(Path(tempfile.mkdtemp(prefix='preflight-', dir=folder)))
    if (folder / 'resume-css.json').exists():
        css_no_upload(folder)
        css_rebind_check(folder / 'resume-native.snapshot.json', live)
    if (folder / 'resume-dependency.json').exists():
        css_no_upload(folder)
    transport.native('verify-live', snapshot, live, digest)
    transport.native('verify-upload', snapshot, folder / 'native-site', digest)
    transport.migration('preflight', folder / 'sdk-plan.json', folder / 'preflight-result.json')


def apply(root, receipt, folder, token, transport, *, resume_css=None, resume_dependency=None):
    pending = receipt.parent / 'pending.json'
    need(not (resume_css and resume_dependency), 'Select one recovery mode')
    need(resume_css is not None or resume_dependency is not None or not pending.exists(), 'Incomplete release exists; explicit recovery is required')
    verify_seal(folder, token)
    frozen_resume = json.loads((folder / 'resume-css.json').read_bytes()) if (folder / 'resume-css.json').exists() else None
    frozen_dependency = json.loads((folder / 'resume-dependency.json').read_bytes()) if (folder / 'resume-dependency.json').exists() else None
    need((resume_dependency is not None) == (frozen_dependency is not None), 'Dependency recovery must match seal')
    if frozen_dependency:
        need(dependency_failed_evidence(receipt, resume_dependency) == frozen_dependency
             and (folder / 'resume-dependency-pending.json').read_bytes() == pending.read_bytes(), 'Dependency failure evidence changed')
    need((resume_css is not None) == (frozen_resume is not None), 'Resume mode must match the reviewed new seal')
    if resume_css is not None:
        need(css_failed_evidence(receipt, resume_css) == frozen_resume, 'Resume failure evidence does not match the new seal')
        need((folder / 'resume-pending.json').read_bytes() == pending.read_bytes(), 'Resume pending bytes changed')
    need(receipt.read_bytes() == (folder / 'receipt-before.json').read_bytes(), 'Target receipt changed; no writes')
    capture(root, receipt)
    need(not (folder / 'attempt.json').exists(), 'This run already attempted writes; read-only reconciliation required')
    preflight(folder, transport)  # Includes missing dependency, Flow capacity, plugin bindings, CSS whole-tree CAS.
    verify_seal(folder, token)
    need(receipt.read_bytes() == (folder / 'receipt-before.json').read_bytes(), 'Receipt changed during preflight')
    capture(root, receipt)
    if resume_css is not None:
        need(css_failed_evidence(receipt, resume_css) == frozen_resume, 'Resume pending changed during preflight')
        css_no_upload(folder)
    if frozen_dependency:
        need(dependency_failed_evidence(receipt, resume_dependency) == frozen_dependency, 'Dependency failure evidence changed')
        css_no_upload(folder)
    journal = {'schema': SCHEMA, 'environment': scope.ENVIRONMENT, 'site': scope.SITE, 'sourceSha256': SOURCE,
               'run': str(folder), 'seal': token, 'status': 'writing', 'stage': 'css', 'completed': [],
               'next': 'css; dependency; backend; flow; verify; receipt'}
    if frozen_resume:
        journal.update(stage='dependency', completed=['css'], next='dependency', resumedFrom=frozen_resume)
    if frozen_dependency:
        journal.update(stage='dependency', completed=['css'], next='dependency', resumedFrom=frozen_dependency)
    def save():
        scope.save(folder / 'attempt.json', journal)
        scope.save(pending, journal)
    save()  # Durable before even the first possible PAC write; never replay this run.
    try:
        if not frozen_resume and not frozen_dependency:
            snapshot = folder / 'native-site.snapshot.json'
            digest = scope.digest(snapshot.read_bytes())
            native = json.loads(snapshot.read_bytes())['plan']
            transport.native('verify-upload', snapshot, folder / 'native-site', digest)
            if any(row['changed'] for row in native['rows']):
                transport.upload(folder / 'native-site')
            after = transport.export(folder / 'css-readback')
            # Do this BEFORE creating a file that intentionally changes the PAC tree.
            transport.native('verify-proposed', snapshot, after, digest)
            journal['completed'].append('css'); journal['next'] = 'dependency'; save()
        stages = ('dependency', 'backend', 'flow', 'verify')
        for index, stage in enumerate(stages):
            journal.update(stage=stage, next='await readback for ' + stage + '; do not replay writes'); save()
            verify_seal(folder, token)
            transport.migration(stage, folder / 'sdk-plan.json', folder / (stage + '-result.json'))
            result = json.loads((folder / (stage + '-result.json')).read_bytes())
            need(result == {'state': 'verified', 'stage': stage}, 'SDK lacks exact stage readback: ' + stage)
            journal['completed'].append(stage)
            journal['next'] = stages[index + 1] if index + 1 < len(stages) else 'final CSS readback; receipt'
            save()
        # Final fresh PAC read checks only CSS: companion creation intentionally changed the full tree.
        final = transport.export(folder / 'final-readback')
        need((final / 'web-files/citf-portal.css').is_file()
             and scope.digest((final / 'web-files/citf-portal.css').read_bytes()) == CSS_HASH, 'Final CSS readback drift')
        need(receipt.read_bytes() == (folder / 'receipt-before.json').read_bytes(), 'Receipt drift; verified cloud remains journaled')
        candidate = scope.decode(json.loads((folder / 'candidate.json').read_bytes()))
        need(scope.fingerprint(candidate) == SOURCE, 'Frozen candidate source mismatch')
        # Every deployable delta is now read back; AI delta is reviewed inline supporting source.
        marker = {'schema': 'cicapos-release-v1', 'status': 'verified', 'environment': scope.ENVIRONMENT,
                  'site': scope.SITE, 'sourceSha256': SOURCE, 'files': scope.encode(candidate),
                  'verifiedScopes': ['native', 'flow', 'backend'], 'backendSha256': BACKEND,
                  'capturedAt': datetime.now(timezone.utc).isoformat(), 'report': str(folder / 'report.json'),
                  'migration': {'revision': REVISION, 'baseline': BASELINE, 'seal': token,
                                'aiSupportingSourceSha256': scope.digest(candidate[AI])}}
        journal.update(status='verified', stage='complete', next='ordinary ./deploy.sh uses this verified receipt')
        scope.save(folder / 'report.json', journal)
        scope.save(receipt, marker)
        pending.unlink()
    except BaseException:
        journal.update(status='failed', next='read-only reconcile stage ' + journal['stage'] + '; no automatic retry or receipt advance')
        try:
            transport.migration('observe', folder / 'sdk-plan.json', folder / 'failure-readback.json')
            journal['sdkReadback'] = str(folder / 'failure-readback.json')
        except Exception:
            journal['sdkReadback'] = 'unconfirmed'
        try:
            observed = transport.export(folder / 'failure-css-readback')
            css = scope.digest((observed / 'web-files/citf-portal.css').read_bytes())
            baseline_css = scope.digest(scope.decode(json.loads((folder / 'source.json').read_bytes())['baseline'])[CSS])
            journal['cssReadback'] = 'candidate-observed' if css == CSS_HASH else 'baseline-observed' if css == baseline_css else 'drift-observed'
        except Exception:
            journal['cssReadback'] = 'unconfirmed'
        scope.save(folder / 'report.json', journal); save()
        raise


@contextmanager
def lock(receipt):
    path = receipt.parent.parent / 'deploy.lock'
    with path.open('a') as stream:
        try:
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError('Another deployment/check owns the target lock') from None
        try:
            yield
        finally:
            fcntl.flock(stream, fcntl.LOCK_UN)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['prepare', 'apply'])
    parser.add_argument('--receipt', type=Path, required=True)
    parser.add_argument('--run-dir', type=Path, required=True)
    parser.add_argument('--config', type=Path, required=True)
    parser.add_argument('--dotnet', required=True)
    parser.add_argument('--pac', required=True)
    parser.add_argument('--assembly', type=Path)
    parser.add_argument('--seal')
    parser.add_argument('--resume-css', type=Path, metavar='FAILED_RUN',
                        help='Explicitly resume only the reviewed CSS attachment rebind from a new prepare directory')
    parser.add_argument('--resume-dependency', type=Path, metavar='FAILED_RUN',
                        help='Recover the exact recorded empty JS file after fresh full preflight; never overwrite payloads')
    args = parser.parse_args()
    os.umask(0o077)
    receipt, folder = args.receipt.resolve(), args.run_dir.resolve()
    env = dict(os.environ); env.update(read_config(args.config)); validate(env)
    env['DOTNET_ROOT'] = str(Path(args.dotnet).resolve().parent)
    def run(command, run_env, **kwargs):
        # PAC/SDK output may include protected content. Keep exact output private and print only stage/status.
        # Existing DeployAuthentication resolves .local/auth relative to cwd. Reuse the target's
        # authenticated workspace, while executing the frozen runner by absolute path.
        cwd = receipt.parent.parent.parent if '--sandbox-migration-df7' in command else ROOT
        with (folder / 'transport.log').open('a+') as log:
            offset = log.tell()
            with subprocess.Popen(command, cwd=cwd, env=run_env, stdout=log, stderr=subprocess.STDOUT,
                                  start_new_session=True) as proc:
                try:
                    proc.wait()
                except BaseException:
                    if proc.poll() is None:
                        os.killpg(proc.pid, signal.SIGTERM)
                        try:
                            proc.wait(timeout=5)
                        except subprocess.TimeoutExpired:
                            os.killpg(proc.pid, signal.SIGKILL); proc.wait()
                    raise
            log.seek(offset); output = log.read()
        if proc.returncode:
            raise RuntimeError('Transport failed; inspect private transport.log (exit ' + str(proc.returncode) + ')')
        if kwargs.get('check_warnings') and re.search(r'(?i)(publish warning|update skipped|skip WR upload|CSS annotation not found)', output):
            raise RuntimeError('Transport warning; inspect private transport.log and reconcile read-only')
    transport = Transport(ROOT, args.dotnet, shutil.which('node') or 'node', env, run)
    transport.pac = args.pac
    with lock(receipt), deployment_network(env) as deploy_env:
        transport.env = deploy_env
        if args.mode == 'prepare':
            need(args.assembly is not None, '--assembly is required for prepare')
            token = prepare(ROOT, receipt, args.assembly.resolve(), folder, transport, resume_css=args.resume_css, resume_dependency=args.resume_dependency)
            print('Read-only preparation verified. Seal SHA256: ' + token)
        else:
            need(args.seal is not None, '--seal from independently reviewed prepare is required')
            apply(ROOT, receipt, folder, args.seal, transport, resume_css=args.resume_css, resume_dependency=args.resume_dependency)
            print('Migration verified; target receipt advanced after all stage readbacks.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, RuntimeError, OSError) as error:
        raise SystemExit(str(error))
