#!/usr/bin/env bash
# Extract the uploaded upstream zips into servers/ for a full monorepo collage.
# Run from the omni-mcp repository root:
#   bash scripts/extract-toolkits.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

extract_zip() {
  local zip_name="$1"
  local dest="$2"
  local inner_dir="$3"

  if [[ ! -f "$zip_name" ]]; then
    echo "[skip] $zip_name not found"
    return 0
  fi

  echo "[extract] $zip_name -> $dest"
  rm -rf /tmp/omni-extract-$$ "$dest.tmp"
  mkdir -p /tmp/omni-extract-$$
  unzip -q -o "$zip_name" -d /tmp/omni-extract-$$

  mkdir -p "$dest.tmp"
  # Prefer the nested folder GitHub puts in source zips
  if [[ -d "/tmp/omni-extract-$$/$inner_dir" ]]; then
    cp -a "/tmp/omni-extract-$$/$inner_dir/." "$dest.tmp/"
  else
    cp -a /tmp/omni-extract-$$/. "$dest.tmp/"
  fi

  # Preserve our OmniMCP meta files if already present
  for meta in README.md SOURCE.md; do
    if [[ -f "$dest/$meta" && ! -f "$dest.tmp/$meta" ]]; then
      cp "$dest/$meta" "$dest.tmp/$meta"
    fi
  done

  rm -rf "$dest"
  mv "$dest.tmp" "$dest"
  rm -rf /tmp/omni-extract-$$
  echo "[ok] $dest"
}

extract_zip "e2b-sandbox-mcp-main.zip" "servers/e2b-sandbox" "e2b-sandbox-mcp-main"
extract_zip "termux-mcp-main.zip" "servers/termux" "termux-mcp-main"

# Normalize e2b package name for the monorepo
if [[ -f servers/e2b-sandbox/package.json ]]; then
  node -e "
    const fs = require('fs');
    const p = 'servers/e2b-sandbox/package.json';
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    j.name = '@omnimcp/server-e2b-sandbox';
    j.omnimcp = { appId: 'e2b-sandbox', upstream: 'https://github.com/zema-tech/e2b-sandbox-mcp' };
    fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
  " 2>/dev/null || true
fi

echo
echo "Done. Next:"
echo "  cd servers/e2b-sandbox && npm install && npm run build"
echo "  # termux builds on Android/Termux: see servers/termux/README.md"
