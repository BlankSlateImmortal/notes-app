#!/bin/sh
# Render every cabinet picture the page uses, one folder per variant/scale under <root> (default ~/.cache/vaults-work/blender/final):
#   desk-1x, desk-2x (back, front, layout), phone-1x (back, front, layout, clip). The desk opening clip is not
#   re-rendered here (slow, unchanged): run `VARIANT=desk blender -b -P build_cabinet.py -- <dir> 32 clip` if the cabinet changes. Same sample count everywhere (32) so the
#   clip's last frame equals the still. Then run tools/cabinet/pack.sh <root> to encode into assets/cabinet/.
#   tools/cabinet/render_all.sh [root]
set -e
ROOT=${1:-$HOME/.cache/vaults-work/blender/final}
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$ROOT"
run() { # variant scale passes
  VARIANT=$1 SCALE=$2 blender -b -P "$HERE/build_cabinet.py" -- "$ROOT/$1-$2x" 32 "$3" > "$ROOT/$1-$2x.log" 2>&1
}
run phone 1 back,front,clip
run desk 2 back,front
run desk 1 back,front,layout
echo done
