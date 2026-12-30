import uuid
from datetime import timedelta

from asgiref.sync import async_to_sync
from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from channels.layers import get_channel_layer
from django.contrib.auth.models import User
from django.db import transaction
from django.utils.timezone import now

from .models import Audit, Delivery, Event, Incident, Monitor, Sample, Window
from .probe import measure


def signal():
    async_to_sync(get_channel_layer().group_send)("dashboard", {"type": "invalidate"})


@shared_task
def dispatch():
    # A lease outlives the task limit. A crashed worker loses its lease automatically.
    with transaction.atomic():
        for m in (
            Monitor.objects.select_for_update(skip_locked=True)
            .filter(archived=False, due__lte=now())
            .exclude(state="Paused")
            .order_by("due")[:40]
        ):
            m.lease = uuid.uuid4()
            m.due = now() + timedelta(seconds=50)
            m.save(update_fields=["lease", "due"])
            transaction.on_commit(
                lambda m=m: check.apply_async(args=[m.pk, str(m.lease)], expires=20),
                robust=True,
            )
        for row in Delivery.objects.select_for_update(skip_locked=True).filter(
            sent=None, due__lte=now(), attempts__lt=5
        )[:25]:
            row.due = now() + timedelta(minutes=5)
            row.attempts += 1
            row.save()
            transaction.on_commit(lambda row=row: notify.delay(row.id), robust=True)


@shared_task(time_limit=23, soft_time_limit=18)
def check(pk, token):
    m = Monitor.objects.filter(pk=pk, lease=token, archived=False).first()
    if not m:
        return
    try:
        outcome = measure(m.url)
    except SoftTimeLimitExceeded:
        outcome = False, 18000, "Timeout"
    record(pk, token, *outcome)


@transaction.atomic
def record(pk, token, ok, ms, result):
    m = (
        Monitor.objects.select_for_update()
        .filter(pk=pk, lease=token, archived=False)
        .first()
    )
    if not m:
        return
    t = now()
    muted = Window.objects.filter(monitor=m, start__lte=t, end__gt=t).exists()
    Sample.objects.create(monitor=m, ok=ok, ms=ms, result=result, excluded=muted, at=t)
    m.checked = t
    m.lease = None
    m.due = t + timedelta(seconds=m.interval)
    active = Incident.objects.filter(monitor=m, closed=None).first()
    event = None
    if muted:
        m.failures = 0
        if not active:
            m.state = "Pending"
    elif ok:
        m.state = "Operational"
        m.failures = 0
        if active:
            active.closed = t
            active.save()
            event = Event.objects.create(
                incident=active, text="Recovered after a successful check."
            )
    else:
        m.failures += 1
        m.state = "Down" if active or m.failures >= 2 else "Degraded"
        if not active and m.state == "Down":
            event = Event.objects.create(
                incident=Incident.objects.create(monitor=m, opened=t),
                text=f"Two consecutive failures. {result}.",
            )
    if event:
        Delivery.objects.create(event=event)
    m.save()
    transaction.on_commit(signal, robust=True)


@shared_task(time_limit=120)
def notify(pk):
    row = Delivery.objects.select_related("event__incident__monitor").get(pk=pk)
    if row.sent:
        return
    ev = row.event
    recipients = list(
        User.objects.filter(is_active=True)
        .exclude(preference__email=False)
        .exclude(email="")
        .values_list("email", flat=True)
    )
    if recipients:
        send_alert(ev, recipients)
    row.sent = now()
    row.save(update_fields=["sent"])


def send_alert(ev, recipients):
    from django.core.mail import EmailMessage

    message = EmailMessage(
        f"Linewatch | {ev.incident.monitor.name}",
        f"{ev.at:%Y-%m-%d %H:%M UTC}\n{ev.text}",
        bcc=recipients,
    )
    if not message.send():
        raise OSError("Email transport returned no deliveries")


@shared_task
def prune():
    from django.contrib.sessions.models import Session

    Sample.objects.filter(at__lt=now() - timedelta(days=31)).delete()
    Session.objects.filter(expire_date__lt=now()).delete()
    Audit.objects.filter(at__lt=now() - timedelta(days=180)).delete()
