#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:---check}"
MANIFEST="${2:-$SCRIPT_DIR/vendure-repos.manifest}"

JEWELLERY_PRICE_SRC="/home/shubash/vendure-jewellery-price"
JEWELRY_TEMPLATE="/home/shubash/vendure-jewelry-shared-template"
FASHION_TEMPLATE="/home/shubash/vendure-fashion-shared-template"

if [[ ! -f "$MANIFEST" ]]; then
  echo "ERROR: Manifest not found at $MANIFEST" >&2
  exit 1
fi

declare -a JEWELRY_REPOS=()
declare -a FASHION_REPOS=()
declare -a ALL_REPOS=()

while IFS='|' read -r vertical repo_path; do
  [[ -z "${vertical// }" || "${vertical:0:1}" == "#" ]] && continue
  if [[ ! -d "$repo_path" ]]; then
    echo "WARN: Skipping missing repo path: $repo_path" >&2
    continue
  fi
  ALL_REPOS+=("$repo_path")
  if [[ "$vertical" == "jewelry" ]]; then
    JEWELRY_REPOS+=("$repo_path")
  elif [[ "$vertical" == "fashion" ]]; then
    FASHION_REPOS+=("$repo_path")
  else
    echo "WARN: Unknown vertical '$vertical' for $repo_path" >&2
  fi
done < "$MANIFEST"

if [[ "$MODE" == "--sync" ]]; then
  echo "Syncing vendure-jewellery-price -> jewelry repos..."
  for target in "${JEWELRY_REPOS[@]}"; do
    cp -r "$JEWELLERY_PRICE_SRC/src/." "$target/apps/packages/jewellery-price/src/"
    cp -r "$JEWELLERY_PRICE_SRC/test/." "$target/apps/packages/jewellery-price/test/"
    cp "$JEWELLERY_PRICE_SRC/README.md" "$target/apps/packages/jewellery-price/README.md"
  done

  echo "Syncing control-panel-bridge -> all manifest Vendure repos..."
  for target in "${ALL_REPOS[@]}"; do
    [[ "$target" == "$FASHION_TEMPLATE" ]] && continue
    rm -rf "$target/apps/server/src/plugins/control-panel-bridge"
    cp -r "$FASHION_TEMPLATE/apps/server/src/plugins/control-panel-bridge" "$target/apps/server/src/plugins/control-panel-bridge"
  done

  echo "Syncing vertical bridge plugins -> dedicated client forks..."
  for target in "${JEWELRY_REPOS[@]}"; do
    [[ "$target" == "$JEWELRY_TEMPLATE" ]] && continue
    rm -rf "$target/apps/server/src/plugins/rupokar-jewelry-bridge"
    cp -r "$JEWELRY_TEMPLATE/apps/server/src/plugins/rupokar-jewelry-bridge" "$target/apps/server/src/plugins/rupokar-jewelry-bridge"
  done
  for target in "${FASHION_REPOS[@]}"; do
    [[ "$target" == "$FASHION_TEMPLATE" ]] && continue
    if [[ -d "$FASHION_TEMPLATE/apps/server/src/plugins/artisanflow-bridge" ]]; then
      rm -rf "$target/apps/server/src/plugins/artisanflow-bridge"
      cp -r "$FASHION_TEMPLATE/apps/server/src/plugins/artisanflow-bridge" "$target/apps/server/src/plugins/artisanflow-bridge"
    fi
  done
fi

echo "Checking plugin parity across ${#ALL_REPOS[@]} manifest Vendure repositories..."
for target in "${JEWELRY_REPOS[@]}"; do
  diff -rq "$JEWELLERY_PRICE_SRC/src" "$target/apps/packages/jewellery-price/src"
  diff -q "$JEWELLERY_PRICE_SRC/README.md" "$target/apps/packages/jewellery-price/README.md"
done
for target in "${ALL_REPOS[@]}"; do
  [[ "$target" == "$FASHION_TEMPLATE" ]] && continue
  diff -rq "$FASHION_TEMPLATE/apps/server/src/plugins/control-panel-bridge" "$target/apps/server/src/plugins/control-panel-bridge"
done
for target in "${JEWELRY_REPOS[@]}"; do
  [[ "$target" == "$JEWELRY_TEMPLATE" ]] && continue
  diff -rq "$JEWELRY_TEMPLATE/apps/server/src/plugins/rupokar-jewelry-bridge" "$target/apps/server/src/plugins/rupokar-jewelry-bridge"
done
for target in "${FASHION_REPOS[@]}"; do
  [[ "$target" == "$FASHION_TEMPLATE" ]] && continue
  if [[ -d "$FASHION_TEMPLATE/apps/server/src/plugins/artisanflow-bridge" ]]; then
    diff -rq "$FASHION_TEMPLATE/apps/server/src/plugins/artisanflow-bridge" "$target/apps/server/src/plugins/artisanflow-bridge"
  fi
done
echo "OK: zero plugin drift detected."
