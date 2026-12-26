# The song on air, from a Raspberry Pi

`radio2.py` tells the Top 2000 page which song is on NPO Radio 2. Made for Raspberry Pi OS with Pi-hole on it, which it leaves alone.
Give the Pi a neutral name (`radio`): it's in the public address, with the name of your Tailscale network.

1. The script, as a service:

       sudo curl -fsSo /usr/local/bin/radio2.py https://abestman.github.io/Top2000/pi/radio2.py
       sudo curl -fsSo /etc/systemd/system/radio2.service https://abestman.github.io/Top2000/pi/radio2.service
       sudo systemctl enable --now radio2
       curl -s http://127.0.0.1:8770

2. Tailscale, without touching the DNS of the Pi (Pi-hole needs its own):

       curl -fsSL https://tailscale.com/install.sh | sh
       sudo tailscale up --accept-dns=false --hostname=radio

3. Only this one thing on the internet (8443, because Pi-hole can use 443 itself). The first time it gives a link to allow Funnel:

       sudo tailscale funnel --bg --https=8443 8770

   The address it prints goes in `RADIO` in js/t2klist.js.

Taking it out: `sudo tailscale funnel --https=8443 off`, `sudo systemctl disable --now radio2`.
