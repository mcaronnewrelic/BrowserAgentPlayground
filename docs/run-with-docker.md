# Run the server in Docker

You don't need this to publish the site on GitHub Pages. The Tracing and WebSockets pages use the hosted server at browser.nru.to unless you run your own. Run it in Docker when you want your own server for those pages, with the APM agent injecting the browser agent. To fork the site and publish it, see [Fork it and publish your own copy](../README.md#fork-it-and-publish-your-own-copy).

To run the pages and the API together, as browser.nru.to does:

```bash
NEW_RELIC_LICENSE_KEY=your_ingest_key docker compose up -d --build app
```

Then open `http://localhost:3000`. The pages and API share one origin, so there is no CORS to set up. The APM agent injects the browser agent, so `nr-config.js` and `nr-agent.js` aren't used, and the data goes to the account that owns the license key. The container won't start without `NEW_RELIC_LICENSE_KEY`. You can put it in a `.env` file next to `compose.yaml` instead (git ignores it).

The `app` at the end starts only the site. A plain `docker compose up` also starts the other two containers in `compose.yaml`, which are meant for the server:

- `newrelic-infra`: the New Relic infrastructure agent. It runs privileged with access to the whole host, and reports it as `browser.nru.to` (set `INFRA_DISPLAY_NAME` to change that) with the tag `project=agent-playground`, which is how the Agent Playground workload finds it.
- `traffic`: simulated visitors. By default they visit the public site, not your local one. See [traffic/README.md](../traffic/README.md).

## Process reporting

The infrastructure agent's `NRIA_INCLUDE_MATCHING_METRICS` allowlist in [compose.yaml](../compose.yaml) reports `ProcessSample` only for `node`, `noisy-neighbor`, `caddy`, `dockerd`, `containerd` and `newrelic-infra`. These retain the demo application, the noisy-neighbor culprit and supporting services. The exercise uses `--keep-name` so its stress workers also match `noisy-neighbor`.

Browser workers (including headless Chrome, Firefox and WebKit), `sleep`, shells and other processes are not reported individually. Their resource use still contributes to host and container metrics. The filter matches process names, not container names, so both the app and simulator's Node.js coordinator are retained as `node`. This intentionally trades visibility into other processes for a cleaner investigation.

After pulling the change, recreate only the infrastructure agent (no image rebuild needed):

```bash
sudo docker compose up -d --no-deps newrelic-infra
sudo docker compose logs --tail=50 newrelic-infra
```

Allow a few collection cycles, then check newly reported process names in New Relic:

```sql
SELECT count(*) FROM ProcessSample
WHERE entityName = 'browser.nru.to'
FACET commandName SINCE 5 minutes ago LIMIT MAX
```

Replace the host name if you changed `INFRA_DISPLAY_NAME`. Historical samples remain until retention expires, so the query window must fall entirely after the restart. `noisy-neighbor` appears only while the exercise runs. To restore reporting of all processes, remove `NRIA_INCLUDE_MATCHING_METRICS` and recreate the agent again.

See New Relic's [agent configuration template](https://github.com/newrelic/infrastructure-agent/blob/1.80.5/assets/examples/infrastructure/newrelic-infra-template.yml.example) for the `include_matching_metrics` syntax.

Without Compose:

```bash
docker build -t browser-agent-playground .
docker run -p 3000:3000 -e NEW_RELIC_LICENSE_KEY=your_ingest_key browser-agent-playground
```

To run the server without Docker, see [backend/README.md](../backend/README.md).
