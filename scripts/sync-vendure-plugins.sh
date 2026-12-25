#!/usr/bin/env bash
set -euo pipefail

MODE="${1:---check}"

JEWELLERY_PRICE_SRC="/home/shubash/vendure-jewellery-price"
JEWELRY_TEMPLATE="/home/shubash/vendure-jewelry-template"
MUKTAJEWELLERS="/home/shubash/vendure-muktajewellers"
FASHION_TEMPLATE="/home/shubash/vendure-fashion-template"
COUTUREBEYOND="/home/shubash/vendure-couturebeyond"

if [[ "$MODE" == "--sync" ]]; then
  echo "Syncing vendure-jewellery-price -> templates & client forks..."
  cp -r "$JEWELLERY_PRICE_SRC/src/." "$JEWELRY_TEMPLATE/apps/packages/jewellery-price/src/"
  cp -r "$JEWELLERY_PRICE_SRC/test/." "$JEWELRY_TEMPLATE/apps/packages/jewellery-price/test/"
  cp "$JEWELLERY_PRICE_SRC/README.md" "$JEWELRY_TEMPLATE/apps/packages/jewellery-price/README.md"
  cp -r "$JEWELLERY_PRICE_SRC/src/." "$MUKTAJEWELLERS/apps/packages/jewellery-price/src/"
  cp -r "$JEWELLERY_PRICE_SRC/test/." "$MUKTAJEWELLERS/apps/packages/jewellery-price/test/"
  cp "$JEWELLERY_PRICE_SRC/README.md" "$MUKTAJEWELLERS/apps/packages/jewellery-price/README.md"

  echo "Syncing control-panel-bridge -> all Vendure repos..."
  for target in "$COUTUREBEYOND" "$JEWELRY_TEMPLATE" "$MUKTAJEWELLERS"; do
    rm -rf "$target/apps/server/src/plugins/control-panel-bridge"
    cp -r "$FASHION_TEMPLATE/apps/server/src/plugins/control-panel-bridge" "$target/apps/server/src/plugins/control-panel-bridge"
  done

  echo "Syncing vertical bridge plugins -> client forks..."
  rm -rf "$COUTUREBEYOND/apps/server/src/plugins/artisanflow-bridge"
  cp -r "$FASHION_TEMPLATE/apps/server/src/plugins/artisanflow-bridge" "$COUTUREBEYOND/apps/server/src/plugins/artisanflow-bridge"
  rm -rf "$MUKTAJEWELLERS/apps/server/src/plugins/rupokar-jewelry-bridge"
  cp -r "$JEWELRY_TEMPLATE/apps/server/src/plugins/rupokar-jewelry-bridge" "$MUKTAJEWELLERS/apps/server/src/plugins/rupokar-jewelry-bridge"
fi

echo "Checking plugin parity across all 5 Vendure repositories..."
diff -rq "$JEWELLERY_PRICE_SRC/src" "$JEWELRY_TEMPLATE/apps/packages/jewellery-price/src"
diff -rq "$JEWELLERY_PRICE_SRC/src" "$MUKTAJEWELLERS/apps/packages/jewellery-price/src"
diff -q "$JEWELLERY_PRICE_SRC/README.md" "$JEWELRY_TEMPLATE/apps/packages/jewellery-price/README.md"
diff -q "$JEWELLERY_PRICE_SRC/README.md" "$MUKTAJEWELLERS/apps/packages/jewellery-price/README.md"
diff -rq "$FASHION_TEMPLATE/apps/server/src/plugins/control-panel-bridge" "$COUTUREBEYOND/apps/server/src/plugins/control-panel-bridge"
diff -rq "$FASHION_TEMPLATE/apps/server/src/plugins/control-panel-bridge" "$JEWELRY_TEMPLATE/apps/server/src/plugins/control-panel-bridge"
diff -rq "$FASHION_TEMPLATE/apps/server/src/plugins/control-panel-bridge" "$MUKTAJEWELLERS/apps/server/src/plugins/control-panel-bridge"
diff -rq "$FASHION_TEMPLATE/apps/server/src/plugins/artisanflow-bridge" "$COUTUREBEYOND/apps/server/src/plugins/artisanflow-bridge"
diff -rq "$JEWELRY_TEMPLATE/apps/server/src/plugins/rupokar-jewelry-bridge" "$MUKTAJEWELLERS/apps/server/src/plugins/rupokar-jewelry-bridge"
echo "OK: zero plugin drift detected."
