# ExileWorth usage counter

A tiny Cloudflare Worker that counts how many copies of ExileWorth are open,
on Mac and Windows. The apps send it one anonymous ping every ten minutes
while open (see [docs/PRIVACY.md](../../docs/PRIVACY.md)). It runs on
Cloudflare's free plan.

## What it stores

- `seen`: one row per running copy (random id, platform, game, version, last
  ping time). Deleted after two days.
- `daily`: one row per copy per UTC day it was open. Deleted after 90 days.

No IP address, name or game data is stored.

## Set up (once)

```bash
cd services/usage-counter
npx wrangler login                        # opens Cloudflare in the browser
npx wrangler d1 create exileworth-usage   # copy the database_id into wrangler.toml
npx wrangler d1 execute exileworth-usage --remote --file schema.sql
npx wrangler secret put STATS_KEY         # a long random password for the stats page
npx wrangler deploy                       # prints https://exileworth-usage.<subdomain>.workers.dev
```

Then put that address (ending in `/ping`) in `UsageCounter.endpoint`
(apps/macos/macos/Vaaluation-macOS/UpdateController.swift) and
`UsageCounter.Endpoint` (apps/windows/native/UsageCounter.cs). Until then the
apps send nothing.

## See the numbers

Open `https://exileworth-usage.<subdomain>.workers.dev/?key=<STATS_KEY>`.

- **Right now**: copies that pinged in the last 15 minutes.
- **Today** and the last 30 days, by Mac and Windows.

The same numbers as JSON: `/stats?key=<STATS_KEY>`.

## Test locally

```bash
printf 'STATS_KEY=localtest\n' > .dev.vars
npx wrangler d1 execute exileworth-usage --local --file schema.sql
npx wrangler dev --local
```
