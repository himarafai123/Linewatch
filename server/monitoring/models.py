from django.contrib.auth.models import User
from django.db import models
from django.utils.timezone import now


class Monitor(models.Model):
    name = models.CharField(max_length=60, unique=True)
    url = models.URLField(unique=True)
    interval = models.PositiveIntegerField(default=60)
    public = models.BooleanField(default=False)
    state = models.CharField(max_length=16, default="Pending")
    failures = models.PositiveIntegerField(default=0)
    due = models.DateTimeField(default=now, db_index=True)
    checked = models.DateTimeField(null=True)
    lease = models.UUIDField(null=True)
    archived = models.BooleanField(default=False)


class Sample(models.Model):
    monitor = models.ForeignKey(Monitor, on_delete=models.CASCADE)
    at = models.DateTimeField(default=now, db_index=True)
    ms = models.PositiveIntegerField()
    ok = models.BooleanField()
    excluded = models.BooleanField(default=False)
    result = models.CharField(max_length=60)

    class Meta:
        indexes = [models.Index(fields=["monitor", "at"])]


class Incident(models.Model):
    monitor = models.ForeignKey(Monitor, on_delete=models.PROTECT)
    opened = models.DateTimeField(default=now)
    closed = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["monitor"], condition=models.Q(closed=None), name="single_open"
            )
        ]


class Event(models.Model):
    incident = models.ForeignKey(
        Incident, related_name="events", on_delete=models.CASCADE
    )
    at = models.DateTimeField(default=now)
    text = models.CharField(max_length=400)
    author = models.CharField(max_length=150, default="Linewatch")


class Window(models.Model):
    monitor = models.ForeignKey(Monitor, on_delete=models.PROTECT)
    start = models.DateTimeField()
    end = models.DateTimeField()
    title = models.CharField(max_length=90)


class Preference(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    email = models.BooleanField(default=True)
    read = models.DateTimeField(null=True)


class Audit(models.Model):
    at = models.DateTimeField(default=now)
    actor = models.CharField(max_length=150)
    action = models.CharField(max_length=200)


class Delivery(models.Model):
    event = models.OneToOneField(Event, on_delete=models.CASCADE)
    due = models.DateTimeField(default=now, db_index=True)
    attempts = models.PositiveIntegerField(default=0)
    sent = models.DateTimeField(null=True)
