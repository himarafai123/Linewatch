"use client";
import { useState } from "react";
import { Brand } from "./Status";
const stages = [
  {
    time: "09:40",
    name: "Operational",
    title: "Checks passing",
    detail:
      "Checkout is responding normally. Every successful check adds a new response time to the chart.",
    index: 12,
  },
  {
    time: "09:42",
    name: "Degraded",
    title: "First failure",
    detail:
      "Checkout returned HTTP 503. Linewatch records the failure and waits for the next scheduled check.",
    index: 14,
  },
  {
    time: "09:43",
    name: "Down",
    title: "Incident opened",
    detail:
      "A second failure opens one incident. The team gets an alert and the public status page shows the disruption.",
    index: 15,
  },
  {
    time: "09:48",
    name: "Recovered",
    title: "Service restored",
    detail:
      "Checkout responded successfully. Linewatch closes the incident, records the recovery and queues the all-clear email.",
    index: 20,
  },
];
const times = [
  130,
  111,
  127,
  122,
  145,
  116,
  138,
  107,
  113,
  170,
  132,
  148,
  133,
  259,
  null,
  null,
  null,
  null,
  null,
  null,
  184,
  148,
  114,
  120,
  133,
  112,
  126,
  131,
  107,
  125,
  119,
  146,
  117,
];
const y = (i: number) => 196 - (times[i] ?? 0) * 0.54;
const line = (first: number, last: number) =>
  times
    .slice(first, last + 1)
    .map((_, j) => (j ? "L" : "M") + (first + j) * 32 + " " + y(first + j))
    .join(" ");
export default function Landing({ offline = false }: { offline?: boolean }) {
  const [step, select] = useState(2);
  const stage = stages[step];
  const demo = offline ? "#demo" : "/demo/";
  return (
    <main className="landing">
      <header>
        <Brand />
        <div>
          <a href="#replay">Incident replay</a>
          <a href={offline ? "#sample" : "/status/"}>
            {offline ? "Sample status" : "Live status"}
          </a>
          {!offline && (
            <a href="/workspace/" className="secondary">
              Team sign in
            </a>
          )}
        </div>
      </header>
      <section className="intro">
        <small>Self-hosted uptime monitoring</small>
        <h1>
          Catch downtime.
          <br />
          <em>Trace the recovery.</em>
        </h1>
        <p>
          Check your sites, alert your team and keep customers informed with a
          public status page.
        </p>
        <div>
          <a className="primary" href={demo}>
            Explore demo
          </a>
          <a className="secondary" href={offline ? "#sample" : "/status/"}>
            {offline ? "View sample status" : "View live status"}
          </a>
        </div>
      </section>
      <section id="replay" className="replay">
        <div className="replayTop">
          <div>
            <h2>Checkout</h2>
            <small>Incident replay · Sample data</small>
          </div>
          <span className={"stage s" + step}>
            {stage.time} &nbsp; {stage.name}
          </span>
        </div>
        <div className="trace" aria-hidden="true">
          <svg viewBox="0 0 1024 200" preserveAspectRatio="none">
            <defs>
              <linearGradient id="lake" x2="0" y2="1">
                <stop stopColor="#2454ff" stopOpacity=".26" />
                <stop offset="1" stopColor="#2454ff" stopOpacity=".02" />
              </linearGradient>
              <pattern
                id="gap"
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
              >
                <path d="M0 8L8 0" stroke="#dc7150" opacity=".18" />
              </pattern>
            </defs>
            <rect width="192" height="193" x="448" fill="url(#gap)" />
            {[
              [0, 13],
              [20, 32],
            ].map(([f, l]) => (
              <g key={f}>
                <path
                  fill="url(#lake)"
                  d={line(f, l) + "V196H" + f * 32 + "Z"}
                />
                <path
                  stroke="#244ff1"
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="2.6"
                  strokeLinejoin="round"
                  d={line(f, l)}
                />
              </g>
            ))}
            <path
              d="M448 193H640"
              stroke="#ce5025"
              vectorEffect="non-scaling-stroke"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          </svg>
          <span className="outage">503</span>
          <div
            className={"needle s" + step}
            style={{
              left: (stage.index * 100) / 32 + "%",
              height: (times[stage.index] ? y(stage.index) : 193) / 2 + "%",
            }}
          >
            <i />
          </div>
        </div>
        <div className="times">
          {["09:28", "09:36", "09:44", "09:52", "10:00"].map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
        <div className="sequence">
          {stages.map((s, i) => (
            <button
              key={s.time}
              aria-pressed={i === step}
              onClick={() => select(i)}
            >
              <small>{s.time}</small>
              {s.title}
            </button>
          ))}
        </div>
        <p aria-live="polite">{stage.detail}</p>
      </section>
      <footer>
        <Brand />
        <a href={demo}>Try the dashboard</a>
      </footer>
    </main>
  );
}
