"""Rehearses setup.py against a stand-in for Google. Run: python3 test/setup_test.py"""
import io, json, re, sys, time, types, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).parent.parent
SOURCE = (ROOT / 'setup.py').read_text()
time.sleep = lambda s: None


class FakeGoogle:
    def __init__(self, **o):
        self.o, self.calls, self.enabled = o, [], set()
        self.projects = o.get('projects', {'shop': dict(db='theirs'), 'fresh': {}, 'login': dict(auth=1), 'paid': dict(billing=1), 'locked': dict(denied=1)})
        self.slow = dict(o.get('slow', {}))
        self.fail = o.get('fail')

    def open(self, request, timeout=None):
        url = request if isinstance(request, str) else request.full_url
        method = 'GET' if isinstance(request, str) else request.get_method()
        body = None if isinstance(request, str) or not request.data else json.loads(request.data)
        status, reply = self.answer(method, urllib.parse.unquote(url), body, None if isinstance(request, str) else request.headers.get('X-goog-user-project'))
        data = (reply if isinstance(reply, str) else json.dumps(reply)).encode()
        if status >= 400:
            raise urllib.error.HTTPError(url, status, 'x', {}, io.BytesIO(data))
        return io.BytesIO(data)

    def answer(self, method, url, body, payer):
        off = (403, {'error': {'details': [{'reason': 'SERVICE_DISABLED'}]}})
        if url.endswith('firestore.rules'):
            return 200, (ROOT / 'firestore.rules').read_text()
        if 'accounts:createAuthUri' in url:
            return 200, {'authUri': 'https://x?client_id=12-ab9.apps.googleusercontent.com'}
        if 'cloudresourcemanager' in url:
            return (403, 'needs a quota project') if self.o.get('nolist') else (200, {'projects': [{'projectId': p, 'name': p.title()} for p in self.projects]})
        if 'userinfo' in url:
            return 200, {'email': 'me@example.com'}
        name = body['parent'].split('/')[1] if body and 'parent' in body else re.search(r'projects/([\w]+)', url)
        name = name if isinstance(name, str) else name and name[1]
        name = payer if name == '7' else name
        p = self.projects.get(name or payer, {})
        if method != 'GET':
            self.calls.append((method, url.split('googleapis.com/')[1], body))
        if self.fail and self.fail in url and method != 'GET':
            self.fail = self.fail if self.o.get('lasting') else None
            return 400, 'broken on purpose'
        if p.get('denied'):
            return 403, 'permission denied'
        if 'services:batchEnable' in url:
            if payer and self.o.get('usage_off'):
                return off
            self.enabled.add(name)
            return 200, {'name': 'operations/enable'}
        if '/operations/' in url:
            return 200, {'name': 'operations/x', 'done': True, 'response': {}}
        if 'cloudbilling' in url:
            return 200, {'billingEnabled': bool(p.get('billing'))}
        if 'iam.googleapis.com' in url:
            p.setdefault('iam', {})
            what = url.split('/v1/')[1].split('?')[-1].split('/')[-1]
            if self.slow.get('robot', 0) > 0 and 'setIamPolicy' in url:
                self.slow['robot'] -= 1
                return 400, 'Service account forge-monday does not exist'
            if method == 'POST' and 'setIamPolicy' not in url and what in p['iam']:
                return 409, 'already exists'
            p['iam'][what] = body
            return 200, {'name': 'projects/7/locations/global/workloadIdentityPools/x/operations/1'}
        if 'identitytoolkit' in url:
            return (200, {}) if p.get('auth') else (404, 'CONFIGURATION_NOT_FOUND')
        if 'firestore.googleapis' in url:
            if name not in self.enabled and not p.get('db') == 'theirs':
                return off
            if self.slow.get('firestore', 0) > 0 and name in self.enabled:
                self.slow['firestore'] -= 1
                return off
            if '/documents/' in url:
                if method == 'GET':
                    return (200, p['public']) if 'public' in p else (404, 'none')
                p['public'] = body
                return 200, {}
            if method == 'POST':
                p['db'] = 'ours'
                return 200, {'name': f'projects/{name}/databases/(default)/operations/1'}
            db = p.get('db') or (p.get('surprise') and 'theirs')
            return 200, {'databases': [{'name': 'x'}]} if db else {}
        if 'firebaserules' in url:
            if method == 'POST' and 'rulesets' in url:
                p['pending'] = body['source']['files'][0]['content']
                return 200, {'name': f'projects/{name}/rulesets/1'}
            if method == 'PATCH':
                if 'rules' not in p:
                    return 404, 'no release'
            if method in ('PATCH', 'POST'):
                p['rules'] = p['pending']
                return 200, {}
            if 'rulesets' in url:
                return 200, {'source': {'files': [{'content': p['rules']}]}}
            return (200, {'rulesetName': f'projects/{name}/rulesets/1'}) if 'rules' in p else (404, 'none')
        if url.endswith(':addFirebase'):
            if self.o.get('terms'):
                return 403, 'The caller must accept the Terms of Service'
            p['firebase'] = 1
            return 200, {'name': 'operations/add'}
        if 'provisionFirebaseApp' in url:
            p['google'] = body
            return 200, {'name': 'operations/prov'}
        if url.endswith('/config'):
            return 200, {'apiKey': 'AIzaKEY', 'appId': 'app1'}
        if '/webApps' in url:
            if not p.get('firebase'):
                return 404, 'not a firebase project'
            if method == 'POST':
                p['app'] = body['displayName']
                return 200, {'name': 'operations/web'}
            return 200, {'apps': [{'appId': 'app1', 'displayName': p['app']}] if 'app' in p else []}
        if re.search(r'v1beta1/projects/\w+$', url):
            return (200, {'projectNumber': '7'}) if p.get('firebase') else (404, 'none')
        raise AssertionError(f'unexpected {method} {url}')


