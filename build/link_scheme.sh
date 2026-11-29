#!/bin/sh
# Switch the link format of generated links and deploy.
#   build/link_scheme.sh slug   -> #/card/lava-axe        (default since v0.4)
#   build/link_scheme.sh name   -> #/card/Lava%20Axe      (v0.3 and older)
# Both formats are always understood, so shared links keep working either way.
set -e
cd "$(dirname "$0")/.."
case "$1" in slug|name) ;; *) echo "usage: $0 slug|name"; grep -o "const LINKS = '[a-z]*'" app/app.js; exit 1;; esac
sed -i "s/^const LINKS = '[a-z]*';/const LINKS = '$1';/" app/app.js
grep -q "^const LINKS = '$1';" app/app.js
# new service-worker cache name so phones pick up the change on the next start
sed -i "s/^const V = 'rb-\([0-9.]*\)\(-[a-z]*\)\?';/const V = 'rb-\1-$1';/" app/sw.js
git add app/app.js app/sw.js
git commit -qm "Link scheme: $1" || true
rsync -a --delete app/ /srv/mtg/
echo "link scheme: $1 (deployed)"
