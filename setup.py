"""Sets up everything Forge needs for accounts and groups, in your own free Google project:
a private database in London, the privacy rules, Sign in with Google, and the Monday reminder.

From a phone or computer, open this and press play:
  https://colab.research.google.com/github/youngdamon-a11y/forge/blob/main/setup.ipynb
Or in Google Cloud Shell:
  curl -sL https://youngdamon-a11y.github.io/forge/go | bash

It lists your Google projects and only offers ones that no other app keeps its data or sign-in in.
Nothing already in a project is deleted, and it's safe to run again: it skips whatever is already done.
"""
import json
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

APP = 'https://youngdamon-a11y.github.io/forge/'
RULES = 'https://raw.githubusercontent.com/youngdamon-a11y/forge/main/firestore.rules'
RULES_MARK = 'Who can see what in Forge'
APP_NAME = 'Forge gym app'  # Marks a project this has already started on.
FIREBASE = 'https://firebase.googleapis.com/'
FIRESTORE = 'https://firestore.googleapis.com/v1/'
RULES_API = 'https://firebaserules.googleapis.com/v1/'
IDENTITY = 'https://identitytoolkit.googleapis.com/'
USAGE = 'https://serviceusage.googleapis.com/v1/'
IAM = 'https://iam.googleapis.com/v1/'
SERVICES = ['firebase', 'firestore', 'firebaserules', 'identitytoolkit', 'iam', 'iamcredentials', 'sts']
# The one thing allowed to send Monday reminders: this workflow, in this repository, on its main branch.
REPO = '1514023170'
WORKFLOW = 'youngdamon-a11y/forge/.github/workflows/monday.yml@refs/heads/main'


class Stop(Exception):
    """Something the person needs to read, in words."""


class Refused(Exception):
    def __init__(self, status, text):
        super().__init__(f'{status} {text[:600]}')
        self.status, self.text = status, text

    @property
    def switched_off(self):
        return 'SERVICE_DISABLED' in self.text or 'has not been used in project' in self.text


def sign_in():
    """Returns a function that gives a working Google token."""
    try:
        from google.colab import auth
    except ImportError:
        def token():
            got = subprocess.run(['gcloud', 'auth', 'print-access-token'], capture_output=True, text=True)
            if got.returncode:
                raise Stop("Google isn't signed in here. Tap Authorize if a box asks, then run this again.")
            return got.stdout.strip()
        token()
        return token
    print('Google will ask you to allow this. Tap Allow.')
    auth.authenticate_user()
    import google.auth
    import google.auth.transport.requests
    creds, _ = google.auth.default(scopes=['https://www.googleapis.com/auth/cloud-platform'])

    def token():
        if not creds.valid:
            creds.refresh(google.auth.transport.requests.Request())
        return creds.token
    return token


class Google:
    def __init__(self, token):
        self.token = token

    def call(self, method, url, body=None, project=None):
        headers = {'authorization': f'Bearer {self.token()}', 'content-type': 'application/json'}
        if project:
            headers['x-goog-user-project'] = project
        request = urllib.request.Request(url, method=method, headers=headers, data=None if body is None else json.dumps(body).encode())
        try:
            with urllib.request.urlopen(request, timeout=60) as reply:
                return json.loads(reply.read() or b'{}')
        except urllib.error.HTTPError as e:
            raise Refused(e.code, e.read().decode(errors='replace')) from None

    def patiently(self, *args, **kw):
        """A service that was only just switched on can say it's off for a minute or two."""
        for wait in (5, 10, 15, 20, 30, 30, None):
            try:
                return self.call(*args, **kw)
            except Refused as e:
                if wait is None or not (e.switched_off or e.status in (429, 500, 503)):
                    raise
                time.sleep(wait)

    def finish(self, base, operation, project):
        """Waits for a job Google does in the background."""
        for _ in range(90):
            if operation.get('done') or '/' not in operation.get('name', ''):
                break
            time.sleep(2)
            operation = self.patiently('GET', base + operation['name'], project=project)
        else:
            raise Stop('Google is taking a long time. Wait a few minutes, then run this again.')
        if 'error' in operation:
            raise Refused(operation['error'].get('code', 0), json.dumps(operation['error']))
        return operation.get('response', {})

    def every(self, url, key, **kw):
        out, page = [], ''
        while True:
            got = self.call('GET', url + ('&' if '?' in url else '?') + urllib.parse.urlencode({'pageSize': 100, 'pageToken': page}), **kw)
            out += got.get(key, [])
            page = got.get('nextPageToken')
            if not page:
                return out


