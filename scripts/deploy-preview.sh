#!/usr/bin/env bash
# Build examples/demo.md, docs/index.md and fand/fec2026 with this checkout of
# glide and deploy them to a Cloudflare Worker (static assets only):
#   https://<name>.<subdomain>.workers.dev/demo/
#   https://<name>.<subdomain>.workers.dev/docs/
#   https://<name>.<subdomain>.workers.dev/fec2026/
#
# Usage: scripts/deploy-preview.sh [worker-name]   (default: glide-preview)
# Needs CLOUDFLARE_API_TOKEN (Workers Scripts: Edit), and CLOUDFLARE_ACCOUNT_ID
# if the token can see more than one account. DRY_RUN=1 builds and prints
# the deploy command without running it.
#
# fec2026 is cloned into a temp dir and only that copy is changed: it gets a
# template.html in place of its scripts/prepare-glide.mjs patch.
set -euo pipefail

name="${1:-glide-preview}"
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
site="$work/site"
cli="$root/dist/cli.js"

pnpm -C "$root" build >/dev/null

node "$cli" build -o "$site/demo" "$root/examples/demo.md"
node "$cli" build -o "$site/docs" "$root/docs/index.md"

git clone -q --depth 1 https://github.com/fand/fec2026 "$work/fec2026"
fec="$work/fec2026"
{
  printf '<!doctype html>\n<html lang="ja">\n  <head>\n    <meta name="glide">\n'
  printf '    <link rel="author" href="https://www.hatena.ne.jp/amagitakayosi/" />\n  </head>\n  <body>\n'
  sed 's/^/    /' "$fec/styles/loader-bootstrap.html"
  printf '    <div id="glide-root"></div>\n  </body>\n</html>\n'
} >"$fec/template.html"
# Add `template:` right after the frontmatter's opening line.
awk 'NR == 1 && $0 == "---" { print; print "template: ./template.html"; next } { print }' \
  "$fec/slide.md" >"$fec/slide.tmp" && mv "$fec/slide.tmp" "$fec/slide.md"
node "$cli" build -o "$site/fec2026" "$fec/slide.md"

sha="$(git -C "$root" rev-parse --short HEAD)"
cat >"$site/index.html" <<EOF
<!doctype html>
<meta charset="utf-8" />
<title>glide preview</title>
<style>body { font: 16px/1.6 sans-serif; margin: 3em; background: #1e1e2e; color: #cdd6f4; } a { color: #89b4fa; }</style>
<h1>glide preview (${sha})</h1>
<ul>
  <li><a href="./demo/">examples/demo.md</a></li>
  <li><a href="./docs/">docs/index.md</a> (the docs)</li>
  <li><a href="./fec2026/">fec2026</a> (with a template.html instead of prepare-glide.mjs)</li>
</ul>
EOF

${DRY_RUN:+echo} npx -y wrangler@4 deploy --assets "$site" --name "$name" --compatibility-date 2026-12-01
