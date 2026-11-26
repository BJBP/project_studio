#!/bin/sh
# Lends this computer's Whisper to an edge: keeps an SSH tunnel (edge 127.0.0.1:<port> → whisper:10300) open while
# /link/edge_whisper.json says {"enabled": true, "host": "...", "user": "whisper-tunnel", "port": 10310}.
# Key and the edge's host key: /secrets/edge_tunnel, /secrets/edge_tunnel_known_hosts. The edge account may open only
# that port (smartcity edge-voice: allow_tunnel.sh). Writes {"state": off|connecting|on|error, "message"} to
# /link/edge_whisper_status.json; the Studio shows it.
CONF=/link/edge_whisper.json
STATUS=/link/edge_whisper_status.json
CHECK_S=5
pid=""

status() {
  printf '{"state": "%s", "message": "%s"}\n' "$1" "$(printf '%s' "$2" | tr -d '"\\\r\n')" > "$STATUS.tmp"
  mv "$STATUS.tmp" "$STATUS"
}

stop_tunnel() {
  [ -n "$pid" ] && kill "$pid" 2>/dev/null
  pid=""
}

start_tunnel() {
  host=$(jq -r '.host // ""' "$CONF")
  user=$(jq -r '.user // "whisper-tunnel"' "$CONF")
  port=$(jq -r '.port // 10310' "$CONF")
  if [ -z "$host" ]; then status error "E_TUNNEL_HOST: falta la dirección del edge."; return; fi
  if [ ! -f /secrets/edge_tunnel ] || [ ! -f /secrets/edge_tunnel_known_hosts ]; then
    status error "E_TUNNEL_KEY: falta la llave del túnel en la carpeta de secretos."; return
  fi
  install -m 600 /secrets/edge_tunnel /tmp/edge_tunnel  # a key mounted from Windows is world-readable: ssh refuses it
  ssh -N -i /tmp/edge_tunnel -o BatchMode=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=5 \
    -o ServerAliveInterval=10 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile=/secrets/edge_tunnel_known_hosts \
    -R "127.0.0.1:$port:whisper:10300" "$user@$host" 2>/tmp/ssh.err &
  pid=$!
  status connecting "Conectando con $host…"
}

while true; do
  if [ "$(jq -r '.enabled // false' "$CONF" 2>/dev/null)" != true ]; then
    stop_tunnel
    status off ""
  elif [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    status on ""
  elif [ -n "$pid" ]; then
    pid=""
    status error "E_TUNNEL: $(tail -n 1 /tmp/ssh.err 2>/dev/null || echo 'se cortó la conexión'). Reintentando…"
  else
    start_tunnel
  fi
  sleep "$CHECK_S"
done
