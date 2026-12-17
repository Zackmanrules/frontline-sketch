#!/bin/bash
# lakes for the areas with road data: the lower 48 in 6-degree strips, then western Europe; then: python3 merge.py ../../water out/*
cd "$(dirname "$0")";W=${1:-out}
run(){ [ -f $W/$1/index.json ] && return; echo "== $1 $(date +%T)"; python3 fetch.py $2 $W/$1.parquet || exit 1; python3 tiles.py $W/$1.parquet $W/$1 $3 || exit 1; rm -f $W/$1.parquet; }
mkdir -p $W
for x0 in -126 -120 -114 -108 -102 -96 -90 -84 -78 -72; do x1=$((x0+6)); run us$x0 "$((x0)).0,24,$((x1)).0,50" "$x0,24,$x1,50"; done
run eu "-6,41,12,54" "-6,41,12,54"
echo ALL DONE $(date +%T)
