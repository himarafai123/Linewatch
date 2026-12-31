# Linewatch
[Live Interactive Demo](https://himarafai123.github.io/Linewatch/)

Linewatch is a self-hosted uptime monitor and incident workspace for a small engineering team. A deployment can succeed while a checkout endpoint starts failing. Linewatch checks the endpoint independently, records when the failures began, and gives the team a shared timeline for investigation. Customers can follow a separate status page without seeing private notes or service URLs.

![Linewatch homepage](docs/landing.png)

[Dashboard preview](docs/overview.png) · [Visibility controls](docs/visibility.png)

## Portfolio edition

The homepage offers a sample incident replay, an interactive sandbox and a link to the public status page. Team sign-in lives at `/workspace/`. The demo runs entirely in the visitor's browser. Live status reads the configured monitoring database and never substitutes demo values.

### Upgrading an existing Linewatch installation on a Mac

Extract the release into Downloads alongside your existing project. Start Docker Desktop. From your existing Linewatch folder run

```sh
python3 ~/Downloads/Linewatch-Portfolio/install_portfolio.py --monitor-projects
```

Review the domains before confirming. Only approve sites you control. The list in `server/monitoring/portfolio.json` is specific to Hima's portfolio. Other operators should use the manual installation instructions below or replace the list with their own. The script backs up replaced files and your private environment file in a private sibling folder. Keep the backup out of Git. It replaces the listed UI and setup files, appends approved hostnames to PROBE_HOSTS, rebuilds in your existing Compose directory and adds missing five-minute monitors. Check Public status for preserved private entries. Name or endpoint conflicts are skipped. No user credentials or existing monitors are reset.

For a fresh installation you can run `python3 install_portfolio.py --monitor-projects` from the extracted folder and then create an owner with `docker compose exec web python manage.py createsuperuser`. If you prefer to configure monitors individually, follow the manual instructions below instead.

Localhost is private to your machine. To share with recruiters, host the full stack behind HTTPS and share the homepage URL. See docs/operations.md before opening access.

## Try an outage in one minute

The interactive demo uses sample data. It sends no probes or email, and refreshing the tab resets your changes. Open the companion `Linewatch-Interactive.html` in a browser, or visit [the local demo](http://localhost:8000/demo/) after starting the app.

1. Open **Monitors**, select **Edge API**, then choose **Simulate outage**.
2. Open **Incidents** and add an internal note about what you are investigating.
3. Open **Public status** and choose **Preview status page**. The service is down and the note stays private.
4. Select **Edge API** again under **Monitors** and choose **Simulate recovery**. Check the resolution in the timeline.
5. Try **Analytics**, select a service, change the time range and inspect the chart.

[Public status preview](docs/status.png) · [Mobile layout](docs/mobile.png) · [Engineering and operations guide](docs/operations.md)

## Run locally on macOS or Linux

Install Docker Desktop with Compose v2, or Docker Engine with Compose v2, and Python 3.10 or newer for the setup script. Start Docker first. The images contain the application runtimes. The first build needs internet access.

### 1. Generate local secrets

Open Terminal in the extracted `Linewatch` folder, where `compose.yaml` lives.

```sh
python3 setup_local.py
```

The script creates a private `.env` with fresh Django, PostgreSQL and Redis secrets. It leaves an existing file untouched. Keep this file private and back it up securely. The example file contains no working secrets.

### 2. Allow your own sites

For demo access only, skip this step. For live checks, open `.env` with a text editor. On a Mac, `open -e .env` works. Replace the blank `PROBE_HOSTS=` line with the exact public hostnames you control. Replace both sample domains below.

```dotenv
PROBE_HOSTS=app.example.com,api.example.com
```

Use hostnames only, without schemes, paths, ports or wildcard domains. Leave `HOSTS=localhost,127.0.0.1` unchanged for local use. That setting controls how you access Linewatch itself. The worker rejects unapproved destinations even if a record already exists.

### 3. Start the stack

```sh
docker compose up -d --build
docker compose ps -a
docker compose exec web python manage.py createsuperuser
```

The migration container should finish with exit code 0. If the web service is still starting, wait until it is running before creating the owner. Provide a username, an email address for alerts and a unique password of at least 12 characters. Terminal hides the password while you type.

| Page | Address | Access |
| --- | --- | --- |
| Home | [localhost:8000](http://localhost:8000/) | Public introduction |
| Workspace | [localhost:8000/workspace/](http://localhost:8000/workspace/) | Sign in with the owner username |
| Demo | [localhost:8000/demo/](http://localhost:8000/demo/) | Sample data in the current tab |
| Status | [localhost:8000/status/](http://localhost:8000/status/) | Anyone who can reach this server |

### 4. Add the first real monitor

Choose **New monitor**, enter a service name and a complete URL such as `https://app.example.com/` with your own approved hostname. Choose an interval of 1, 5 or 15 minutes. Save it and wait for the first result. The scheduler looks for due services every ten seconds. A dedicated, inexpensive, read-only health endpoint is preferable when available.

Monitors begin private. Use **Public status** to publish selected services. A local status page is only accessible on your machine until you host the stack. Check **Team** to add a viewer or operator. Share an initial password through a secure channel and have the new member change it in **Preferences**.

### 5. Configure alerts

The notification bell works with no mail account. In local console mode, worker logs contain the alert message. For inbox delivery, set the following values in `.env` using your mail provider's SMTP credentials. For Brevo, use the SMTP login and SMTP key from your account and a verified sender.

```dotenv
SMTP_HOST=smtp-relay.brevo.com
SMTP_FROM=alerts@your-domain.example
SMTP_USER=your-smtp-login
SMTP_PASSWORD=your-smtp-key
```

Replace all examples. The mail backend uses STARTTLS on port 587. Each member can opt out under **Preferences**. Changing `.env` requires recreating the services. Use the same command after updating approved hosts.

```sh
docker compose up -d --force-recreate
docker compose logs -f worker beat web
```

Press Control+C to stop following logs. For an end-to-end alert test, use a disposable health route on a staging site you control. Have that route return 503 for two scheduled checks and then 200. Verify the opening and recovery messages and the timeline. Leave customer traffic untouched.

### Stop and restart

```sh
docker compose down
docker compose up -d
```

Named volumes retain local data. Adding `-v` to the down command deletes those volumes. After editing code, rebuild with `docker compose up -d --build`.

## How Linewatch works

| Component | Responsibility |
| --- | --- |
| Next.js, React and TypeScript | Static app shell, interactive SVG charts, responsive controls and an animated canvas header with reduced-motion support |
| Django REST Framework | Session authentication, role checks, validation, dashboard reads and a separate public response |
| PostgreSQL | Check history, scheduled windows, incident timeline, audit records, mail queue and grouped performance queries |
| Redis | Celery broker, shared throttling and cache, Channels messaging |
| Celery worker and Beat | Scheduled HTTPS checks, state transitions, email delivery and retention jobs |
| Django Channels and Daphne | Authenticated WebSocket updates and same-origin HTTP serving |
| Docker Compose | Local database, queue, migrations, web server, worker and scheduler |

A first failure marks a service **Degraded**. A second consecutive failure opens one incident and queues an alert. A successful check resolves it and queues the recovery alert. Maintenance windows keep collecting observations while excluding them from uptime and incident changes. Incident notes stay internal.

Graphs cover one hour, one day, seven days or thirty days. Uptime is the percentage of eligible checks that passed. Unobserved periods have no samples. Successful checks supply response time measurements through the HTTP response headers. The blue waveform in the header is decorative. The interactive chart below it shows the actual measurements.

## Repository guide

| Path | Contents |
| --- | --- |
| `web/app/` | Workspace, demo and public routes, layout and CSS |
| `web/components/` | Workspace screens, shared status views, charts and animation |
| `web/lib/` | API client, types, calculations and isolated demo fixtures |
| `server/config/` | Django settings, routing, security headers, WebSockets and Celery |
| `server/monitoring/` | Domain models, migrations, API, HTTPS policy, tasks and analytics |
| `server/monitoring/tests/` | Backend regression tests |
| `tests/browser.py` | Responsive demo walkthrough |
| `.github/workflows/checks.yml` | Frontend build, type check, migration, database test and Compose validation jobs |

## Development checks

Use the local development stack only for database tests. Django creates and removes a separate test database. Tests use an isolated cache and an in-memory mail backend.

```sh
docker compose exec web python manage.py makemigrations --check --dry-run
docker compose exec web python manage.py test
```

For frontend work with Node.js 24, run the following from the project root.

```sh
cd web
npm ci
npm run build
npm run typecheck
npm run dev
```

Open [the frontend demo](http://localhost:3000/demo/) for fast visual iteration. Use the Compose app on port 8000 to exercise real sessions, APIs and sockets. The final Docker image serves the exported Next.js files through WhiteNoise.

For optional browser tests, use a separate terminal from the project root with Compose running.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

## Deployment scope

This version serves one trusted team per installation with a limit of 40 monitors, a single worker location and one public status page. The services need a persistent host. Deploying only the Next.js site on Vercel would leave the workers, database, WebSocket server and scheduler missing.

The supplied Compose configuration is for local use. Before exposing it online, review [operations and security](docs/operations.md), configure HTTPS, restrict worker egress, test backups and verify mail delivery. Arrange separate monitoring for Linewatch itself.
