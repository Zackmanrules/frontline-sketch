#!/bin/bash
# US lower 48 in 6-degree strips (aligned to the 2-degree grid), each fetched with a half-degree margin
# Writes us/<strip>/ for each strip; then merge them all: python3 merge.py ../../roads us/*
cd "$(dirname "$0")"
for x0 in -126 -120 -114 -108 -102 -96 -90 -84 -78 -72; do
  x1=$((x0+6)); [ -d us/$x0/d ] && continue
  echo "== strip $x0 $x1 $(date +%T)"
  python3 fetch.py $(echo "$x0 - 0.5" | bc),24,$(echo "$x1 + 0.5" | bc),50 us_$x0.parquet || exit 1
  python3 tiles.py us_$x0.parquet us/$x0 $x0,24,$x1,50 || exit 1
  rm -f us_$x0.parquet
done
echo ALL DONE $(date +%T)
