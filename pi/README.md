# The song on air, from a Raspberry Pi

`radio2.py` tells the Top 2000 page which song is on NPO Radio 2 (from their page, and by listening to the stream while somebody has the app open, because that page can be far behind), sends notifications for songs that are coming up, and signs scrobbles for Last.fm. Made for Raspberry Pi OS with Pi-hole on it, which it leaves alone.
Give the Pi a neutral name (`radio`): it's in the public address, with the name of your Tailscale network.

1. The script, as a service. The same two lines put a newer version on it:

       curl -fsSo setup.sh https://abestman.github.io/Top2000/pi/setup.sh
       sudo bash setup.sh

   It installs ffmpeg and numpy if they aren't there, for the listening.
   For scrobbling it asks for the key and secret of your own [Last.fm API account](https://www.last.fm/api/accounts); they stay on the Pi (`/etc/radio2.env`).

2. Tailscale, without touching the DNS of the Pi (Pi-hole needs its own):

       curl -fsSL https://tailscale.com/install.sh | sh
       sudo tailscale up --accept-dns=false --hostname=radio

3. Only this one thing on the internet (8443, because Pi-hole can use 443 itself). The first time it gives a link to allow Funnel:

       sudo tailscale funnel --bg --https=8443 8770

   The address it prints goes in `RADIO` in js/t2klist.js.

On 1 January it stops by itself, for good: the service is switched off and the address is no longer on the internet (Tailscale itself stays).
For another year: put `END` in radio2.py right and do step 1 and 3 again.

Taking it out earlier: `sudo tailscale funnel --https=8443 off`, `sudo systemctl disable --now radio2`, `sudo rm -f /etc/radio2.env`.
