#!/bin/sh
# Encode the cabinet opening (frames from build_cabinet.py's `clip` pass) for the page.
#   tools/cabinet/encode_clip.sh <out_dir_of_build_cabinet> [width]
# Writes opening.webm (VP9 with alpha, Chrome/Firefox/Edge) and opening.webp (animated WebP, Safari fallback)
# next to the frames. The page shows back.png on the last frame, so both files end on that exact pose.
set -e
DIR=${1:?usage: encode_clip.sh <dir> [width]}
WIDTH=${2:-1200}
FPS=30
ffmpeg -y -loglevel error -framerate $FPS -i "$DIR/clip/%04d.png" -vf "scale=$WIDTH:-2:flags=lanczos" \
  -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 34 -row-mt 1 -an "$DIR/opening.webm"
ffmpeg -y -loglevel error -framerate $FPS -i "$DIR/clip/%04d.png" -vf "scale=$WIDTH:-2:flags=lanczos" \
  -c:v libwebp_anim -lossless 0 -q:v 70 -loop 1 -an "$DIR/opening.webp"
ls -l "$DIR/opening.webm" "$DIR/opening.webp"
