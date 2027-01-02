#!/bin/sh
# Makes src/assets/flora out of scanned plants (Poly Haven and ambientCG, all CC0).
#   sh tools/plants/pack.sh <folder with models/, leaves/ and surfaces/> <empty folder for pictures in between>
set -e
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../../src/assets/flora"
mkdir -p "$out" "$2"
node "$here/cards.mjs" "$1" "$2"
node "$here/palms.mjs" "$2"
node "$here/bark.mjs" "$1/surfaces" "$2"
for page in cards palms monkeypod mango ficus; do
  cwebp -quiet -m 6 -q 72 -alpha_q 60 -exact "$2/$page-c.png" -o "$out/$page-c.webp"
  cwebp -quiet -m 6 -q 70 -noalpha "$2/$page-n.png" -o "$out/$page-n.webp"
done
cwebp -quiet -m 6 -q 72 -noalpha "$2/bark-c.png" -o "$out/bark-c.webp"
cwebp -quiet -m 6 -q 74 -noalpha "$2/bark-n.png" -o "$out/bark-n.webp"
ls -l "$out"
