import { useEffect, useRef, useState } from "react";
import { Monitor, mean, pct, hours, fmt } from "../lib/data";
import { CircleCheck, TriangleAlert, Clock3 } from "lucide-react";

export function Terrain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = -100;
    function draw(t: number) {
      if (!mq.matches) frame = requestAnimationFrame(draw);
      if (
        t - last < 50 ||
        document.hidden ||
        canvas.getBoundingClientRect().bottom < 0
      )
        return;
      last = t;
      const time = mq.matches ? 0 : t / 3200;
      const W = canvas.width,
        H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      for (let row = 0; row < 45; row++) {
        const z = row / 44;
        ctx.beginPath();
        for (let j = 0; j <= 180; j++) {
          const x = j / 180;
          const peak = (c: number, w: number) =>
            Math.exp(-(((x - c) / w) ** 2));
          const ridge =
            peak(0.56 + z * 0.23 + 0.025 * Math.sin(time), 0.13) * 0.48 +
            peak(0.92 - z * 0.08, 0.085) * 0.23 +
            peak(0.32 - z * 0.12, 0.13) * 0.13;
          const y =
            0.55 +
            0.64 * z -
            ridge * (0.74 + 0.23 * Math.sin(z * 5 + time * 0.7)) +
            0.085 * Math.sin(11 * x + z * 4 + time * 0.6) +
            0.052 * Math.cos(16 * x - z * 5 + time);
          ctx.lineTo(x * W, y * H);
        }
        ctx.strokeStyle = "rgba(27,79,239," + (0.24 + 0.6 * z) + ")";
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
    }
    function restart() {
      cancelAnimationFrame(frame);
      last = -100;
      draw(0);
    }
    restart();
    mq.addEventListener("change", restart);
    return () => {
      mq.removeEventListener("change", restart);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <canvas
      className="terrain"
      width="1280"
      height="460"
      ref={ref}
      aria-hidden
    />
  );
}

