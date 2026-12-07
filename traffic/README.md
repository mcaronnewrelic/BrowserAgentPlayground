# Simulated visitors

`simulate.js` sends realistic-looking traffic to the demo site, so the New Relic data and dashboards have something in them between real visits. Each visitor is a real browser (Chromium, Firefox or WebKit through Playwright) with a desktop or phone profile:

| Profile | Engine | Share |
| --- | --- | --- |
| Chrome on desktop | Chromium | 35% |
| Edge on desktop | Chromium | 12% |
| Firefox on desktop | Firefox | 10% |
| Safari on desktop | WebKit | 13% |
| Safari on iPhone | WebKit (iPhone 14) | 18% |
| Chrome on Android | Chromium (Pixel 7) | 12% |

A visitor signs in with a name ("Ada from Platform", "Ben (SRE)", ...) and a session code starting `SIM-`. They follow the learning path through the Up next links, leave after any page about one time in six, and sometimes skip ahead. On each page they click a few of the Try it buttons (rage-clicking on Frustration) and answer the Check yourself questions; some visitors get more of them right than others. Visits are spread out at random, and there are fewer overnight, Pacific time.

## Running it

It runs as the `traffic` service in `compose.yaml`, alongside the site and the infrastructure agent:

```bash
NEW_RELIC_LICENSE_KEY=your_ingest_key docker compose up -d --build
docker compose logs -f traffic
```

Each visit logs its visitor, profile and the pages they reached. To run the site without simulated visitors: `docker compose up -d app newrelic-infra`.

## Settings

Set these in the environment or in `.env` next to `compose.yaml`:

| Variable | Default | What it does |
| --- | --- | --- |
| `TRAFFIC_SITE_URL` | `https://browser.nru.to` | The site to visit. |
| `TRAFFIC_VISITS_PER_HOUR` | `30` | Average visits per hour at the busiest time of day. |
| `TRAFFIC_CONCURRENCY` | `2` | Visits running at once. |

By default visitors go through the public site, not the `app` container directly, so their data goes through Caddy and looks like any other visit.

Alongside the page visits, the simulator sends a steady, light drip of direct API calls to the exercise endpoints (`/api/checkout`, `/api/catalog`, `/api/profile`), so the observability exercises in [`../exercises/`](../exercises/) always have fresh traces and their hourly fault windows show up whenever someone looks. These are tagged `demoCode=SIM-TRACE`. `API_HEARTBEAT_MS` (default `20000`) sets the interval; `0` turns it off. It's off automatically during `VISITS` test runs.

For a quick test, `VISITS` stops after that many visits and `TIME_SCALE` shortens every pause (0.05 makes them 20 times shorter):

```bash
docker compose run --rm -e VISITS=4 -e TIME_SCALE=0.05 traffic
```

To try it against the site running on your own machine, use `TRAFFIC_SITE_URL=http://host.docker.internal:3000`. Don't use `http://app:3000`: WebKit can't resolve Compose service names, so the Safari visits fail.

## Finding or excluding simulated visits

Every simulated visitor's session code starts with `SIM-`, so queries can include or leave them out:

```sql
SELECT count(*) FROM PageView WHERE demoCode LIKE 'SIM-%' SINCE 1 day ago
SELECT count(*) FROM PageView WHERE demoCode NOT LIKE 'SIM-%' SINCE 1 day ago
```

The Playwright version in `package.json` must match the image in `Dockerfile` (`mcr.microsoft.com/playwright:v1.64.0-noble`); update both together.

## Traffic for your fork (GitHub Actions)

`simulate.js` runs forever on a server. For a fork on GitHub Pages there's a lighter way to get page views: the **Generate traffic** workflow, which runs `deploy-traffic.js` for a few minutes and stops. It needs no secrets, because the site is public.

Each visit is the same short walk: sign in on the home page, open Install, then open the Web Vitals page in the chosen mode. The mode sets how the page behaves:

| Mode | Web Vitals page | Interaction | Roughly what New Relic records |
| --- | --- | --- | --- |
| `good` | `?lcp=good&cls=good` | the fast button (20 ms of work) | LCP about 0.1 s, CLS near 0, INP about 30 ms |
| `poor` | `?lcp=poor&cls=poor` | the 800 ms button | LCP about 4.9 s, CLS about 0.25, INP about 0.8 s |

Those numbers come from test runs with real Chrome in a 1440 by 900 window. **The window size matters for LCP.** The Web Vitals page puts about 700 px of banners above its hero image, and Chrome only counts the part of an element that is on screen. In a short window (Playwright's default is 1280 by 720) the hero is almost entirely below the fold, so a slow hero is not counted and poor mode records the same LCP as good. `deploy-traffic.js` therefore uses a 1440 by 900 window.

```sql
SELECT percentile(largestContentfulPaint, 75) AS lcp, percentile(cumulativeLayoutShift, 75) AS cls,
  percentile(interactionToNextPaint, 75) AS inp
FROM PageViewTiming WHERE demoCode LIKE 'SIM-%' FACET lcpMode, clsMode SINCE 1 hour ago
```

### When it runs

- **After every Pages deploy**, a burst of 15 visits, in the mode set by the `TRAFFIC_AFTER_DEPLOY` repository variable: `good` (the default), `poor`, or `off`. Set it to `poor` before a deploy to simulate a bad one.
- **By hand**: **Actions > Generate traffic > Run workflow**, with a mode and 1 to 100 visits. To compare before and after a change, run it with `good` first, to give New Relic a baseline, then deploy.

A burst takes a few minutes. Its data lands in New Relic a minute or two after that.

The site is your GitHub Pages address, worked out from the repository. If you use a custom domain, give the **site_url** input when you run it by hand.

### Try it on your own machine

```bash
cd traffic && npm ci
SITE_URL=https://you.github.io/BrowserAgentPlayground MODE=poor VISITS=3 BROWSER_CHANNEL=chrome node deploy-traffic.js
```

`BROWSER_CHANNEL=chrome` uses the Chrome you already have. Without it, the script needs Playwright's Chromium (`npx playwright install chromium`). `CONCURRENCY` (default 3) sets how many visits run at once.