def run(g, *typed):
    """Runs it as Colab would, and returns what the person sees."""
    google, colab, auth = types.ModuleType('google'), types.ModuleType('google.colab'), types.ModuleType('google.auth')
    transport, requests = types.ModuleType('google.auth.transport'), types.ModuleType('google.auth.transport.requests')
    colab.auth = types.SimpleNamespace(authenticate_user=lambda: None)
    creds = types.SimpleNamespace(valid=False, token='t', refresh=lambda r: None)
    auth.default, requests.Request, google.colab, google.auth = (lambda scopes: (creds, None)), object, colab, auth
    auth.transport, transport.requests = transport, requests
    sys.modules.update({'google': google, 'google.colab': colab, 'google.auth': auth, 'google.auth.transport': transport, 'google.auth.transport.requests': requests})
    urllib.request.urlopen = g.open
    keys, seen = list(typed), io.StringIO()
    def ask(prompt):
        seen.write(prompt)
        if not keys:
            raise AssertionError('asked for more than expected:\n' + seen.getvalue())
        return keys.pop(0)
    real, sys.stdout = sys.stdout, seen
    try:
        exec(SOURCE, {'__name__': 'colab', 'input': ask})
    finally:
        sys.stdout = real
    return seen.getvalue()


def check(name, ok, out=''):
    print(('ok     ' if ok else 'WRONG  ') + name)
    if not ok:
        print(out)
        sys.exit(1)


g = FakeGoogle(slow={'firestore': 2})
out = run(g, 'x', '9', '1')
new = g.projects['fresh']
if '-v' in sys.argv:
    print(out)
