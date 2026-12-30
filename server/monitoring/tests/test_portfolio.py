import io

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from ..models import Monitor
from ..summary import summary


@override_settings(
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
    PROBE_HOSTS={"brief-cove.vercel.app", "reclaim-seven-bay.vercel.app",
                 "soundings-alpha.vercel.app", "hima-rafai.vercel.app"},
)
class PortfolioTests(TestCase):
    def test_idempotent_and_private(self):
        Monitor.objects.create(name="My site", url="https://brief-cove.vercel.app")
        for _ in range(2):
            call_command("add_portfolio", stdout=io.StringIO())
        self.assertEqual(Monitor.objects.count(), 4)
        items = summary("24h", public=True)["monitors"]
        self.assertEqual(len(items), 3)
        self.assertTrue(all(m["state"] == "Pending" and m["count"] == 0 for m in items))

    @override_settings(PROBE_HOSTS={"brief-cove.vercel.app"})
    def test_incomplete_approval_rolls_back(self):
        with self.assertRaises(CommandError):
            call_command("add_portfolio", stdout=io.StringIO())
        self.assertFalse(Monitor.objects.exists())
