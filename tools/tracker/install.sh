#!/usr/bin/env bash
# Install and start the tracker as a systemd user service (starts at login, restarts if it stops).
# Run `node tools/tracker/tracker.mjs setup` once first (repo and token).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE="$(command -v node)" || { echo "node not found"; exit 1; }
CFG="${XDG_CONFIG_HOME:-$HOME/.config}/vaults-tracker/config.json"
[ -f "$CFG" ] || { echo "Not set up yet. Run first:  node $DIR/tracker.mjs setup"; exit 1; }
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
mkdir -p "$UNIT_DIR"
sed -e "s|@NODE@|$NODE|" -e "s|@DIR@|$DIR|" "$DIR/vaults-tracker.service" > "$UNIT_DIR/vaults-tracker.service"
systemctl --user daemon-reload
systemctl --user enable --now vaults-tracker.service
echo "Installed. Watch it with:  journalctl --user -u vaults-tracker -f"
