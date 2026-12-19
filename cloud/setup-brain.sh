#!/usr/bin/env bash
# Jarvis cloud brain: one command on a fresh Ubuntu server (Oracle Cloud Always Free Arm, or any VPS).
#
#   curl -fsSL https://raw.githubusercontent.com/VijayAstranovain/jarvis/main/cloud/setup-brain.sh | bash
#   (optional) OPENROUTER_API_KEY=sk-or-... before "bash" shares your OpenRouter key with Hermes.
#
# What it does, and nothing else:
#   1. Tailscale: joins your private network (you sign in once with the link it prints).
#   2. Hermes Agent (Nous Research, MIT): installed with its official installer, kept running as a service.
#   3. Hermes's API server listens ONLY on the Tailscale address, with a strong key. Nothing is open to the internet.
#   4. A daily "hermes update" keeps it current.
# At the end it prints the address and key to paste into Jarvis › Settings › Hermes › Cloud brain.
# Safe to run again: it keeps the existing key and only fills in what is missing.
set -euo pipefail

PORT="${HERMES_PORT:-8642}"
say() { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || die "Run this as your normal user (ubuntu or opc), not root. It uses sudo where needed."
command -v sudo >/dev/null || die "sudo is needed."
command -v apt-get >/dev/null || die "This script is for Ubuntu (apt). On Oracle Cloud pick an Ubuntu image."

say "1/5 Basic tools"
sudo apt-get update -y -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl git ca-certificates openssl iptables >/dev/null

say "2/5 Tailscale (private network)"
if ! command -v tailscale >/dev/null; then curl -fsSL https://tailscale.com/install.sh | sh; fi
sudo systemctl enable --now tailscaled >/dev/null 2>&1 || true
if ! tailscale ip -4 >/dev/null 2>&1; then
  echo "Open the link below in your browser and sign in with the same account you use on your PC and phone."
  sudo tailscale up --hostname jarvis-brain
fi
TSIP="$(tailscale ip -4 | head -n1)"
[ -n "$TSIP" ] || die "Tailscale has no address yet. Run: sudo tailscale up   then run this script again."
echo "Tailscale address: $TSIP"

say "3/5 Hermes Agent"
export PATH="$HOME/.local/bin:$PATH"
if ! command -v hermes >/dev/null; then
  curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash -s -- --non-interactive --install-gateway-service
  export PATH="$HOME/.local/bin:$PATH"
fi
command -v hermes >/dev/null || die "Hermes did not install. Open a new terminal and run this script again."

say "4/5 Brain settings"
HDIR="$HOME/.hermes"; ENVF="$HDIR/.env"
mkdir -p "$HDIR"; touch "$ENVF"; chmod 600 "$ENVF"
getv() { grep -E "^$1=" "$ENVF" | tail -n1 | cut -d= -f2- || true; }
setv() { # replace or add KEY=VALUE without touching other lines
  local tmp; tmp="$(mktemp)"
  grep -vE "^$1=" "$ENVF" > "$tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  install -m 600 "$tmp" "$ENVF"; rm -f "$tmp"
}
KEY="$(getv API_SERVER_KEY)"
if [ "${#KEY}" -lt 32 ]; then KEY="jv-$(openssl rand -hex 24)"; fi
setv API_SERVER_ENABLED true
setv API_SERVER_KEY "$KEY"
setv API_SERVER_HOST "$TSIP"
setv API_SERVER_PORT "$PORT"
if [ -n "${OPENROUTER_API_KEY:-}" ]; then setv OPENROUTER_API_KEY "$OPENROUTER_API_KEY"; fi

# Oracle's Ubuntu images reject incoming traffic by default. Allow the brain's port on the Tailscale interface only.
if ! sudo iptables -C INPUT -i tailscale0 -p tcp --dport "$PORT" -j ACCEPT 2>/dev/null; then
  sudo iptables -I INPUT 1 -i tailscale0 -p tcp --dport "$PORT" -j ACCEPT
fi
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save >/dev/null 2>&1 || true; fi

# Keep the service running after logout and reboots.
sudo loginctl enable-linger "$USER" >/dev/null 2>&1 || true
hermes gateway install --start-on-login --no-start-now >/dev/null 2>&1 || true
hermes gateway restart >/dev/null 2>&1 || hermes gateway start >/dev/null 2>&1 || true

say "5/5 Daily updates"
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/jarvis-brain-update.service" <<UNIT
[Unit]
Description=Update Hermes (Jarvis cloud brain)
[Service]
Type=oneshot
Environment=PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=$HOME/.local/bin/hermes update
UNIT
cat > "$HOME/.config/systemd/user/jarvis-brain-update.timer" <<'UNIT'
[Unit]
Description=Update Hermes every night
[Timer]
OnCalendar=*-*-* 03:30
RandomizedDelaySec=20m
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user enable --now jarvis-brain-update.timer >/dev/null 2>&1 || echo "(Daily update timer not enabled: run 'systemctl --user enable --now jarvis-brain-update.timer' after logging in again.)"

say "Checking the brain answers"
OK=""
for _ in $(seq 1 30); do
  if curl -fsS -m 3 "http://$TSIP:$PORT/health" >/dev/null 2>&1 || curl -fsS -m 3 "http://$TSIP:$PORT/v1/health" >/dev/null 2>&1; then OK=1; break; fi
  sleep 2
done

echo
if [ -n "$OK" ]; then echo "The brain is running."; else echo "The brain did not answer yet. Run 'hermes model' to pick its model, then 'hermes gateway restart'."; fi
cat <<DONE

Paste these into Jarvis › Settings › Hermes › Cloud brain:
  Hermes address:   http://$TSIP:$PORT
  Cloud brain key:  $KEY

Pick or change the AI model any time:   hermes model
(OpenRouter gives hundreds of models with one key; Claude stays Jarvis's main brain on your PC.)
Keep this key private. It only works inside your Tailscale network.
DONE
