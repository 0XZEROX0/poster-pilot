#!/bin/bash
# Keeps the attendance bridge joined to the *current* n8n container. When n8n is recreated (an update, a new image),
# the bridge stays tied to the old container's network and n8n gets "ECONNREFUSED 127.0.0.1:8370". This puts it back.
# Run every 2 minutes by the user timer zk-bridge-watch.timer (installed by install.sh).
set -u
n8n=$(docker inspect -f '{{.Id}}' n8n 2>/dev/null) || exit 0          # no n8n container: nothing to join
[ "$(docker inspect -f '{{.State.Running}}' n8n 2>/dev/null)" = true ] || exit 0
mode=$(docker inspect -f '{{.HostConfig.NetworkMode}}' static-zk-bridge 2>/dev/null || echo none)
running=$(docker inspect -f '{{.State.Running}}' static-zk-bridge 2>/dev/null || echo false)
if [ "$mode" = "container:$n8n" ] && [ "$running" = true ]; then
  # Same n8n container but restarted after the bridge (a reboot of n8n, a crash): the bridge still holds n8n's old,
  # dead network and n8n gets ECONNREFUSED again. Docker's StartedAt is UTC RFC3339, so the strings compare in order.
  n8n_start=$(docker inspect -f '{{.State.StartedAt}}' n8n)
  zk_start=$(docker inspect -f '{{.State.StartedAt}}' static-zk-bridge)
  if [[ "$zk_start" < "$n8n_start" ]]; then
    docker restart static-zk-bridge >/dev/null && echo "$(date -Is) zk-bridge restarted (n8n restarted at $n8n_start)"
  fi
  exit 0
fi
ip=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' static-zk-bridge 2>/dev/null | sed -n 's/^ZK_IP=//p')
docker stop static-zk-bridge >/dev/null 2>&1; docker rm static-zk-bridge >/dev/null 2>&1
docker run -d --name static-zk-bridge --restart unless-stopped --network container:n8n \
  -e ZK_IP="${ip:-192.168.1.201}" -e BIND=127.0.0.1 -e PORT=8370 static-zk-bridge >/dev/null \
  && echo "$(date -Is) zk-bridge re-joined n8n ($mode -> container:$n8n)"
