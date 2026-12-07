# New Relic setup, dashboards and knowledge checks

You don't need any of this to fork the site and publish it on GitHub Pages: see [Fork it and publish your own copy](../README.md#fork-it-and-publish-your-own-copy). It's for going deeper: how the knowledge check answers are recorded, the dashboards built from them, and the scripts that create dashboards, synthetic checks, alerts, service levels and a workload in your account.

## Knowledge checks and dashboards

### Knowledge check answers

Every pick in a **Check yourself** question is recorded with `newrelic.recordCustomEvent()` as a `DemoQuizAnswer` event (in `site.js`). Only the option picked is recorded, never free text. Each event carries:

- `questionId`, `question` and `answer`;
- `outcome`: `correct` or `incorrect`;
- `attempt`: 1 for a first try (a wrong pick can be retried);
- `demoPage`, plus the usual `demoCode` and `demoUser`.

Question IDs (`data-qid`) are meant to stay the same when a question is reworded, so its history carries over. For example, first-try accuracy by question:

```sql
SELECT percentage(count(*), WHERE outcome = 'correct') FROM DemoQuizAnswer WHERE attempt = 1 FACET question SINCE 1 week ago
```

### Dashboards

`newrelic/dashboards/` holds two dashboards. `newrelic/dashboards.sh` creates them if they're missing (see below), or you can import one by hand under **Dashboards → Import dashboard**.

- **Knowledge Checks** (`knowledge-checks.json`): first-try accuracy overall, by page and by question (hardest first), the most-picked wrong answers, and the tries needed to get each question right.
- **Learning Path** (`learning-path.json`): how visitors move through the path. It shows a funnel of sessions reaching each of the six stages in order, page views by page, and the last page each session viewed (where people drop off). When you add or move a page in `PAGES`, update the funnel's stage conditions to match.

The learning-path queries filter on the browser app (`appId = 1117825756`) and leave out the synthetic checks' visits (`demoUser = 'Synthetic check'`).

Simulated visitors have session codes starting `SIM-`. To leave them out of your own queries too, add `WHERE demoCode NOT LIKE 'SIM-%'`.

### Reporting to another account

The repository is set up for account `6932347`. To report somewhere else, change:

- the five `NR_*` repository variables, for the pages on GitHub Pages ([how](../README.md#fork-it-and-publish-your-own-copy)), or `nr-config.js` for a local static server;
- the license key, for the Docker image (data goes to the key's account);
- `accountIds` in the dashboard JSON (or set `NEW_RELIC_ACCOUNT_ID` when running `dashboards.sh`), and the learning-path dashboard's `appId`;
- the entity GUIDs and account ID the setup scripts and change tracking use (see [newrelic/README.md](../newrelic/README.md)).

## New Relic setup: dashboards, synthetic checks, alerts, service levels and workload

The scripts in `newrelic/` create, through the NerdGraph API:

- the two dashboards;
- three hourly synthetic checks on browser.nru.to: availability, the backend's health, and an end-to-end journey with a load-time budget;
- an email alert when any check fails;
- four service levels: latency and success for the APM app, and latency (LCP) and availability (AJAX) for the browser app;
- the **Agent Playground** workload, which groups the browser app, APM app, monitors, dashboards, service levels and the EC2 host.

They create only what is missing, so they're safe to run any time. To restore something changed by hand, delete it in New Relic and run them again. Run them from the **New Relic setup** workflow on the Actions tab, or from your own shell:

```bash
NEW_RELIC_API_KEY=NRAK-... bash newrelic/setup.sh
```

The workflow also runs by itself when anything in `newrelic/` changes on `main`. See [newrelic/README.md](../newrelic/README.md) for each script and its settings.
