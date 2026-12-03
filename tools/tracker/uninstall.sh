#!/usr/bin/env bash
# Stop the tracker and remove the service. Your config (token) and the sessions it remembers stay; delete
# ~/.config/vaults-tracker and ~/.local/state/vaults-tracker too if you want them gone.
set -euo pipefail
UNIT="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/vaults-tracker.service"
systemctl --user disable --now vaults-tracker.service 2>/dev/null || true
rm -f "$UNIT"
systemctl --user daemon-reload
echo "Removed the service."
