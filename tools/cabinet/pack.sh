#!/bin/sh
# Turn the renders from render_all.sh into the files the page loads (assets/cabinet/).
#   tools/cabinet/pack.sh [root]      root defaults to ~/.cache/vaults-work/blender/final
# Needs ffmpeg with libwebp and libvpx-vp9. Stills are lossy WebP with alpha; clips go through encode_clip.sh.
set -e
ROOT=${1:-$HOME/.cache/vaults-work/blender/final}
HERE=$(cd "$(dirname "$0")" && pwd)
OUT="$HERE/../../assets/cabinet"
mkdir -p "$OUT"
webp() { ffmpeg -y -loglevel error -i "$1" -c:v libwebp -quality 80 -compression_level 6 -pix_fmt yuva420p "$2"; }
for v in desk phone; do cp "$ROOT/$v-1x/layout.json" "$OUT/layout.$v.json"; done
for p in back front; do
  webp "$ROOT/desk-1x/$p.png"  "$OUT/$p.desk.webp"
  webp "$ROOT/desk-2x/$p.png"  "$OUT/$p.desk-2x.webp"
  webp "$ROOT/phone-1x/$p.png" "$OUT/$p.phone.webp"
done
# Clips: phone is rendered at 900x1200 and shown at most ~560 CSS px wide, so 600 px wide is plenty.
"$HERE/encode_clip.sh" "$ROOT/phone-1x" 600
cp "$ROOT/phone-1x/opening.webm" "$OUT/opening.phone.webm"
[ -f "$ROOT/desk-1x/opening.webm" ] && cp "$ROOT/desk-1x/opening.webm" "$OUT/opening.desk.webm"
ls -l "$OUT"