def projects(g):
    try:
        found = g.every('https://cloudresourcemanager.googleapis.com/v1/projects?filter=lifecycleState%3AACTIVE', 'projects')
    except Refused:
        got = subprocess.run(['gcloud', 'projects', 'list', '--format=json'], capture_output=True, text=True)
        if got.returncode:
            raise Stop("Couldn't list your Google projects.\n" + got.stderr[-600:]) from None
        found = [p for p in json.loads(got.stdout) if p.get('lifecycleState', 'ACTIVE') == 'ACTIVE']
    return [(p['projectId'], p.get('name') or p['projectId']) for p in found if not p['projectId'].startswith('sys-')]


def forge_app(g, project):
    apps = g.every(f'{FIREBASE}v1beta1/projects/{project}/webApps', 'apps', project=project)
    return next((a['appId'] for a in apps if a.get('displayName') == APP_NAME), None)


def databases(g, project):
    return g.call('GET', f'{FIRESTORE}projects/{project}/databases', project=project).get('databases', [])


def check(g, project):
    """Says whether Forge can use a project without disturbing another app. When in doubt, the answer is no."""
    try:
        if forge_app(g, project):
            return 'started', ''
    except Refused:
        pass  # Not a Firebase project yet, which is fine.
    try:
        if databases(g, project):
            return 'no', 'it already has a database'
    except Refused as e:
        if not e.switched_off:
            return 'no', "couldn't check it"
    try:
        g.call('GET', f'{IDENTITY}admin/v2/projects/{project}/config', project=project)
        return 'no', 'people already sign in to an app here'
    except Refused as e:
        if e.status != 404 and not e.switched_off:
            return 'no', "couldn't check it"
    try:
        if g.call('GET', f'https://cloudbilling.googleapis.com/v1/projects/{project}/billingInfo', project=project).get('billingEnabled'):
            return 'yes', ' (billing is on: avoid)'
    except Refused:
        pass
    return 'yes', ''


def choose(g):
    """Returns the project to use, and whether an earlier run already started on it."""
    print('Looking at your Google projects...')
    mine = projects(g)
    if not mine:
        raise Stop('This Google account has no projects. Create one called Forge at https://console.firebase.google.com, then run this again.')
    with ThreadPoolExecutor(6) as pool:
        results = list(zip(mine, pool.map(lambda p: check(g, p[0]), mine)))
    for (project, _), (answer, _) in results:
        if answer == 'started':
            print(f'Carrying on with {project}.')
            return project, True
    good = [(p, note) for p, (answer, note) in results if answer == 'yes']
    print()
    if not good:
        for (_, name), (_, note) in results:
            print(f'- {name}: {note}')
        raise Stop('None of these can be used safely. Send Claude a screenshot of this list.')
    print('Forge can use one of these:\n')
    for i, ((project, name), note) in enumerate(good, 1):
        print(f'  {i}. {name}{note}\n     {project}')
    if len(good) < len(results):
        print(f"\n({len(results) - len(good)} hidden: in use, or couldn't be checked)")
    print("\nPick one you don't use any more.\nNothing in it gets deleted.")
    while True:
        pick = input('Type its number: ').strip()
        if pick.isdigit() and 1 <= int(pick) <= len(good):
            return good[int(pick) - 1][0][0], False
        print('Type a number from the list.')


def email_of(g):
    try:
        return g.call('GET', 'https://www.googleapis.com/oauth2/v3/userinfo').get('email')
    except Refused:
        got = subprocess.run(['gcloud', 'config', 'get-value', 'account'], capture_output=True, text=True).stdout.strip()
        return got if '@' in got else None


def publish_rules(g, project):
    with urllib.request.urlopen(RULES, timeout=60) as reply:
        text = reply.read().decode()
    ruleset = g.patiently('POST', f'{RULES_API}projects/{project}/rulesets', {'source': {'files': [{'name': 'firestore.rules', 'content': text}]}}, project=project)['name']
    release = {'name': f'projects/{project}/releases/cloud.firestore', 'rulesetName': ruleset}
    try:
        g.call('PATCH', RULES_API + release['name'], {'release': release}, project=project)
    except Refused as e:
        if e.status != 404:
            raise
        g.call('POST', f'{RULES_API}projects/{project}/releases', release, project=project)