export function Banner({ items }: { items: Monitor[] }) {
  const states = items.map((m) => m.state);
  const issue = states.some((s) => ["Down", "Degraded"].includes(s)),
    good = items.length > 0 && states.every((s) => s === "Operational");
  const title = !items.length
    ? "No monitors yet"
    : issue
      ? "Service disruption"
      : states.includes("Stale")
        ? "Checks overdue"
        : states.includes("Maintenance")
          ? "Under maintenance"
          : good
            ? "All systems operational"
            : "Monitoring in progress";
  const Badge = good ? CircleCheck : issue ? TriangleAlert : Clock3;
  return (
    <section className="banner">
      <Terrain />
      <div className="front">
        <h2>
          <Badge
            size={26}
            color={good ? "#00875f" : issue ? "#ce442b" : "#2856ed"}
          />
          {title}
        </h2>
        <div className="stats">
          {[
            ["Uptime", pct(items)],
            ["Avg. response", mean(items)],
            [
              "Healthy monitors",
              states.filter((s) => s === "Operational").length +
                " / " +
                items.length,
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function History({ m }: { m: Monitor }) {
  return (
    <div className="strip" aria-label={"Uptime " + pct([m])}>
      {m.quality.map((x, i) => (
        <i
          key={i}
          title={x == null ? "No observations" : (100 * x).toFixed(2) + "%"}
          style={{
            background:
              x == null
                ? "#e5e8ed"
                : x === 1
                  ? "#21ac86"
                  : x === 0
                    ? "#e55e49"
                    : "#f5ac41",
          }}
        />
      ))}
    </div>
  );
}

export function Chart({
  items,
  range,
  at,
}: {
  items: Monitor[];
  range: string;
  at: string;
}) {
  const [hover, set] = useState<number | null>(null);
  const slots = Array.from({ length: 60 }, (_, i) =>
    items.map((m) => m.points[i]).filter((x): x is number => x !== null),
  );
  const series = slots.map((xs) =>
    xs.length ? Math.round(xs.reduce((x, y) => x + y, 0) / xs.length) : null,
  );
  const max = Math.max(
    100,
    Math.ceil(Math.max(...series.map((x) => x || 0)) / 100) * 100,
  );
  const X = (i: number) => (i / 59) * 720,
    Y = (v: number) => 172 - (v / max) * 168;
  const label = (i: number) =>
    new Date(Date.parse(at) - (hours[range] * 3600000 * (59 - i)) / 60);
  const tick = (i: number) =>
    label(i).toLocaleString(
      "en-GB",
      hours[range] <= 24
        ? { hour: "2-digit", minute: "2-digit" }
        : { day: "numeric", month: "short" },
    );
  let path = "",
    fill = "",
    start = 0;
  series.forEach((v, i) => {
    if (v == null) return;
    if (series[i - 1] == null) {
      start = i;
      path += "M" + X(i) + " " + Y(v);
      fill += "M" + X(i) + " 172L" + X(i) + " " + Y(v);
    } else {
      const mid = (X(i - 1) + X(i)) / 2;
      const seg =
        "C" +
        mid +
        " " +
        Y(series[i - 1]!) +
        " " +
        mid +
        " " +
        Y(v) +
        " " +
        X(i) +
        " " +
        Y(v);
      path += seg;
      fill += seg;
    }
    if (series[i + 1] == null)
      fill += "L" + X(i) + " 172L" + X(start) + " 172Z";
  });
  return (
    <div
      className="plot"
      tabIndex={0}
      role="group"
      aria-label="Mean response times. Use left and right keys to inspect intervals."
      onBlur={() => set(null)}
      onKeyDown={(e) => {
        if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
          e.preventDefault();
          set(
            Math.min(
              59,
              Math.max(0, (hover ?? 29) + (e.key === "ArrowRight" ? 1 : -1)),
            ),
          );
        }
      }}
      onPointerLeave={() => set(null)}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        set(
          Math.max(
            0,
            Math.min(59, Math.round((59 * (e.clientX - r.left)) / r.width)),
          ),
        );
      }}
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <span className="yt" style={{ top: 2.3 + 24.4 * i + "%" }} key={i}>
          {max - (i * max) / 4}
        </span>
      ))}
      <svg viewBox="0 0 720 172" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="gradient" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#3560ff" stopOpacity=".3" />
            <stop offset="1" stopColor="#3560ff" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {[4, 46, 88, 130, 172].map((y) => (
          <path
            key={y}
            d={"M0 " + y + "H720"}
            stroke="#dfe4ee"
            strokeDasharray="4 4"
          />
        ))}
        <path d={fill} fill="url(#gradient)" />
        <path
          className="trace"
          key={range}
          d={path}
          fill="none"
          stroke="#2454ee"
          strokeWidth="2.4"
          vectorEffect="non-scaling-stroke"
        />
        {series.map((v, i) =>
          v !== null &&
          ((series[i - 1] == null && series[i + 1] == null) ||
            i === 59 ||
            hover === i) ? (
            <circle
              key={i}
              cx={X(i)}
              cy={Y(v)}
              r="5"
              strokeWidth="2"
              stroke="white"
              fill="#224ffd"
            />
          ) : null,
        )}
      </svg>
      {!path && <span className="nodata">Waiting for successful checks</span>}
      <div className="xt">
        {[0, 12, 24, 36, 48, 59].map((i) => (
          <span key={i}>{i === 59 ? "Now" : tick(i)}</span>
        ))}
      </div>
      {hover != null && (
        <div className="cursor" style={{ left: (hover / 59) * 100 + "%" }}>
          <div className="tip" style={hover > 29 ? { right: 4 } : { left: 4 }}>
            {fmt(label(hover).toISOString())}
            <b>{series[hover] == null ? "No data" : series[hover] + " ms"}</b>
          </div>
        </div>
      )}
    </div>
  );
}
