export type Member = {
  id: number;
  name: string;
  role: string;
  active: boolean;
};
export type Monitor = {
  last?: string;
  id: number;
  name: string;
  url: string;
  interval: number;
  state: string;
  public: boolean;
  checked: string | null;
  points: (number | null)[];
  quality: (number | null)[];
  count: number;
  success: number;
};
export type Entry = { at: string; text: string; author: string };
export type Incident = {
  id: number;
  monitor_id: number;
  opened: string;
  closed: string | null;
  events: Entry[];
};
export type Maintenance = {
  id: number;
  title: string;
  monitor_id: number;
  start: string;
  end: string;
};
export type Data = {
  monitors: Monitor[];
  incidents: Incident[];
  windows: Maintenance[];
  at: string;
  user: Member;
  members: Member[];
  hosts: string[];
  email: boolean;
  read: string | null;
  smtp: boolean;
  failed: number;
  audit: { actor: string; action: string; at: string }[];
};
export type Payload = Record<string, string | number | boolean>;
export const hours: Record<string, number> = {
  "1h": 1,
  "24h": 24,
  "7d": 168,
  "30d": 720,
};
export const fmt = (n: string | null) =>
  n
    ? new Date(n).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Pending";
export const pct = (ms: Monitor[]) => {
  const n = ms.reduce((a, m) => a + m.count, 0);
  return n
    ? ((100 * ms.reduce((a, m) => a + m.success, 0)) / n).toFixed(2) + "%"
    : "No data";
};
export const mean = (ms: Monitor[]) => {
  const a = ms.flatMap((m) => m.points).filter((x): x is number => x != null);
  return a.length
    ? Math.round(a.reduce((v, x) => v + x, 0) / a.length) + " ms"
    : "No data";
};
let csrf = "";
export async function api(path: string, data?: Payload) {
  const res = await fetch("/api/" + path, {
    cache: "no-store",
    ...(data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const body = await res.json().catch(() => ({
    detail: "Unable to load data. Reload the page and sign in again.",
  }));
  if (body.csrf) csrf = body.csrf;
  if (!res.ok)
    throw Error(
      String(body.detail || Object.values(body).flat()[0] || "Request failed"),
    );
  return body;
}
