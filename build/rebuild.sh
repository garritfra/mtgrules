#!/bin/sh
# Rebuild all generated data from the official sources and run every check.
#   build/rebuild.sh           fetch sources + rebuild + test
#   build/rebuild.sh --offline reuse build/all-cards.jsonl.gz and build/cr.txt
# Used by the weekly GitHub Action (.github/workflows/data-refresh.yml) and locally.
set -e
cd "$(dirname "$0")"
if [ "$1" != "--offline" ]; then
  python3 fetch_sources.py --cr || echo "WARN: could not fetch the Comprehensive Rules – keeping app/data/rules.json"
  python3 fetch_sources.py --cards
fi
[ -f cr.txt ] && python3 parse_cr.py cr.txt ../app/data/rules.json
python3 build_data.py all-cards.jsonl.gz
python3 symbols.py
python3 build_seo.py
python3 sw_version.py
node test.js
node test_concepts.js
node check_locales.js
node check_css.js
node check_worker.mjs
