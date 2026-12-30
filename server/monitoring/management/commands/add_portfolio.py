"""Provision approved public monitors once. Never overwrite an existing choice."""
import json
from pathlib import Path

from django.core.cache import cache
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q

from monitoring.models import Audit, Monitor
from monitoring.probe import target


class Command(BaseCommand):
    help = "Add missing portfolio sites as public five-minute monitors."

    @transaction.atomic
    def handle(self, *args, **options):
        path = Path(__file__).resolve().parents[2] / "portfolio.json"
        for name, host in json.loads(path.read_text()).items():
            url = f"https://{host}/"
            try:
                target(url)
            except ValueError as err:
                raise CommandError(f"Approve {host} in PROBE_HOSTS first.") from err
            if Monitor.objects.filter(Q(name__iexact=name) | Q(url__in=[url, url[:-1]])).exists():
                self.stdout.write(f"Preserved existing name or URL for {name}. Check visibility in Public status.")
                continue
            if Monitor.objects.filter(archived=False).count() >= 40:
                raise CommandError("Monitor limit reached. No changes saved.")
            Monitor.objects.create(name=name, url=url, interval=300, public=True)
            Audit.objects.create(actor="Setup", action="Published " + name)
            self.stdout.write(f"Added {name}. Awaiting a real check.")
        transaction.on_commit(lambda: cache.delete("published"), robust=True)
