#!/bin/bash
# Puts the newest radio2.py on this Raspberry Pi and starts it (see README.md). Run it with: sudo bash setup.sh
# The first time it asks for your own Last.fm API key and secret, for scrobbling. Without them (just Enter) the rest works.
# They stay on this Pi, in a file only root can read: /etc/radio2.env. Other ones: sudo rm /etc/radio2.env, and run this again.
set -e
from=https://abestman.github.io/Top2000/pi env=/etc/radio2.env new=$(mktemp -d)
trap 'rm -rf "$new"' EXIT
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
curl -fsS -o "$new/radio2.py" "$from/radio2.py"
curl -fsS -o "$new/radio2.service" "$from/radio2.service"
python3 -m py_compile "$new/radio2.py"

# To hear which song is on: ffmpeg (makes sound out of the stream) and numpy. Without them it goes by Radio 2's page alone.
if ! command -v ffmpeg > /dev/null || ! python3 -c 'import numpy' 2> /dev/null; then
  echo "Installing ffmpeg and numpy (once, a few minutes)..."
  { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ffmpeg python3-numpy > /dev/null; } || echo "That didn't work: it goes on without listening along."
fi

if [ ! -s "$env" ]; then
  echo "Your Last.fm API account: https://www.last.fm/api/accounts (or make one: https://www.last.fm/api/account/create)"
  while :; do
    read -rp "API key (Enter = no scrobbling): " key
    [ -z "$key" ] && break
    read -rsp "Shared secret (you won't see it while you paste): " secret; echo
    if [[ "$key" =~ ^[0-9a-f]{32}$ && "$secret" =~ ^[0-9a-f]{32}$ ]]; then
      (umask 077; printf 'LASTFM_KEY=%s\nLASTFM_SECRET=%s\n' "$key" "$secret" > "$env")
      break
    fi
    echo "Both have 32 characters: 0-9 and a-f. Try again."
  done
fi

install -m 755 "$new/radio2.py" /usr/local/bin/radio2.py
install -m 644 "$new/radio2.service" /etc/systemd/system/radio2.service
systemctl daemon-reload
systemctl enable -q radio2
systemctl restart radio2
echo "Started. Looking if it answers..."
for _ in $(seq 20); do
  sleep 3
  curl -s http://127.0.0.1:8770/key | grep -q '"key"' && break
done
say() { if curl -s "http://127.0.0.1:8770/$2" | grep -q "\"$3\": *[\"{]"; then echo "  $1: yes"; else echo "  $1: NO"; fi; }
say "Song on air   " "" song
say "Listening along" ears ears
say "Notifications " key key
say "Scrobbling    " fm key
