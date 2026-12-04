#!/bin/bash
# Build and start the attendance bridge on the server (no sudo: the user is in the docker group).
#   bash server/zk-bridge/install.sh [device ip]
# The container shares the n8n container's network (--network container:n8n), so n8n reaches it at
# http://127.0.0.1:8370 and nothing is opened on the LAN, Tailscale or the host. It restarts by itself after a reboot.
# When the n8n container is recreated (an n8n update), the timer zk-bridge-watch re-joins the bridge within 2 minutes.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd)
IP=${1:-192.168.1.201}
docker build -q -t static-zk-bridge "$D"
docker stop static-zk-bridge >/dev/null 2>&1 && docker rm static-zk-bridge >/dev/null || true
docker run -d --name static-zk-bridge --restart unless-stopped --network container:n8n \
  -e ZK_IP="$IP" -e BIND=127.0.0.1 -e PORT=8370 static-zk-bridge
# Re-join n8n by itself whenever the n8n container is recreated (user timer, no sudo).
install -D -m 755 "$D/zk-bridge-watch.sh" "$HOME/.local/bin/zk-bridge-watch.sh"
install -D -m 644 "$D/zk-bridge-watch.service" "$HOME/.config/systemd/user/zk-bridge-watch.service"
install -D -m 644 "$D/zk-bridge-watch.timer" "$HOME/.config/systemd/user/zk-bridge-watch.timer"
systemctl --user daemon-reload && systemctl --user enable --now zk-bridge-watch.timer
sleep 3
docker exec n8n node -e "fetch('http://127.0.0.1:8370/info').then(r=>r.text()).then(console.log)"