check('finishes, with only safe projects offered', 'ALL DONE' in out and '1. Fresh' in out and '2. Paid (billing is on: avoid)' in out and '3 hidden' in out and 'Shop' not in out, out)
check('database in London', any('databases?databaseId=(default)' in u and b['locationId'] == 'europe-west2' for _, u, b in g.calls))
check('loads the real privacy rules', new['rules'] == (ROOT / 'firestore.rules').read_text())
check("allows Forge's address", new['google']['firebaseAuthInput']['googleSigninProviderConfig'] == {'publicDisplayName': 'Forge', 'oauthRedirectUris': ['https://youngdamon-a11y.github.io/forge/'], 'customerSupportEmail': 'me@example.com'})
check('saves only the public settings', set(new['public']['fields']) == {'apiKey', 'appId', 'clientId'} and new['public']['fields']['clientId']['stringValue'] == '12-ab9.apps.googleusercontent.com')
check('touches no other project', all('fresh' in u or 'provision' in u or 'projects/7/' in u for _, u, _ in g.calls), g.calls)
iam = new['iam']
check('only the Monday job in this repository can send reminders', "workflow_ref == 'youngdamon-a11y/forge/.github/workflows/monday.yml@refs/heads/main'" in iam['workloadIdentityPoolProviderId=reminders']['attributeCondition'] and "repository_id == '1514023170'" in iam['workloadIdentityPoolProviderId=reminders']['attributeCondition'], iam)
check('the sender gets no powers in the project', not any(u.startswith('v1/projects/fresh:setIamPolicy') for _, u, _ in g.calls) and {b['role'] for b in iam['forge-monday@fresh.iam.gserviceaccount.com:setIamPolicy']['policy']['bindings']} == {'roles/iam.workloadIdentityUser', 'roles/iam.serviceAccountTokenCreator'}, iam)
before = len(g.calls)
out = run(g)
check('a second run carries on without asking', 'ALL DONE' in out and not any('databaseId' in u for _, u, _ in g.calls[before:]), out)
check("a second run updates the rules but leaves sign-in alone", 'already on' in out and any('rulesets' in u for _, u, _ in g.calls[before:]) and not any('provision' in u or 'documents' in u for _, u, _ in g.calls[before:]), g.calls[before:])
g = FakeGoogle(projects={'mine': dict(firebase=1, app='Forge gym app', db='ours', rules='// Who can see what in Forge. Old.', public={'fields': {'clientId': {'stringValue': 'c'}}})}, slow={'robot': 2})
out = run(g)
check('adds reminders to a project set up before they existed', 'ALL DONE' in out and g.projects['mine']['rules'] == (ROOT / 'firestore.rules').read_text() and 'setIamPolicy' in str(g.projects['mine']['iam']) and not any('provision' in u for _, u, _ in g.calls), out)

for part in ('webApps', 'databases?', 'rulesets', 'provision', 'documents'):
    g = FakeGoogle(fail=part)
    first = run(g, '1')
    again = run(g) if part != 'webApps' else run(g, '1')
    check(f'stops clearly when {part} fails, then finishes', 'It stopped before the end' in first and 'broken on purpose' in first and 'ALL DONE' in again, first + again)

for part in ('serviceAccounts', 'forge-github', 'setIamPolicy'):
    g = FakeGoogle(fail=part, lasting=True)
    first = run(g, '1')
    g.fail = None
    again = run(g)
    check(f'stops clearly when {part} keeps failing, then finishes', 'It stopped before the end' in first and 'broken on purpose' in first and 'ALL DONE' in again and 'already on' in again, first + again)

g = FakeGoogle(projects={'odd': dict(surprise=1)})
out = run(g, '1')
check('leaves a database it only finds later alone', 'nothing in it was changed' in out and not any('rulesets' in u or 'databaseId' in u for _, u, _ in g.calls), out)
g = FakeGoogle(projects={'odd': dict(firebase=1, app='Forge gym app', db='theirs', rules='someone else')})
check("never replaces someone else's rules", 'nothing in it was changed' in run(g))
check('nothing safe to use', 'Send Claude a screenshot of this list' in run(FakeGoogle(projects={'shop': dict(db='theirs')})))
check('no projects at all', 'has no projects' in run(FakeGoogle(projects={})))
check('terms not accepted', 'accept its Firebase terms' in run(FakeGoogle(terms=1), '1'))
check('a project that needs help switching on', 'ALL DONE' in run(FakeGoogle(usage_off=1), '1'))
print('All setup checks passed.')
