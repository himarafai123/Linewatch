import { Data, Payload, hours } from "./data";
const names = [
  "Edge API",
  "Main website",
  "Checkout",
  "Documentation",
  "Identity",
  "Media delivery",
];
export function seed(): Data {
  const date = (minutes: number) =>
    new Date(Date.now() + minutes * 60000).toISOString();
  const user = { id: 1, name: "Alex Morgan", role: "Owner", active: true };
  const monitors = names.map((name, i) => ({
    id: i + 1,
    name,
    url:
      "https://" +
      ["api", "www", "pay", "docs", "id", "cdn"][i] +
      ".example.com",
    state: "Operational",
    checked: date(-0.2 - i / 10),
    public: i !== 4,
    interval: 60,
    points: Array.from({ length: 60 }, (_, k) =>
      Math.round(
        100 +
          i * 13 +
          12 * Math.sin(k * 0.67 + i / 4) +
          10 * Math.cos(14.92 * k) +
          12 * Math.sin(3.32 * k) +
          19 * Math.cos(k * 0.31 + i / 6) +
          18 * Math.sin(81 * k + i * 8) +
          (k === 14 ? 38 : k === 37 ? 63 : k === 52 ? 27 : 0),
      ),
    ),
    quality: Array.from({ length: 60 }, (_, j) =>
      i === 2 && j === 37 ? 0.83 : 1,
    ),
    count: 1440,
    success: i === 2 ? 1436 : 1440,
  }));
  return {
    monitors,
    user,
    at: date(0),
    members: [
      user,
      { id: 2, name: "Leah Chen", role: "Operator", active: true },
      { id: 3, name: "Tom Silva", role: "Viewer", active: true },
    ],
    hosts: ["example.com"],
    read: null,
    email: true,
    failed: 0,
    smtp: false,
    audit: [
      { at: date(-160), actor: "Leah Chen", action: "Published Main website" },
      { at: date(-820), actor: "Alex Morgan", action: "Added Identity" },
    ],
    windows: [
      {
        id: 1,
        monitor_id: 1,
        title: "Database upgrade",
        start: date(740),
        end: date(780),
      },
    ],
    incidents: [
      {
        id: 1,
        monitor_id: 3,
        opened: date(-534),
        closed: date(-530),
        events: [
          {
            at: date(-534),
            author: "Linewatch",
            text: "Two consecutive failures. HTTP 503.",
          },
          {
            at: date(-532),
            author: "Leah Chen",
            text: "Rolled back the checkout release.",
          },
          {
            at: date(-530),
            author: "Linewatch",
            text: "Recovered after a successful check.",
          },
        ],
      },
    ],
  };
}
export function simulate(d: Data, x: Payload): Data {
  const t = structuredClone(d),
    m = t.monitors.find((s) => s.id === Number(x.id)),
    at = new Date().toISOString(),
    id = Date.now();
  const event = (text: string, author = "Linewatch") => ({ at, text, author });
  switch (x.action) {
    case "add":
      if (!/^https:\/\/[a-z0-9.-]+(\/[\w./~-]*)?$/i.test(String(x.url)))
        throw Error("Use a simple HTTPS URL.");
      if (t.monitors.some((m) => m.name === x.name || m.url === x.url))
        throw Error("Name or URL already used.");
      t.monitors.push({
        ...seed().monitors[0],
        id,
        name: String(x.name),
        url: String(x.url),
        interval: Number(x.interval),
        public: !!x.public,
        checked: at,
      });
      break;
    case "schedule":
      if (+new Date(String(x.start)) <= Date.now() || x.end <= x.start)
        throw Error("Choose a future start and later end.");
      if (
        Date.parse(String(x.end)) - Date.parse(String(x.start)) >
        7 * 86400000
      )
        throw Error("Select a window up to seven days long.");
      if (
        t.windows.some(
          (w) =>
            w.monitor_id === Number(x.id) &&
            w.start < String(x.end) &&
            w.end > String(x.start),
        )
      )
        throw Error("This window overlaps existing maintenance.");
      t.windows.push({
        id,
        monitor_id: Number(x.id),
        start: String(x.start),
        end: String(x.end),
        title: String(x.title),
      });
      break;
    case "cancel":
      t.windows = t.windows.filter((w) => w.id !== x.id);
      break;
    case "note":
      t.incidents
        .find((i) => i.id === x.id)
        ?.events.push(event(String(x.text), d.user.name));
      break;
    case "email":
      t.email = !t.email;
      break;
    case "read":
      t.read = at;
      break;
    case "access":
      t.members.find((u) => u.id === x.id)!.active = false;
      break;
    case "member":
      t.members.push({
        id,
        name: String(x.name),
        active: true,
        role: String(x.role),
      });
      break;
    case "publish":
      if (m) m.public = !m.public;
      break;
    case "pause":
    case "resume":
      if (m) m.state = x.action === "pause" ? "Paused" : "Operational";
      break;
    case "test":
      if (!m) break;
      if (m.state === "Down") {
        const i = t.incidents.find((a) => !a.closed && a.monitor_id === m.id)!;
        i.closed = at;
        i.events.push(event("Recovered after a successful check."));
        m.state = "Operational";
        m.quality = [...m.quality.slice(1), 1];
        m.count++;
        m.success++;
      } else {
        m.state = "Down";
        m.quality[59] = 0;
        m.success = Math.max(0, m.success - 2);
        t.incidents.unshift({
          id,
          monitor_id: m.id,
          opened: at,
          closed: null,
          events: [event("Two consecutive failures. HTTP 503.")],
        });
      }
  }
  t.at = at;
  return t;
}

export function demoRange(data: Data, period: string): Data {
  const base = seed().monitors;
  const since = Date.now() - hours[period] * 3600000;
  const monitors = data.monitors.map((m, i) => {
    const count = Math.max(1, Math.floor((hours[period] * 3600) / m.interval));
    const quality = Array<number>(60).fill(1);
    let failures = 0;
    for (const incident of data.incidents) {
      if (
        incident.monitor_id !== m.id ||
        (incident.closed && Date.parse(incident.closed) < since)
      )
        continue;
      const slot = Math.max(
        0,
        Math.min(
          59,
          Math.floor(
            (Date.parse(incident.opened) - since) / (hours[period] * 60000),
          ),
        ),
      );
      const missed = incident.closed
        ? Math.max(
            2,
            Math.round(
              (Date.parse(incident.closed) - Date.parse(incident.opened)) /
                (1000 * m.interval),
            ),
          )
        : 2;
      failures += missed;
      quality[slot] = Math.max(0, 1 - (missed * 60) / count);
    }
    return {
      ...m,
      count,
      quality,
      success: Math.max(0, count - failures),
      points: base[i % base.length].points.map(
        (p, j) =>
          Number(p) +
          (period === "24h" ? 0 : Math.round(15 * Math.sin(j * hours[period]))),
      ),
    };
  });
  return { ...data, monitors };
}
