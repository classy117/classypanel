#!/bin/bash
# Puts the download page together, with the guide and the files both use. Run by .github/workflows/site.yml.
# To look at it yourself: bash site/build.sh /tmp/site && python3 -m http.server -d /tmp/site
set -euo pipefail
out=${1:?where should it go}
cd "$(dirname "$0")/.."
mkdir -p "$out/guide" "$out/app/static" "$out/brand/screens"
cp site/index.html "$out/"
cp guide/index.html "$out/guide/"
cp app/static/{inter.woff2,inter-tight.woff2,jetbrains-mono.woff2,glow.png,favicon.svg,icon-app-256.png} "$out/app/static/"
cp brand/screens/{overview,phone}.png "$out/brand/screens/"
# everything the pages point at has to be there
missing=0
while IFS= read -r file; do [ -e "$out/$file" ] || { echo "missing: $file"; missing=1; }; done < <(
  sed -E 's#https://github.com/[^"]*##g' "$out/index.html" "$out/guide/index.html" | grep -oE '(app/static|brand/screens)/[A-Za-z0-9._-]+' | sort -u)
exit "$missing"
