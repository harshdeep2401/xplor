#!/usr/bin/env bash
# Render start command. Joins the tailnet (when TS_AUTHKEY is set) so the server
# reaches the AI service on the GPU PC privately, then starts the server.
#
# - tailscaled runs in userspace mode (no root, no network device) and offers an
#   HTTP proxy on localhost:1055; the server sends its AI calls (and only those)
#   through it via AI_SERVICE_PROXY_URL (services/aiTransport.ts).
# - TS_AUTHKEY: a Tailscale OAuth client secret (tskey-client-..., never
#   expires) or an auth key (tskey-auth-..., 90 days at most). The device is
#   ephemeral and tagged tag:xplor-render; the tailnet policy lets that tag reach
#   only the AI PC on port 443 (docs/guides/deploy-render.md).
# - If joining fails, the site still starts: only plan import fails.
set -uo pipefail
cd "$(dirname "$0")/.."

PROXY=localhost:1055
SOCK=/tmp/tailscaled.sock
TS=./.tailscale

if [ -n "${TS_AUTHKEY:-}" ] && [ -x "$TS/tailscaled" ]; then
  "$TS/tailscaled" --tun=userspace-networking --state=mem: --socket="$SOCK" \
    --outbound-http-proxy-listen="$PROXY" >/tmp/tailscaled.log 2>&1 &
  for _ in $(seq 1 40); do [ -S "$SOCK" ] && break; sleep 0.25; done

  KEY="$TS_AUTHKEY"
  # An OAuth client secret registers a device: ephemeral by default; pre-approve it.
  case "$KEY" in tskey-client-*) KEY="${KEY}?preauthorized=true" ;; esac
  if "$TS/tailscale" --socket="$SOCK" up --auth-key="$KEY" \
    --hostname="${TS_HOSTNAME:-xplor-render}" --advertise-tags=tag:xplor-render --timeout=60s; then
    export AI_SERVICE_PROXY_URL="http://$PROXY"
    echo "[render-start] tailnet joined as $("$TS/tailscale" --socket="$SOCK" ip -4 2>/dev/null)"
    # Diagnostic only, in the background (/health needs no secret): is the AI PC
    # reachable? 200 = yes; 000 = no connection (PC off, policy, serve not on).
    if [ -n "${FASTAPI_WEBHOOK_URL:-}" ]; then
      HEALTH_URL="$(echo "$FASTAPI_WEBHOOK_URL" | sed -E 's#^(https?://[^/]+).*#\1#')/health"
      (
        CODE="$(curl -s -o /dev/null -m 30 -w '%{http_code}' -x "http://$PROXY" "$HEALTH_URL")"
        echo "[render-start] AI service health through the tailnet: HTTP ${CODE:-000}"
      ) &
    fi
  else
    echo "[render-start] could not join the tailnet: plan import will fail. tailscaled log:"
    tail -n 20 /tmp/tailscaled.log
  fi
else
  echo "[render-start] TS_AUTHKEY not set: AI calls go out directly"
fi

exec npm start
