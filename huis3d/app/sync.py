"""Huis 3D sync: kopieert de map www/ uit een (privé) GitHub-repo naar /homeassistant/www/huis3d."""
import io, json, os, shutil, tarfile, time, urllib.request, urllib.error

OPTS = json.load(open('/data/options.json'))
TOKEN = OPTS.get('github_token', '').strip()
REPO = OPTS.get('repository', 'Boendy/ha-huis3d').strip()
BRANCH = OPTS.get('branch', 'main').strip()
INTERVAL = int(OPTS.get('interval_minutes', 10)) * 60
DEST = '/homeassistant/www/huis3d'
STATE = '/data/last_sha'


def api(path, raw=False):
    req = urllib.request.Request('https://api.github.com' + path, headers={
        'Authorization': f'Bearer {TOKEN}', 'Accept': 'application/vnd.github+json',
        'User-Agent': 'huis3d-sync', 'X-GitHub-Api-Version': '2022-11-28'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    return data if raw else json.loads(data)


def sync():
    sha = api(f'/repos/{REPO}/commits/{BRANCH}')['sha']
    last = open(STATE).read().strip() if os.path.exists(STATE) else ''
    if sha == last and os.path.isdir(DEST):
        return False
    blob = api(f'/repos/{REPO}/tarball/{sha}', raw=True)
    tmp = DEST + '.tmp'
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    n = 0
    with tarfile.open(fileobj=io.BytesIO(blob), mode='r:gz') as tf:
        for m in tf.getmembers():
            parts = m.name.split('/', 2)  # <root>/www/<pad>
            if len(parts) < 3 or parts[1] != 'www' or not m.isfile():
                continue
            rel = os.path.normpath(parts[2])
            if rel.startswith('..') or os.path.isabs(rel):
                continue
            out = os.path.join(tmp, rel)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with tf.extractfile(m) as src, open(out, 'wb') as dst:
                shutil.copyfileobj(src, dst)
            n += 1
    with open(os.path.join(tmp, 'version.txt'), 'w') as f:
        f.write(sha)
    shutil.rmtree(DEST, ignore_errors=True)
    os.rename(tmp, DEST)
    open(STATE, 'w').write(sha)
    print(f'Bijgewerkt naar {sha[:7]}: {n} bestanden in {DEST}', flush=True)
    return True


if not TOKEN:
    print('Geen github_token ingesteld. Vul een fine-grained token in (alleen lezen, Contents) en herstart.', flush=True)
while True:
    if TOKEN:
        try:
            sync()
        except urllib.error.HTTPError as e:
            print(f'GitHub gaf fout {e.code}: controleer token en repository ({REPO}).', flush=True)
        except Exception as e:  # noqa
            print(f'Sync mislukt: {e}', flush=True)
    time.sleep(INTERVAL)
