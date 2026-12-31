#!/bin/bash
# Puts the download page together, with the guide and the files both use. Run by .github/workflows/site.yml.
# To look at it yourself: bash site/build.sh /tmp/site && python3 -m http.server -d /tmp/site
set -euo pipefail
out=${1:?where should it go}
cd "$(dirname "$0")/.."
mkdir -p "$out/guide" "$out/friend" "$out/app/static" "$out/brand/screens"
cp site/index.html site/site.css site/site.js "$out/"
cp site/friend.html "$out/friend/index.html"
cp guide/index.html "$out/guide/"
cp site/get.sh "$out/"
cp app/static/{inter.woff2,inter-tight.woff2,jetbrains-mono.woff2,glow.png,favicon.svg,icon-app-256.png} "$out/app/static/"
cp brand/screens/{overview.png,phone.png,clip.mp4,clip.png,link.png} "$out/brand/screens/"
# the demo: the panel's own page, with a pretend server behind it. Its addresses are made relative, because the site is in a folder.
mkdir -p "$out/demo/skins"
cp app/static/*.{js,css,woff2,svg} app/static/{glow,icon-180}.png app/static/patch-notes.md desktop/demo.{js,json} "$out/demo/"
cp desktop/skins/*.png "$out/demo/skins/"
rm -f "$out/demo/sw.js"
: > "$out/demo/names.js"
: > "$out/demo/commands.js"  # a real server makes these lists. the demo's few commands are in demo.js
version=$(sed -n 's/^## \([0-9][0-9.]*\): .*/\1/p' app/static/patch-notes.md | head -n 1)
sed -i "s/\"version\":\"demo\"/\"version\":\"$version, a demo\"/g" "$out/demo/demo.json"
sed -i "s/current: 'demo', newest/current: '$version', newest/" "$out/demo/demo.js"
grep -q "\"$version, a demo\"" "$out/demo/demo.json" || { echo "the demo doesn't say its version"; exit 1; }
sed -E -e 's/@NAME@/demo/g' -e '/apple-touch-startup-image|rel="manifest"/d' -e 's/(href|src)="\/([^"]*)"/\1="\2"/g' \
  -e 's#<title>[^<]*</title>#<title>classypanel demo</title>#' -e 's#<script src="minecraft.js">#<script src="demo.js" data-home="../"></script>\n&#' app/static/index.html > "$out/demo/index.html"
sed -i -E "s#url\((['\"]?)/#url(\1#g" "$out/demo/style.css"
grep -q 'demo.js' "$out/demo/index.html" || { echo "the demo has no pretend server"; exit 1; }
# everything the pages point at has to be there
missing=0
while IFS= read -r file; do [ -e "$out/$file" ] || { echo "missing: $file"; missing=1; }; done < <(
  sed -E 's#https://github.com/[^"]*##g' "$out/index.html" "$out/site.css" "$out/friend/index.html" "$out/guide/index.html" | grep -oE '(app/static|brand/screens)/[A-Za-z0-9._-]+' | sort -u)
exit "$missing"
