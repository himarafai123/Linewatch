# Engineering and operations

## From scheduled check to incident

Beat queues a dispatcher every ten seconds. Run a single Beat instance. The dispatcher locks due monitor rows in PostgreSQL with `skip_locked`, assigns each a temporary lease and publishes jobs after commit. A worker checks the lease before measuring and when saving. An old result cannot overwrite a newer lease. A lost dispatch becomes eligible again after 50 seconds. A finished probe schedules its next run relative to completion, so actual start times can drift.

The worker validates the approved hostname again at execution time. It resolves IPv4 addresses, rejects the entire answer set if any address fails policy and connects to the selected numeric address. TLS still authenticates the original hostname. The request uses HTTPS GET on port 443, with no stored cookies, credentials, fragment, query or custom headers. Response bodies are discarded. Redirects count as reachable and are never followed. Status codes 200 through 399 pass. Health routes should return an error status when unhealthy.

Socket operations use five-second timeouts. Celery's prefork worker has an 18-second soft limit and a 23-second hard limit per probe. A hard kill can leave a gap before the next lease. Network or policy failures can indicate a problem with the worker or configuration. Confirm from a second location before concluding a global outage.

| Observation | Result |
| --- | --- |
| No completed check yet | Pending |
| First failure without an open incident | Degraded |
| Second consecutive failure | Down, incident opened, email queued |
| Continued failures | Existing incident stays open |
| First eligible success | Operational, any active incident closes and recovery email is queued |
| Scheduled maintenance | New observations excluded, failure streak reset and open incident preserved |
| Previously checked, now overdue by more than twice the interval plus one minute since the last result | Stale, unless paused or under maintenance |

Pause stops future checks and invalidates outstanding leases. A monitor with an unresolved incident cannot be paused. A future maintenance window can be cancelled before it starts. Windows cannot overlap for a single monitor or exceed seven days. A window spanning no actual checks will have no samples to exclude.

The result, incident, event and mail record commit together. PostgreSQL enforces a single open incident per monitor. Workers notify authenticated sockets with a refresh signal after commit. Browsers fetch the latest authorized snapshot, combining rapid updates over one second, and also poll every 30 seconds. The public page polls the separate status endpoint with a server-side cache of 15 seconds.

## Measurements and retention

- Uptime uses successful checks divided by eligible checks. More frequent monitors contribute more checks. Missing observations never count as successes. This percentage is sample based and cannot establish exact downtime duration.
- PostgreSQL groups each requested range into 60 equal time buckets per monitor. Response time includes DNS, TCP, TLS and time through the response headers. Charts use the means of successful requests. Summary latency averages populated bucket means equally across the selected services.
- Maintenance observations, empty buckets and failed checks supply no latency. The interface displays times in the browser's local timezone. Stored times and alert timestamps use UTC.
- A daily job deletes samples older than 31 days, audit entries older than 180 days and expired sessions. Incident history, delivery rows and maintenance records persist. The board returns up to 100 current or recent incidents in the selected range and the latest 20 audit records. Set a retention policy for longer deployments.
- The dashboard is intended for a small team. Long periods require aggregating the underlying samples. Measure database load and consider incremental rollups before raising capacity.

## Who can see and change data

| Role | Access |
| --- | --- |
| Public visitor | Published names, status, timing, check totals, latency, availability, maintenance and incident times for the public view |
| Viewer | Full team dashboard, internal notes, endpoint URLs, member names, recent audit records and own preferences |
| Operator | Viewer access plus private monitor creation, pause and resume, notes and maintenance |
| Owner | Operator access plus account creation, disablement and publishing |

All members share one workspace. Install separate instances for separate trust boundaries. Use neutral public service names. A name can reveal details even when the endpoint itself is private. Publishing a service includes its recent history. Keep secrets out of names, paths, titles and notes.

Passwords use Django's Argon2 hasher and validators. Sign-in and password changes are throttled. Cookies are same-site strict, sessions last up to eight hours and write requests require CSRF validation. Disabling a member invalidates the password. A previously connected socket may continue to receive generic refresh events until it disconnects. Each private read requires a valid active session.

## Before internet exposure

1. Place Daphne behind a trusted TLS reverse proxy. Keep port 8000 on loopback. Forward the original Host and the WebSocket upgrade at `/ws/`. Replace incoming `X-Forwarded-Proto` with the actual proxy scheme and block untrusted direct access. Set `HOSTS` to exact incoming hostnames and `HTTPS_ONLY=1` only after HTTPS works. This enables secure cookies, HTTPS redirect and a one-year HSTS policy.
2. Enforce request size, connection, origin and rate limits at the edge. Apply separate limits to login, public reads and WebSocket connections. The application uses the direct peer address. A shared proxy can cause multiple visitors to share a quota. Keep signed-in pages and API reads out of CDN caches.
3. Restrict workers with network-level outbound rules. Block internal destinations and cloud metadata from probe traffic independently of the application checks. Allow only required infrastructure connections, trusted DNS, approved HTTPS services and the configured mail relay. Review permissions before adding a domain. Approving a host allows operators to request simple paths on that host.
4. Use managed secrets and separate least-privilege database roles for migrations and runtime. The local Compose bootstrap database user has elevated permissions. Keep Redis and PostgreSQL private, use encrypted transport between machines and protect logs and backups. Do not publish Compose configuration output containing secrets. Rehearse restoration before depending on the system.
5. Set up an independent watchdog for the web process, scheduler, mail queue and worker freshness. A stopped monitoring host cannot alert on its own failure. A status page hosted alongside the app shares that risk.
6. Run dependency and image checks, review permissions, and have the deployment security reviewed before handling sensitive workloads. The project has no built-in MFA, distributed probe locations or externally hosted failover page.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Web service never starts | Run `docker compose ps -a` and `docker compose logs migrate db redis`. The migration job must exit successfully. |
| Bad request or rejected host | Compare the browser host to `HOSTS`. Keep incoming hostnames separate from `PROBE_HOSTS`. |
| New monitor rejected | Check the exact hostname, HTTPS scheme, simple path and duplicate names or URLs. Recreate the containers after editing the environment. |
| Pending or stale results | Run `docker compose logs --tail=80 beat worker`. Look for dispatcher and check tasks. Confirm DNS, TLS, outbound access and the host policy. |
| Live switches to polling | Check the proxy upgrade, the origin and Redis connectivity. Data still refreshes on the fallback timer. |
| No email | Check the account address, preferences, sender verification, SMTP credentials and outbound access to port 587. With no SMTP host the worker prints mail locally. |
| Forgotten password | Use `docker compose exec web python manage.py changepassword USERNAME` for an active account. A disabled account stays inactive. |

Email delivery is asynchronous. The dispatcher reserves up to five attempts, five minutes apart. Delivery to the relay cannot guarantee inbox receipt. Worker restarts or an uncertain transport result can cause duplicate delivery. Review exhausted deliveries and the worker logs when the dashboard reports failed mail.
