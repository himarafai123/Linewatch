from datetime import timedelta

from django.db import connection
from django.db.models import Avg, Count, F, FloatField, IntegerField, Q
from django.db.models.functions import Cast, Extract, Floor
from django.utils.timezone import now

from .models import Incident, Monitor, Sample, Window


def summary(period, public=False):
    t = now()
    hours = {"1h": 1, "24h": 24, "7d": 168, "30d": 720}.get(period, 24)
    step = hours * 60
    since = t - timedelta(hours=hours)
    monitors = Monitor.objects.filter(archived=False).order_by("id")
    if public:
        monitors = monitors.filter(public=True)
    if not public:
        from django.db.models import OuterRef, Subquery

        monitors = monitors.annotate(
            last=Subquery(
                Sample.objects.filter(monitor_id=OuterRef("pk"))
                .order_by("-at")
                .values("result")[:1]
            )
        )
    data = {
        m.id: {
            "id": m.id,
            "name": m.name,
            "state": m.state,
            "checked": m.checked,
            "points": [None] * 60,
            "quality": [None] * 60,
            "count": 0,
            "success": 0,
            **(
                {}
                if public
                else {
                    "url": m.url,
                    "last": m.last,
                    "interval": m.interval,
                    "public": m.public,
                }
            ),
        }
        for m in monitors
    }
    windows = list(
        Window.objects.filter(monitor_id__in=data, end__gt=since)
        .order_by("start")
        .values("id", "title", "monitor_id", "start", "end")
    )
    for w in windows:
        if public:
            w.pop("title", None)
        if w["start"] <= t < w["end"]:
            data[w["monitor_id"]]["state"] = "Maintenance"
    for m in monitors:
        if (
            m.state != "Paused"
            and m.checked
            and (t - m.checked).total_seconds() > m.interval * 2 + 60
            and data[m.id]["state"] != "Maintenance"
        ):
            data[m.id]["state"] = "Stale"
    # Aggregate in PostgreSQL. Send 60 fixed slots per service even for 30 days.
    qs = Sample.objects.filter(
        monitor_id__in=data, at__gte=since, at__lte=t, excluded=False
    )
    if connection.vendor == "postgresql":
        groups = (
            qs.annotate(
                slot=Cast(
                    Floor(
                        (Cast(Extract("at", "epoch"), FloatField()) - since.timestamp())
                        / step
                    ),
                    IntegerField(),
                )
            )
            .values("monitor_id", "slot")
            .annotate(
                n=Count("id"),
                good=Count("id", filter=Q(ok=True)),
                avg=Avg("ms", filter=Q(ok=True)),
            )
            .order_by()
        )
    else:
        buckets = {}
        for mid, at, ms, ok in qs.values_list("monitor_id", "at", "ms", "ok"):
            slot = int((at - since).total_seconds() / step)
            b = buckets.setdefault(
                (mid, slot), dict(monitor_id=mid, slot=slot, n=0, good=0, avg=0)
            )
            b["n"] += 1
            if ok:
                b["good"] += 1
                b["avg"] += (ms - b["avg"]) / b["good"]
        groups = buckets.values()
    for g in groups:
        d = data[g["monitor_id"]]
        i = max(0, min(59, g["slot"]))
        d["points"][i] = round(g["avg"]) if g["avg"] is not None and g["good"] else None
        d["quality"][i] = g["good"] / g["n"]
        d["count"] += g["n"]
        d["success"] += g["good"]
    incidents = []
    timeline = (
        Incident.objects.filter(monitor_id__in=data)
        .filter(Q(closed=None) | Q(closed__gte=since))
        .order_by(F("closed").desc(nulls_first=True), "-opened")[:100]
    )
    if not public:
        timeline = timeline.prefetch_related("events")
    for inc in timeline:
        events = (
            []
            if public
            else [
                {"id": e.id, "text": e.text, "at": e.at, "author": e.author}
                for e in sorted(inc.events.all(), key=lambda e: e.id)
            ]
        )
        incidents.append(
            dict(
                id=inc.id,
                monitor_id=inc.monitor_id,
                opened=inc.opened,
                closed=inc.closed,
                events=events,
            )
        )
    return dict(
        monitors=list(data.values()), windows=windows, incidents=incidents, at=t
    )
