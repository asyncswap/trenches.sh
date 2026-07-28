# Privacy

Last updated 27 July 2026.

## This website

trenches.sh collects nothing.

- No analytics, no tracking pixels, no advertising scripts.
- No cookies. Your theme choice is kept in `localStorage`, on your device, and
  is never sent anywhere.
- No fonts, scripts or images are loaded from third parties. Everything the page
  needs is served from this domain, so no other company sees your visit.
- Standard web server logs (IP address, page requested, timestamp) are kept by
  our host, Cloudflare, for delivery and abuse prevention. See
  [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).

There is no account to create and no form to fill in, so there is nothing for us
to store about you.

## The Trenches application

The app runs on your own machine. It is not a service, and it has no server of
ours to talk to.

- **Keys never leave your machine.** Wallets are password-encrypted keystore
  files on your disk. The app never transmits them, and never writes a seed
  phrase to configuration.
- **Trading data stays local.** Positions, cost basis and profit are held in
  memory and in log files under `~/.trenches/`. Nothing is uploaded.
- **The app talks only to the endpoints you configure** — the RPC providers you
  choose, and the price and risk services listed in the app's own docs. Those
  providers see the requests you make, under their own privacy policies.
- **No telemetry.** No usage data, no crash reports, no update pings.

If you delete the app's directories, nothing of yours remains anywhere else.

## Contact

Questions: [@msakiart](https://x.com/msakiart) on X.