def settle(g, *args, **kw):
    """Something only just made can look missing for a few seconds."""
    for wait in (3, 5, 10, 15, 20, None):
        try:
            return g.patiently(*args, **kw)
        except Refused as e:
            if wait is None or e.status not in (400, 404):
                raise
            time.sleep(wait)


def allow_reminders(g, project):
    """Lets Forge's own GitHub job sign in to send the Monday reminder, without a password stored anywhere.
    The account it uses has no powers in the project. The privacy rules let it see where to send reminders, and nothing else."""
    number = g.patiently('GET', f'{FIREBASE}v1beta1/projects/{project}', project=project)['projectNumber']
    robot = f'forge-monday@{project}.iam.gserviceaccount.com'
    pools = f'projects/{number}/locations/global/workloadIdentityPools'
    provider = {
        'displayName': 'Forge reminders',
        'oidc': {'issuerUri': 'https://token.actions.githubusercontent.com'},
        'attributeMapping': {'google.subject': 'assertion.sub', 'attribute.repository_id': 'assertion.repository_id'},
        'attributeCondition': f"assertion.repository_id == '{REPO}' && assertion.workflow_ref == '{WORKFLOW}'",
    }

    def make(url, body, job=True):
        try:
            made = settle(g, 'POST', IAM + url, body, project=project)
            if job:
                g.finish(IAM, made, project)
            return True
        except Refused as e:
            if e.status != 409:
                raise
            return False  # Already there from an earlier run.

    make(f'projects/{project}/serviceAccounts', {'accountId': 'forge-monday', 'serviceAccount': {'displayName': 'Forge Monday reminders'}}, job=False)
    make(f'{pools}?workloadIdentityPoolId=forge-github', {'displayName': 'Forge on GitHub'})
    if not make(f'{pools}/forge-github/providers?workloadIdentityPoolProviderId=reminders', provider):
        job = g.patiently('PATCH', f'{IAM}{pools}/forge-github/providers/reminders?updateMask=attributeMapping,attributeCondition,oidc', provider, project=project)
        g.finish(IAM, job, project)
    settle(g, 'POST', f'{IAM}projects/{project}/serviceAccounts/{robot}:setIamPolicy', {'policy': {'bindings': [
        {'role': 'roles/iam.workloadIdentityUser', 'members': [f'principalSet://iam.googleapis.com/{pools}/forge-github/attribute.repository_id/{REPO}']},
        {'role': 'roles/iam.serviceAccountTokenCreator', 'members': [f'serviceAccount:{robot}']},
    ]}}, project=project)


def signs_in(g, project):
    """True when an earlier run already finished turning on Sign in with Google. It's left alone then."""
    try:
        held = g.call('GET', f'{FIRESTORE}projects/{project}/databases/(default)/documents/public/app', project=project)
        return bool(held['fields']['clientId']['stringValue'])
    except (Refused, KeyError):
        return False


def not_ours(g, project):
    """True when the database's rules were written by someone else."""
    try:
        ruleset = g.call('GET', f'{RULES_API}projects/{project}/releases/cloud.firestore', project=project)['rulesetName']
        files = g.call('GET', RULES_API + ruleset, project=project)['source']['files']
        return not any(RULES_MARK in f.get('content', '') for f in files)
    except Refused as e:
        if e.status == 404:
            return False
        raise


