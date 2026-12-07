# Deploy to browser.nru.to (EC2)

This is the production deploy of the demo server at browser.nru.to. It's only for the team that owns the demo account. You don't need any of it to fork the site and publish it on GitHub Pages: see [Fork it and publish your own copy](../README.md#fork-it-and-publish-your-own-copy).

browser.nru.to is an EC2 server running this repository's `compose.yaml`, with [Caddy](https://caddyserver.com/) on the host in front of it. Caddy gets the HTTPS certificate and forwards requests to the `app` container. Port 3000 is published only on `127.0.0.1`, so the app can't be reached directly from the internet. Everything goes through Caddy.

```text
visitor ──HTTPS 443──> Caddy (host) ──> 127.0.0.1:3000 ──> app container
```

## One-time setup

1. **Security group.** Allow inbound 80 and 443 from anywhere (Caddy needs 80 to get and renew its certificate), and 22 only from your own IP. Don't open 3000.
2. **Install** Docker with the Compose plugin, git and Caddy. Install Compose for all users, not just yours, because the commands below run with `sudo`: `sudo docker compose version` should print a version. The server runs Ubuntu, where Compose is its own package:

   ```bash
   sudo apt install docker.io docker-compose-v2 git caddy
   ```

   If Docker came from Docker's own apt repository (`docker-ce`), the Compose package is `docker-compose-plugin` instead. Don't use the Docker snap: it can't read the settings file in `/etc` or give the infrastructure agent the host access it needs. Don't use the old `docker-compose` package either: it's Compose v1 and doesn't add the `docker compose` command.

3. **Clone the repository:**

   ```bash
   git clone https://github.com/NewRelicUniversity/BrowserAgentPlayground.git
   cd BrowserAgentPlayground
   ```

4. **Create the settings file** outside the repository, readable only by root, and link it as the `.env` file Compose reads. Git and Docker both ignore `.env`, so the key is never committed or copied into an image.

   ```bash
   sudo install -m 600 /dev/null /etc/browser-agent-playground.env
   sudo nano /etc/browser-agent-playground.env      # NEW_RELIC_LICENSE_KEY=your_ingest_key
   sudo ln -s /etc/browser-agent-playground.env .env
   ```

   Write one `KEY=value` per line, without quotes. Compose uses only the variables `compose.yaml` names:

   - `NEW_RELIC_LICENSE_KEY` (required)
   - `NEW_RELIC_APP_NAME`: browser.nru.to uses `Browser Agent Playground`. Keep it the same, because a new name makes New Relic start a separate APM app (and browser app), and the change tracking secret and workload point at the existing one.
   - `ALLOWED_ORIGINS`
   - `INFRA_DISPLAY_NAME`
   - the `TRAFFIC_*` settings in [traffic/README.md](../traffic/README.md)

   If you skip the link, add `--env-file /etc/browser-agent-playground.env` to every `docker compose up`, `down` and `run`.

5. **Configure Caddy.** Put this in `/etc/caddy/Caddyfile`:

   ```caddyfile
   browser.nru.to {
       reverse_proxy 127.0.0.1:3000
   }
   ```

   That's the whole configuration. Caddy gets and renews the Let's Encrypt certificate for the name by itself, as long as the DNS record already points at the server. It also redirects HTTP to HTTPS, passes WebSocket upgrades for `/ws` through, and sends `X-Forwarded-For` and `X-Forwarded-Proto`. Use `127.0.0.1` rather than the server's IP, because that's the only address the app listens on. Check and apply it:

   ```bash
   caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```

6. **Start everything:**

   ```bash
   sudo docker compose up -d --build
   ```

   Containers restart by themselves after a crash or a reboot (`restart: unless-stopped`), as long as Docker starts at boot (`sudo systemctl enable docker`).

## Deploy an update

From the repository folder on the server:

```bash
git pull
sudo docker compose up -d --build
```

There's no need to stop anything or clone again. Compose rebuilds the images and replaces only the containers whose image or settings changed; the others keep running. If `git pull` refuses because of local changes on the server, discard them with `git fetch && git reset --hard origin/main`.

Then check it:

```bash
sudo docker compose ps                            # all three running
curl -s https://browser.nru.to/api/health         # "ok":true, "apm":true, "websocket":true
sudo docker compose logs --tail 20 traffic        # visits completing several pages
```

Finally, record the deploy in New Relic with the commit you deployed (see [Change tracking](../README.md#change-tracking)):

```bash
gh workflow run change-tracking.yml -f event=server-deploy -f version=$(git rev-parse --short HEAD)
```

Every build leaves the previous images behind, and the traffic image alone is about 2 GB, so clean up now and then. These remove only images and build cache that no container uses:

```bash
sudo docker system df                                      # what is using the space
sudo docker image prune -a -f && sudo docker builder prune -a -f
```

A 20 GB disk leaves room for a rebuild next to the running images. EC2's default of 8 GB fills up quickly.

## Roll back

Check out the last good commit and rebuild:

```bash
git log --oneline -5
git checkout <commit>
sudo docker compose up -d --build
```

To go forward again later, run `git switch main` and `git pull`, then rebuild.

## Troubleshooting

- **`unknown flag: --env-file` (or `unknown shorthand flag: 'd'`):** Docker can't find the Compose plugin, so `compose` isn't a command it knows. Check `sudo docker compose version`, then install `docker-compose-v2` (or `docker-compose-plugin` with `docker-ce`) as in step 2. If it works without `sudo` but not with it, Compose is installed only for your user (in `~/.docker/cli-plugins`).
- **`no space left on device`:** clean up old images and build cache as in [Deploy an update](#deploy-an-update), then build again. Check with `df -h /`. If it's still nearly full, grow the EBS volume.
- **502 from Caddy:** the app isn't answering on `127.0.0.1:3000`. Check `sudo docker compose ps` and `sudo docker compose logs app`. A missing license key stops it with "Set NEW_RELIC_LICENSE_KEY…".
- **Certificate errors:** run `sudo journalctl -u caddy --since "1 hour ago"`. Usually the DNS record doesn't point at the server yet, or port 80 is closed.
- **Is 3000 private?** `sudo ss -tlnp | grep 3000` should show `127.0.0.1:3000`. From another machine, `curl -m 5 http://<server IP>:3000/` should fail.
