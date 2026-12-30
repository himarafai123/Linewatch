import { Data, fmt, pct } from "../lib/data";
import { Banner, History } from "./Telemetry";
export function Brand() {
  return (
    <div className="brand">
      <svg width="34" height="34" viewBox="0 0 40 40" aria-hidden>
        <rect width="40" height="40" rx="11" fill="#244fff" />
        <path
          d="M7 23l6-10m0 16 10-18m-3 18 10-18m-2 14 5-9"
          stroke="white"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      Linewatch
    </div>
  );
}
export function State({ s }: { s: string }) {
  return (
    <span className={"state " + s}>
      <i />
      {s}
    </span>
  );
}
export function Public({ data: d, back }: { data: Data; back?: () => void }) {
  const items = d.monitors.filter((m) => !back || m.public),
    find = (id: number) => items.find((m) => m.id === id);
  return (
    <main className="public">
      <header>
        <Brand />
        {back ? (
          <button onClick={back}>Back to demo</button>
        ) : (
          <a href="/">Home</a>
        )}
      </header>
      <h1>Service status</h1>
      <p>
        {back ? "Simulated status · " : ""}Past 24 hours · Updated {fmt(d.at)}
      </p>
      {items.length > 0 && <Banner items={items} />}
      <section className="panel">
        <h2>Service health</h2>
        {items.map((m) => (
          <div className="row statusRow" key={m.id}>
            <div>
              <b>{m.name}</b>
              <State s={m.state} />
            </div>
            <History m={m} />
            <small>{pct([m])}</small>
          </div>
        ))}
        {!items.length && <p>No published services yet.</p>}
      </section>
      <section className="panel">
        <h2>Maintenance</h2>
        {d.windows
          .filter((w) => find(w.monitor_id) && w.end > d.at)
          .map((w) => (
            <p key={w.id}>
              {find(w.monitor_id)?.name} · {fmt(w.start)} to {fmt(w.end)}
            </p>
          ))}
        {!d.windows.some((w) => find(w.monitor_id) && w.end > d.at) && (
          <p>Nothing scheduled.</p>
        )}
      </section>
      <section className="panel">
        <h2>Incidents in the past day</h2>
        {d.incidents
          .filter((i) => find(i.monitor_id))
          .map((i) => (
            <p key={i.id}>
              {find(i.monitor_id)?.name} · {fmt(i.opened)} ·{" "}
              {i.closed ? "Resolved " + fmt(i.closed) : "Investigating"}
            </p>
          ))}
        {!d.incidents.some((i) => find(i.monitor_id)) && (
          <p>No incidents reported.</p>
        )}
      </section>
    </main>
  );
}