def set_up(g, project, started):
    print(f'\nSetting up {project}. This takes a minute or two.')
    print('1 of 6  Switching on what it needs')
    wanted = ('POST', f'{USAGE}projects/{project}/services:batchEnable', {'serviceIds': [f'{s}.googleapis.com' for s in SERVICES]})
    payer = project
    try:
        job = g.call(*wanted, project=payer)
    except Refused:
        payer = None  # Some projects can't answer for themselves until something is switched on.
        job = g.call(*wanted)
    g.finish(USAGE, job, payer)

    print('2 of 6  Registering the app')
    try:
        g.patiently('GET', f'{FIREBASE}v1beta1/projects/{project}', project=project)
    except Refused as e:
        if e.status not in (403, 404):
            raise
        try:
            g.finish(f'{FIREBASE}v1beta1/', g.call('POST', f'{FIREBASE}v1beta1/projects/{project}:addFirebase', {}, project=project), project)
        except Refused as e:
            if re.search(r'terms of service|\btos\b', e.text, re.I) or e.status == 403:
                raise Stop('Google wants you to accept its Firebase terms first. Open https://console.firebase.google.com/?forceCheckTos=true, accept them, then run this again.\n\n' + str(e)) from None
            raise
    # A last look before touching anything, now that the database service can answer for certain.
    for wait in (5, 10, 15, 20, 30, 30, None):
        try:
            existing = databases(g, project)
            break
        except Refused as e:
            if wait is None or not e.switched_off:
                raise
            time.sleep(wait)
    if existing and (not started or not_ours(g, project)):
        raise Stop('This project already has a database that something else uses, so nothing in it was changed. Run this again and pick another.')
    app = forge_app(g, project)
    if not app:
        g.finish(f'{FIREBASE}v1beta1/', g.patiently('POST', f'{FIREBASE}v1beta1/projects/{project}/webApps', {'displayName': APP_NAME}, project=project), project)
        app = forge_app(g, project)

    print('3 of 6  Updating the privacy rules' if existing else '3 of 6  Creating your database in London')
    if not existing:
        job = g.patiently('POST', f'{FIRESTORE}projects/{project}/databases?databaseId=(default)', {'type': 'FIRESTORE_NATIVE', 'locationId': 'europe-west2', 'databaseEdition': 'STANDARD'}, project=project)
        g.finish(FIRESTORE, job, project)
    publish_rules(g, project)

    if existing and signs_in(g, project):
        print('4 of 6  Sign in with Google is already on')
        print('5 of 6  Nothing to check')
    else:
        turn_on_google(g, project, app)
    print('6 of 6  Allowing Monday reminders')
    allow_reminders(g, project)


def turn_on_google(g, project, app):
    print('4 of 6  Turning on Sign in with Google')
    google = {'publicDisplayName': 'Forge', 'oauthRedirectUris': [APP]}
    email = email_of(g)
    if email:
        google['customerSupportEmail'] = email
    job = g.patiently('POST', f'{FIREBASE}v1alpha/firebase:provisionFirebaseApp', {
        'appNamespace': app, 'parent': f'projects/{project}', 'webInput': {},
        'firebaseAuthInput': {'googleSigninProviderMode': 'PROVIDER_ENABLED', 'googleSigninProviderConfig': google},
    }, project=project)
    g.finish(f'{FIREBASE}v1beta1/', job, project)

    print('5 of 6  Checking it')
    key = g.call('GET', f'{FIREBASE}v1beta1/projects/-/webApps/{app}/config', project=project)['apiKey']
    client = ''
    for _ in range(10):
        try:
            asked = urllib.request.Request(f'{IDENTITY}v1/accounts:createAuthUri?key={key}', headers={'content-type': 'application/json'},
                                           data=json.dumps({'providerId': 'google.com', 'continueUri': f'https://{project}.firebaseapp.com'}).encode())
            with urllib.request.urlopen(asked, timeout=60) as reply:
                found = re.search(r'\d+-[a-z0-9]+\.apps\.googleusercontent\.com', reply.read().decode())
        except urllib.error.HTTPError:
            found = None
        if found:
            client = found[0]
            break
        time.sleep(5)
    # These say which project the app talks to. They're public in any web app, and nothing here is personal.
    # Keeping them where the app's builder can read them saves copying long codes off a phone.
    g.patiently('PATCH', f'{FIRESTORE}projects/{project}/databases/(default)/documents/public/app',
                {'fields': {k: {'stringValue': v} for k, v in (('apiKey', key), ('appId', app), ('clientId', client))}}, project=project)


def main():
    try:
        g = Google(sign_in())
        project, started = choose(g)
        set_up(g, project, started)
        print(f'\nALL DONE. Tell Claude this name:\n\n    {project}\n')
    except Stop as e:
        print(f'\n{e}')
    except (Refused, OSError, KeyError) as e:
        print(f'\nIt stopped before the end. Send Claude a screenshot of this:\n\n{type(e).__name__}: {e}')


main()
