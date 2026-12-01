#!/bin/sh
# Switch the link format of generated links (commit + push = deploy via Cloudflare).
#   build/link_scheme.sh slug   -> /card/lava-axe        (default since v0.4)
#   build/link_scheme.sh name   -> /card/Lava%20Axe      (v0.3 and older)
# Both formats are always understood, so shared links keep working either way.
set -e
cd "$(dirname "$0")/.."
F=app/src/config.js
case "$1" in slug|name) ;; *) echo "usage: $0 slug|name"; grep -o "const LINKS = '[a-z]*'" $F; exit 1;; esac
sed -i "s/^export const LINKS = '[a-z]*';/export const LINKS = '$1';/" $F
grep -q "^export const LINKS = '$1';" $F
# new service-worker cache name so phones pick up the change on the next start
node build/sw_version.js --write
git add $F app/sw.js
git commit -qm "Link scheme: $1" || true
git push -q
echo "link scheme: $1 (pushed – Cloudflare deploys main)"
