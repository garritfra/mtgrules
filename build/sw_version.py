"""Service-worker cache version = hash of everything the app ships.
Any change to app/ (code, data, locales) gives a new cache name, so phones pick up the update –
no manual "bump V" anymore.

Usage: python3 build/sw_version.py          write the hash into app/sw.js
       python3 build/sw_version.py --check  exit 1 if app/sw.js is out of date (CI)
"""
import hashlib, os, re, sys

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
SW = os.path.join(APP, 'sw.js')


def app_hash():
    h = hashlib.sha256()
    for root, dirs, files in os.walk(APP):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.'))
        for f in sorted(files):
            p = os.path.join(root, f)
            if os.path.abspath(p) == os.path.abspath(SW) or f.startswith('.'): continue
            h.update(os.path.relpath(p, APP).replace(os.sep, '/').encode() + b'\0')
            h.update(open(p, 'rb').read())
    return h.hexdigest()[:10]


sw = open(SW, encoding='utf-8').read()
want = "const V = 'rb-%s';" % app_hash()
cur = re.search(r"^const V = '[^']*';", sw, re.M).group(0)
if '--check' in sys.argv:
    if cur != want:
        print(f'app/sw.js is stale: {cur} – run python3 build/sw_version.py'); sys.exit(1)
    print('sw version ok:', cur)
else:
    open(SW, 'w', encoding='utf-8').write(sw.replace(cur, want, 1))
    print(want)
