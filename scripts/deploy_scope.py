"""Target-bound source snapshots. Git refs are inputs, never cloud release markers."""
import base64
import hashlib
import json
import io
import os
import re
from pathlib import Path
import subprocess
import tarfile

ENVIRONMENT = 'https://org1f690222.crm5.dynamics.com'
SITE = 'ea8078b2-2728-4878-9694-7992c3061c1b'
PORTAL = 'portal/cic-portal-app---site-9m48j/'
FLOW = PORTAL + 'web-pages/flow/content-pages/Flow.en-US.webpage.copy.html'
COMPANION = PORTAL + 'web-files/citf-field-checks.js'
APPS = 'solution/CICAPOS/src/WebResources/cicapos_d365ops.html'
SITEMAP = 'solution/CICAPOS/src/AppModuleSiteMaps/cicapos_CICCRMAPP/AppModuleSiteMap.xml'
ORDER = ('native', 'companion', 'flow', 'apps', 'backend', 'app')


def digest(value):
    return hashlib.sha256(value).hexdigest()


def git(root, *args):
    return subprocess.check_output(['git', *args], cwd=root)


def classify(path):
    if path == COMPANION:
        return 'companion'
    if path == FLOW:
        return 'flow'
    if path == APPS:
        return 'apps'
    if path == SITEMAP:
        return 'unsupported'
    if path.startswith(PORTAL):
        rel = path[len(PORTAL):]
        if rel.startswith('.portalconfig/'):
            return 'unsupported'
        if rel in ('website.yml', 'websitelanguage.yml', 'sitesetting.yml', 'publishingstate.yml',
                   'sitemarker.yml', 'webpagerule.yml', 'webrole.yml', 'websiteaccess.yml'):
            return 'native'
        groups = ('basic-forms/', 'table-permissions/', 'web-pages/', 'web-templates/',
                  'web-files/', 'page-templates/', 'content-snippets/', 'lists/', 'weblink-sets/')
        if rel.startswith(groups):
            if re.search(r'\.(?:basicform(?:\.basicformmetadata)?|tablepermission|webpage|webtemplate|webfile|pagetemplate|contentsnippet|list|weblinkset(?:\.weblink)?)\.yml$', rel):
                return 'native'
            if re.search(r'\.(?:webpage\.(?:copy|summary)\.html|webtemplate\.source\.html|basicform\.custom_javascript\.js|webpage\.custom_(?:javascript\.js|css\.css)|contentsnippet\.value\.(?:html|txt))$', rel):
                return 'native'
            if rel.startswith('web-files/'):
                return 'native'
            return 'unsupported'
        return 'unsupported'
    if path.startswith('plugins/CICAPOS.Plugins/') and path.endswith('.cs'):
        return 'backend'
    if path.startswith(('solution/', 'plugins/CICAPOS.Plugins/')):
        return 'unsupported'
    # Registration/schema changes require a deliberate adapter change, never Ensure/Create.
    if path in ('plugins/CICAPOS.Register/AiAssistSetup.cs', 'plugins/CICAPOS.Register/PortalSetup.cs'):
        return 'unsupported'
    if path.startswith(('scripts/', 'tests/', 'docs/', 'tools/', 'samples/',
                        'plugins/CICAPOS.Register/', 'plugins/CICAPOS.Plugins.Tests/')):
        return None
    if path in ('README.md', 'deploy.sh', '.gitignore', '.env.deploy.example'):
        return None
    return 'unsupported'


def snapshot(root, revision=None):
    """Capture once, including staged/unstaged/untracked source, excluding ignored files."""
    if revision:
        revision = git(root, 'rev-parse', '--verify', revision + '^{commit}').decode().strip()
        with tarfile.open(fileobj=io.BytesIO(git(root, 'archive', revision))) as archive:
            result = {}
            for member in archive.getmembers():
                if member.isdir():
                    continue
                if not member.isfile():
                    raise ValueError('Unsupported revision file: ' + member.name)
                result[member.name] = archive.extractfile(member).read()
            return result
    else:
        paths = git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split(b'\0')
    result = {}
    for raw in sorted(set(paths)):
        if not raw:
            continue
        name = raw.decode('utf8')
        if revision:
            data = git(root, 'show', revision + ':' + name)
        else:
            file = Path(root) / name
            if not file.exists():
                continue
            if file.is_symlink() or not file.is_file():
                raise ValueError('Unsupported source file: ' + name)
            data = file.read_bytes()
        result[name] = data
    return result


