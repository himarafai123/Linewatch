"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import {
  Activity,
  LayoutGrid,
  Radio,
  TriangleAlert,
  CalendarClock,
  Users,
  Globe2,
  Bell,
  Plus,
  Menu,
  X,
  LogOut,
  CheckCircle2,
  Box,
  ShoppingBag,
  BookOpen,
  KeyRound,
  Image as Photo,
  BarChart3,
  Settings2,
} from "lucide-react";
import { api, Data, Payload, fmt, mean, pct, hours } from "../lib/data";
import { seed, simulate, demoRange } from "../lib/demo";
import { Banner, Chart, History } from "./Telemetry";
const tabs = [
  "Overview",
  "Monitors",
  "Incidents",
  "Maintenance",
  "Analytics",
  "Team",
  "Public status",
];
const icons = [
  LayoutGrid,
  Radio,
  TriangleAlert,
  CalendarClock,
  BarChart3,
  Users,
  Globe2,
];
const services = [Box, Globe2, ShoppingBag, BookOpen, KeyRound, Photo];
import { Brand, Public, State } from "./Status";
export default function Workspace({
  demo = false,
  published = false,
}: {
  demo?: boolean;
  published?: boolean;
}) {
  const [data, show] = useState<Data | null>(null),
    [login, setLogin] = useState(false),
    [range, period] = useState("24h"),
    [tab, go] = useState(0),
    [view, select] = useState(0),
    [box, open] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [menu, toggle] = useState(false),
    [live, online] = useState(false),
    [rev, reload] = useState(0),
    [chosen, choose] = useState(0),
    [preview, previewStatus] = useState(false);
  const modal = useRef<HTMLDialogElement>(null),
    ticket = useRef(0);
  const refresh = () => reload((n) => n + 1);
  useEffect(() => {
    if (box) modal.current?.showModal();
    else modal.current?.close();
  }, [box]);
  useEffect(() => {
    let gone = false,
      ws: WebSocket | undefined,
      retry: number,
      debounce: number;
    if (demo) {
      show((prev) => prev ?? seed());
      online(true);
      const timer = setInterval(
        () =>
          show((d) =>
            d
              ? {
                  ...d,
                  at: new Date().toISOString(),
                  monitors: d.monitors.map((m) =>
                    m.state === "Operational"
                      ? {
                          ...m,
                          checked: new Date().toISOString(),
                          points: [
                            ...m.points.slice(1),
                            Math.floor(103 + Math.random() * 72),
                          ],
                        }
                      : m,
                  ),
                }
              : null,
          ),
        10000,
      );
      return () => clearInterval(timer);
    }
    async function load() {
      const id = ++ticket.current;
      try {
        if (!published) {
          const s = await api("session/");
          if (gone || id !== ticket.current) return;
          if (!s.user) {
            open("");
            show(null);
            setLogin(true);
            return;
          }
        }
        const next = await api(published ? "status/" : "board/?range=" + range);
        if (!gone && id === ticket.current) {
          show(next);
          setLogin(false);
          if (!modal.current?.open) fail("");
          if (ws?.readyState === WebSocket.OPEN) online(true);
        }
      } catch {
        if (!gone && id === ticket.current) {
          fail("Could not refresh. Check the server connection.");
          online(false);
        }
      }
    }
    function connect() {
      if (gone || published || login || !data) return;
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/ws/",
      );
      ws.onopen = () => online(true);
      ws.onmessage = () => {
        if (!debounce)
          debounce = window.setTimeout(() => {
            debounce = 0;
            load();
          }, 1000);
      };
      ws.onclose = () => {
        if (!gone) {
          online(false);
          retry = window.setTimeout(connect, 7000);
        }
      };
    }
    load();
    connect();
    const timer = setInterval(load, 30000);
    return () => {
      gone = true;
      ws?.close();
      clearInterval(timer);
      clearTimeout(retry);
      clearTimeout(debounce);
    };
  }, [login, range, rev, !!data, demo, published]);
  function dialog(s = "") {
    fail("");
    open(s);
  }
  function navigate(i: number) {
    select(0);
    go(i);
    toggle(false);
    dialog();
    window.scrollTo(0, 0);
  }
  async function act(x: Payload) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      if (demo && data) {
        show(simulate(data, x));
      } else if (x.action === "login" || x.action === "logout") {
        const s = await api(
          "session/",
          x.action === "login" ? x : { logout: true },
        );
        show(null);
        setLogin(!s.user);
        navigate(0);
        refresh();
      } else {
        await api("change/", x);
        refresh();
      }
      dialog();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>, action: string) {
    e.preventDefault();
    const val: Payload = {
      action,
      ...(Object.fromEntries(new FormData(e.currentTarget)) as Record<
        string,
        string
      >),
    };
    if (action === "schedule") {
      val.start = new Date(String(val.start)).toISOString();
      val.end = new Date(String(val.end)).toISOString();
    }
    if (action === "note") val.id = chosen;
    if (action === "add") val.public = !!val.public;
    act(val);
  }
  const warn = error && (
    <p role="alert" className="warn">
      {error}
    </p>
  );
  if (!data)
    return (
      <main className="gate">
        <section className="panel">
          <Brand />
          {login ? (
            <>
              <h1>Welcome back</h1>
              <p>Sign in to your monitoring workspace.</p>
              <form onSubmit={(e) => submit(e, "login")}>
                <label>
                  Username
                  <input name="name" autoComplete="username" required />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    name="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                {warn}
                <button disabled={busy} className="primary">
                  Sign in
                </button>
              </form>
              <div className="row alignedRow">
                <a href="/">Home</a>
                <a href="/demo/">Explore demo</a>
                <a href="/status/">Service status</a>
              </div>
            </>
          ) : error ? (
            <>
              {warn}
              <button onClick={refresh}>Retry</button>
            </>
          ) : (
            <p>Connecting to workspace</p>
          )}
        </section>
      </main>
    );
  if (published && error)
    return (
      <main className="public">
        <Brand />
        {warn}
        <button onClick={refresh}>Retry</button>
      </main>
    );
  if (published || preview)
    return (
      <Public
        data={preview && range !== "24h" ? demoRange(data, "24h") : data}
        back={preview ? () => previewStatus(false) : undefined}
      />
    );
  const d = data,
    owner = d.user.role === "Owner",
    write = d.user.role !== "Viewer",
    items = d.monitors;
  const find = (id: number) => items.find((m) => m.id === id),
    subset = view ? items.filter((m) => m.id === view) : items;
  const news = d.incidents
    .flatMap((i) =>
      i.events.map((e) => ({ ...e, name: find(i.monitor_id)?.name })),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  const unread = news.some((n) => !d.read || n.at > d.read);
  const pending = d.windows.filter((w) => w.end > d.at);
  const add = (label: string, box: string) => (
    <button className="primary" onClick={() => dialog(box)}>
      <Plus size={17} />
      {label}
    </button>
  );
  const table = (
    <section className="panel table">
      <div className="between">
        <h2>
          Monitors <sup>{items.length}</sup>
        </h2>
        {tab === 0 ? (
          <button className="link" onClick={() => navigate(1)}>
            View all
          </button>
        ) : (
          <small>Past {range}</small>
        )}
      </div>
      {!items.length ? (
        <p>Add your first HTTPS service to begin collecting checks.</p>
      ) : (
        <>
          <div className="tr th">
            <span>Service</span>
            <span>Status</span>
            <span>Response</span>
            <span>Health history</span>
            <span>Uptime</span>
          </div>
          {items.slice(0, tab === 0 ? 5 : undefined).map((m, i) => {
            const I = services[i % 6];
            return (
              <button
                className="tr"
                key={m.id}
                onClick={() => {
                  select(m.id);
                  go(1);
                  window.scrollTo(0, 0);
                }}
              >
                <span className="service">
                  <i>
                    <I size={18} />
                  </i>
                  <span>
                    {m.name}
                    <small>{m.url.replace("https://", "")}</small>
                  </span>
                </span>
                <State s={m.state} />
                <span>{mean([m])}</span>
                <History m={m} />
                <b>{pct([m])}</b>
              </button>
            );
          })}
        </>
      )}
    </section>
  );
  const chart = (
    <section className="panel chart">
      <div className="between">
        <h2>Response time</h2>
        <select
          aria-label="Chart service"
          value={view}
          onChange={(e) => select(+e.target.value)}
        >
          <option value="0">All monitors</option>
          {items.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <div className="legend">
        <i />
        Mean latency (ms)
      </div>
      <Chart items={subset} at={d.at} range={range} />
    </section>
  );
  const current = find(view);
  const action = (label: string, action: string, id?: number) => (
    <button
      className="secondary"
      disabled={busy}
      onClick={() => act({ action, ...(id ? { id } : {}) })}
    >
      {label}
    </button>
  );
  const section = (title: string, msg: string) => (
    <section className="panel">
      <h2>{title}</h2>
      <p>{msg}</p>
    </section>
  );
  const avatar = (name: string) =>
    name
      .split(" ")
      .map((s) => s.charAt(0))
      .join("")
      .toUpperCase()
      .slice(0, 2);
  const publicLink = demo ? (
    <button className="primary" onClick={() => previewStatus(true)}>
      Preview status page
    </button>
  ) : (
    <a className="primary" href="/status/" target="_blank" rel="noopener">
      Open status page
    </a>
  );
  return (
    <div className="shell">
      {menu && (
        <button
          className="shade"
          aria-label="Close menu"
          onClick={() => toggle(false)}
        />
      )}
      <aside className={menu ? "open" : ""}>
        <a
          href={
            demo &&
            typeof window !== "undefined" &&
            location.protocol === "file:"
              ? "#home"
              : "/"
          }
          style={{ color: "inherit" }}
        >
          <Brand />
        </a>
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <div key={i}>
                {i === 0 && <small>Workspace</small>}
                {i === 5 && <small>Manage</small>}
                <button
                  className={tab === i ? "active" : ""}
                  onClick={() => navigate(i)}
                >
                  <Icon size={19} />
                  {t}
                  {i === 2 && !!d.incidents.filter((j) => !j.closed).length && (
                    <i />
                  )}
                </button>
              </div>
            );
          })}
        </nav>
        <div className="asideFoot">
          <button onClick={() => dialog("Preferences")}>
            <Settings2 size={18} />
            Preferences
          </button>
          <div className="person">
            <span className="avatar">{avatar(d.user.name)}</span>
            <div>
              <b>{d.user.name}</b>
              <small>{d.user.role}</small>
            </div>
            {!demo && (
              <button
                aria-label="Sign out"
                onClick={() => act({ action: "logout" })}
              >
                <LogOut size={17} />
              </button>
            )}
          </div>
        </div>
      </aside>
      <div className="content">
        <header className="bar">
          <button
            className="mobile"
            aria-label="Open menu"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <div className="crumb">
            <span className="mini">
              <Activity size={18} />
            </span>
            {demo ? "Studio North" : "Engineering"} <span>/</span>{" "}
            <b>{tabs[tab]}</b>
          </div>
          <div className="right">
            <span className="stream">
              <i className={live ? "pulse" : ""} />
              {demo ? (
                <a href={location.protocol === "file:" ? "#home" : "/"}>
                  Exit demo
                </a>
              ) : live ? (
                "Live"
              ) : (
                "Polling"
              )}
            </span>
            <button
              className="square"
              aria-label="Notifications"
              onClick={() => dialog("Notifications")}
            >
              <Bell size={19} />
              {unread && <i />}
            </button>
          </div>
        </header>
        <main className="desk">
          <div className="pageHead">
            <h1>{tabs[tab]}</h1>
            <div className="actions">
              {[0, 1, 2, 4].includes(tab) && (
                <div className="range">
                  {Object.keys(hours).map((h) => (
                    <button
                      className={range === h ? "picked" : ""}
                      key={h}
                      onClick={() => {
                        period(h);
                        if (demo) show(demoRange(d, h));
                      }}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              )}
              {write && tab <= 1 && add("New monitor", "New monitor")}
              {tab === 3 &&
                write &&
                items.length > 0 &&
                add("Schedule", "Schedule maintenance")}
              {tab === 5 && owner && add("Add member", "Add member")}
              {tab === 6 && publicLink}
            </div>
          </div>
          {!box && warn}
          {d.failed > 0 && (
            <p className="warn">
              Some email alerts failed. Check your SMTP settings.
            </p>
          )}
          {tab === 0 && (
            <>
              <Banner items={items} />
              <div className="split">
                {chart}
                <section className="panel feed">
                  <div className="between">
                    <h2>Activity</h2>
                    <button className="link" onClick={() => dialog("Activity")}>
                      View all
                    </button>
                  </div>
                  {[
                    ...news.map((n) => ({
                      at: n.at,
                      title:
                        n.author === "Linewatch"
                          ? n.text.startsWith("Recovered")
                            ? "Service recovered"
                            : "Incident opened"
                          : "Incident update",
                      detail: n.name || "",
                      kind: n.text.startsWith("Recovered") ? 0 : 1,
                    })),
                    ...d.audit.map((a) => ({
                      at: a.at,
                      title: a.action,
                      detail: a.actor,
                      kind: 2,
                    })),
                  ]
                    .sort((a, b) => b.at.localeCompare(a.at))
                    .slice(0, 4)
                    .map((n, i) => {
                      const I = [CheckCircle2, TriangleAlert, Settings2][
                        n.kind
                      ];
                      return (
                        <div className="activity" key={i}>
                          <span className={"mark c" + n.kind}>
                            <I size={16} />
                          </span>
                          <div>
                            <b>{n.title}</b>
                            <small>
                              {n.detail} · {fmt(n.at)}
                            </small>
                          </div>
                        </div>
                      );
                    })}
                  {!news.length && !d.audit.length && (
                    <p>Updates will appear after you add a monitor.</p>
                  )}
                </section>
              </div>
              {table}
            </>
          )}
          {tab === 1 && (
            <>
              {current && (
                <>
                  <section className="panel">
                    <div className="between">
                      <h2>{current.name}</h2>
                      <button
                        onClick={() => select(0)}
                        aria-label="Close details"
                      >
                        <X size={20} />
                      </button>
                    </div>
                    <p>
                      {current.url} · Every {current.interval / 60} min · Last
                      check {fmt(current.checked)}{" "}
                      {current.last && " · " + current.last}
                    </p>
                    <div className="actions">
                      {write &&
                        current.state !== "Down" &&
                        action(
                          current.state === "Paused" ? "Resume" : "Pause",
                          current.state === "Paused" ? "resume" : "pause",
                          current.id,
                        )}
                      {demo &&
                        current.state !== "Paused" &&
                        action(
                          current.state === "Down"
                            ? "Simulate recovery"
                            : "Simulate outage",
                          "test",
                          current.id,
                        )}
                    </div>
                  </section>
                  {chart}
                </>
              )}
              {table}
            </>
          )}
          {tab === 2 &&
            (d.incidents.length
              ? d.incidents.map((i) => (
                  <section className="panel" key={i.id}>
                    <div className="between">
                      <h2>{find(i.monitor_id)?.name}</h2>
                      <State s={i.closed ? "Resolved" : "Down"} />
                    </div>
                    {i.events.map((e, j) => (
                      <div className="entry" key={j}>
                        <small>
                          {fmt(e.at)} · {e.author}
                        </small>
                        {e.text}
                      </div>
                    ))}
                    {write && (
                      <button
                        className="link"
                        onClick={() => {
                          choose(i.id);
                          dialog("Add internal note");
                        }}
                      >
                        Add internal note
                      </button>
                    )}
                  </section>
                ))
              : section(
                  "No incidents",
                  "Two consecutive failed checks open an incident. A successful check resolves it.",
                ))}
          {tab === 3 && (
            <>
              {section(
                "Maintenance windows",
                "Times use your local timezone. During a window, checks continue but do not affect uptime or trigger incident changes.",
              )}
              {d.windows.map((w) => (
                <section key={w.id} className="panel">
                  <h2>{w.title}</h2>
                  <p>
                    {find(w.monitor_id)?.name} · {fmt(w.start)} to {fmt(w.end)}
                  </p>
                  {write &&
                    w.start > d.at &&
                    action("Cancel window", "cancel", w.id)}
                </section>
              ))}
              {!pending.length && <p>No upcoming maintenance.</p>}
            </>
          )}
          {tab === 4 && (
            <>
              <Banner items={subset} />
              {chart}
              <section className="panel">
                <h2>Check history</h2>
                <p>
                  Uptime is the share of successful checks. Response time
                  averages the available interval means. Gray gaps have no
                  eligible checks.
                </p>
                {subset.map((m) => (
                  <div key={m.id} className="row alignedRow">
                    <b>{m.name}</b>
                    <span>
                      {m.count} checks · {m.count - m.success} failed
                    </span>
                    <b>{pct([m])}</b>
                  </div>
                ))}
              </section>
            </>
          )}
          {tab === 5 && (
            <>
              <section className="panel">
                <h2>Team members</h2>
                {d.members.map((u) => (
                  <div className="row alignedRow" key={u.id}>
                    <b>{u.name}</b>
                    <span>{u.active ? u.role : "Disabled"}</span>
                    {owner && u.role !== "Owner" && u.active && (
                      <button
                        className="link"
                        onClick={() => {
                          choose(u.id);
                          dialog("Disable member");
                        }}
                      >
                        Disable
                      </button>
                    )}
                  </div>
                ))}
              </section>
              <section className="panel">
                <h2>Recent changes</h2>
                {d.audit.map((a, i) => (
                  <p key={i}>
                    {a.actor} · {a.action} · {fmt(a.at)}
                  </p>
                ))}
              </section>
            </>
          )}
          {tab === 6 && (
            <section className="panel">
              <h2>Public services</h2>
              <p>
                Published names, health, uptime, incident times and maintenance
                times are visible to everyone. URLs and notes stay private.
              </p>
              <div className="visHead visGrid">
                <span>Service</span>
                <span>Visibility</span>
                <span>{owner && "Action"}</span>
              </div>
              {items.map((m) => (
                <div key={m.id} className="visGrid visLine">
                  <b>{m.name}</b>
                  <span className={m.public ? "visibleTag" : "privateTag"}>
                    {m.public ? "Published" : "Private"}
                  </span>
                  {owner &&
                    action(m.public ? "Unpublish" : "Publish", "publish", m.id)}
                </div>
              ))}
              {!items.length && (
                <p>Add a monitor to choose what appears here.</p>
              )}
            </section>
          )}
          <footer>
            Linewatch ·{" "}
            {demo
              ? "Simulated data. Refresh to reset."
              : "Updated " + fmt(d.at)}
          </footer>
        </main>
      </div>
      <dialog ref={modal} onCancel={() => dialog()}>
        <div className="between">
          <h2>{box}</h2>
          <button aria-label="Close" onClick={() => dialog()}>
            <X size={19} />
          </button>
        </div>
        {warn}
        {demo && <p>Demo only. Changes reset when you reload.</p>}
        {box === "New monitor" && (
          <form onSubmit={(e) => submit(e, "add")}>
            <label>
              Service name
              <input
                name="name"
                maxLength={60}
                placeholder="Storefront"
                required
              />
            </label>
            <label>
              HTTPS endpoint
              <input
                name="url"
                type="url"
                maxLength={200}
                placeholder="https://example.com/health"
                required
              />
            </label>
            <small>
              {demo
                ? "No network requests will be made."
                : "Allowed hosts: " +
                  (d.hosts.join(", ") || "Set PROBE_HOSTS on the server.")}
            </small>
            <label>
              Check interval
              <select name="interval">
                {[1, 5, 15].map((n) => (
                  <option value={n * 60} key={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </label>
            {owner && (
              <label>
                <input name="public" type="checkbox" /> Publish on the status
                page
              </label>
            )}
            <button className="primary" disabled={busy}>
              Create monitor
            </button>
          </form>
        )}
        {box === "Schedule maintenance" && (
          <form onSubmit={(e) => submit(e, "schedule")}>
            <label>
              Title
              <input name="title" maxLength={90} required />
            </label>
            <label>
              Monitor
              <select name="id">
                {items.map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            {["start", "end"].map((k) => (
              <label key={k}>
                {k === "start" ? "Start" : "End"} (local)
                <input type="datetime-local" name={k} required />
              </label>
            ))}
            <button className="primary" disabled={busy}>
              Schedule window
            </button>
          </form>
        )}
        {box === "Add internal note" && (
          <form onSubmit={(e) => submit(e, "note")}>
            <textarea name="text" maxLength={400} aria-label="Note" required />
            <button className="primary" disabled={busy}>
              Save note
            </button>
          </form>
        )}
        {box === "Add member" && (
          <form onSubmit={(e) => submit(e, "member")}>
            <label>
              Username
              <input name="name" required />
            </label>
            {!demo && (
              <>
                <label>
                  Email
                  <input type="email" name="email" required />
                </label>
                <label>
                  Initial password (12+ characters)
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    required
                  />
                </label>
              </>
            )}
            <label>
              Access
              <select name="role">
                <option>Viewer</option>
                <option>Operator</option>
              </select>
            </label>
            <button className="primary" disabled={busy}>
              Create account
            </button>
          </form>
        )}
        {box === "Disable member" && (
          <>
            <p>
              This revokes access and invalidates the password for{" "}
              {d.members.find((u) => u.id === chosen)?.name}.
            </p>
            {action("Confirm disable", "access", chosen)}
          </>
        )}
        {box === "Preferences" && (
          <>
            <p>
              {!demo &&
                (d.smtp
                  ? "SMTP enabled."
                  : "Email delivery is in console mode.")}{" "}
              {demo
                ? "Simulated alerts stay in this demo."
                : "Incident and recovery notifications use your account email."}
            </p>
            {!demo && (
              <form onSubmit={(e) => submit(e, "password")}>
                <label>
                  Current password
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    name="current"
                  />
                </label>
                <label>
                  New password
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    name="password"
                    minLength={12}
                    maxLength={128}
                  />
                </label>
                <button className="primary" disabled={busy}>
                  Change password
                </button>
              </form>
            )}
            {action(d.email ? "Turn off emails" : "Enable emails", "email")}
          </>
        )}
        {box === "Activity" && (
          <>
            {[
              ...news.map((n) => ({ at: n.at, by: n.name, detail: n.text })),
              ...d.audit.map((a) => ({
                at: a.at,
                by: a.actor,
                detail: a.action,
              })),
            ]
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((n, i) => (
                <div className="entry" key={i}>
                  <small>
                    {n.by} · {fmt(n.at)}
                  </small>
                  {n.detail}
                </div>
              ))}
            {!news.length && !d.audit.length && <p>No recent changes.</p>}
          </>
        )}
        {box === "Notifications" && (
          <>
            {!news.length && <p>No alerts in this period.</p>}
            {news.map((e, i) => (
              <div className="entry" key={i}>
                <small>
                  {e.name} · {fmt(e.at)}
                </small>
                {e.text}
              </div>
            ))}
            {action("Mark as read", "read")}
          </>
        )}
      </dialog>
    </div>
  );
}
