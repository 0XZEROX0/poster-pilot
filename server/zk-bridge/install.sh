#!/bin/bash
# Build and start the attendance bridge on the server (no sudo: the user is in the docker group).
#   bash server/zk-bridge/install.sh [device ip]
# The container shares the n8n container's network (--network container:n8n), so n8n reaches it at
# http://127.0.0.1:8370 and nothing is opened on the LAN, Tailscale or the host. It restarts by itself after a reboot.
# If the n8n container is ever recreated (an n8n update), run this again so the bridge joins the new one.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd)
IP=${1:-192.168.1.201}
docker build -q -t static-zk-bridge "$D"
docker stop static-zk-bridge >/dev/null 2>&1 && docker rm static-zk-bridge >/dev/null || true
docker run -d --name static-zk-bridge --restart unless-stopped --network container:n8n \
  -e ZK_IP="$IP" -e BIND=127.0.0.1 -e PORT=8370 static-zk-bridge
sleep 3
docker exec n8n wget -T60 -qO- http://127.0.0.1:8370/info && echo
