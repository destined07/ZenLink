#!/usr/bin/env bash
# Renders one review still per scene. Usage: ./render_stills.sh
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p renders/stills
frames=(
  "01-intro:150"
  "02-value:350"
  "03-problem:530"
  "04-workspace:760"
  "05-cards:960"
  "06-typo:1118"
  "07-workflow:1360"
  "08-dark-showcase:1550"
  "09-ecosystem:1720"
  "10-differentiator:1840"
  "11-proof:2005"
  "12-outro:2136"
)
for entry in "${frames[@]}"; do
  name="${entry%%:*}"
  f="${entry##*:}"
  echo "→ $name (frame $f)"
  npx remotion still src/index.ts ZenLinkPromo "renders/stills/$name.png" --frame="$f" --log=error >/dev/null
done
echo "done: renders/stills"