def encode(files):
    return {name: base64.b64encode(data).decode() for name, data in sorted(files.items())}


def decode(files):
    return {name: base64.b64decode(data, validate=True) for name, data in files.items()}


def fingerprint(files):
    return digest(json.dumps({p: digest(b) for p, b in sorted(files.items())},
                             sort_keys=True, separators=(',', ':')).encode())


def select(before, candidate):
    rows = []
    blocked = []
    for name in sorted(before.keys() | candidate.keys()):
        if before.get(name) == candidate.get(name):
            continue
        domain = classify(name)
        if name == 'plugins/CICAPOS.Register/Program.cs':
            marker = b'var parked = new List<Guid>();'
            old, new = before.get(name, b''), candidate.get(name, b'')
            # The legacy registration/schema block is not the scoped assembly adapter.
            # Changes to CLI dispatch above it do not imply a cloud publication.
            if marker not in old or marker not in new or old.split(marker, 1)[1] != new.split(marker, 1)[1]:
                domain = 'unsupported'
        if domain == 'unsupported' or domain and name not in candidate:
            blocked.append(name)
        elif domain:
            if domain=='native' and name.startswith(PORTAL+'web-files/') and not name.endswith('.yml') and name+'.webfile.yml' not in candidate:
                blocked.append(name)
                continue
            rows.append({'path': name, 'domain': domain, 'added': name not in before,
                         'before': digest(before[name]) if name in before else None,
                         'candidate': digest(candidate[name])})
    if blocked:
        raise ValueError('Unsupported deployment files (no cloud writes): ' + ', '.join(blocked)
                         + '. Supported: existing plugin code, Flow, Apps HTML and PAC model 2 portal components;'
                         ' schema/imports/deletions require a dedicated adapter. App sitemap publication is blocked:'
                         ' published member business-field versions are not bound to the parent App CAS token.')
    if any(r['domain'] == 'native' and r['path'].startswith(PORTAL + 'web-files/citf-field-checks.js') for r in rows):
        raise ValueError('Scoped native companion updates are unsupported; dependency must be separately verified before any release writes')
    if any(r['domain']=='companion' for r in rows) and not any(r['domain']=='flow' for r in rows):
        raise ValueError('Companion changes require a matching Flow publication')
    if any(r['domain']=='flow' for r in rows) and COMPANION in candidate:
        data=candidate[COMPANION]
        if not 0 < len(data) <= 65536 or ('src="/citf-field-checks.js?v='+digest(data)+'"').encode() not in candidate[FLOW]:
            raise ValueError('Flow companion source pin or size mismatch')
        if not any(r['domain']=='companion' for r in rows):
            rows.append({'path': COMPANION,'domain':'companion','added':COMPANION not in before,
                         'before':digest(before[COMPANION]) if COMPANION in before else None,'candidate':digest(data)})
    if any(r['domain']=='flow' for r in rows) and any(r['domain']=='native' and '/web-pages/flow/' in r['path'] for r in rows):
        raise ValueError('Flow metadata/payload and Flow copy overlap: separate identity/schema migration is required before copy deployment')
    return {'schema': 'cicapos-scope-v1', 'environment': ENVIRONMENT, 'site': SITE,
            'sourceSha256': fingerprint(candidate), 'rows': rows,
            'domains': [d for d in ORDER if any(r['domain'] == d for r in rows)]}


def save(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temporary = path.with_suffix('.tmp')
    with open(temporary, 'w', opener=lambda p, f: os.open(p, f, 0o600)) as output:
        json.dump(value, output, sort_keys=True, indent=2)
        output.write('\n')
    temporary.replace(path)


def load_baseline(path):
    receipt = json.loads(Path(path).read_bytes())
    if (receipt.get('schema') != 'cicapos-release-v1' or receipt.get('environment') != ENVIRONMENT
            or receipt.get('site') != SITE or receipt.get('status') != 'verified'):
        raise ValueError('Invalid or unverified target baseline; supply an explicit verified deployment revision.')
    files = decode(receipt['files'])
    if fingerprint(files) != receipt['sourceSha256']:
        raise ValueError('Baseline source hash mismatch')
    return files
