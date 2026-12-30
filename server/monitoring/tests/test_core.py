from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.utils.timezone import now

from ..models import Delivery, Incident, Monitor, Sample, Window
from ..probe import measure, resolve, target
from ..summary import summary
from ..tasks import dispatch, notify, record


@override_settings(
    PROBE_HOSTS={"example.com"},
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
    CHANNEL_LAYERS={"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}},
)
class Engine(TestCase):
    def setUp(self):
        cache.clear()
        self.m = Monitor.objects.create(name="Main", url="https://example.com/health")
        self.user = User.objects.create_user("test", "test@example.com", "local-test")

    def sample(self, ok=False):
        key = uuid4()
        Monitor.objects.filter(id=self.m.pk).update(lease=key)
        record(self.m.pk, key, ok, 200, "HTTP 200" if ok else "HTTP 503")
        self.m.refresh_from_db()
        return key

    def change(self, **data):
        return self.client.post("/api/change/", data, content_type="application/json")

    def test_transitions(self):
        self.sample()
        self.assertEqual(self.m.state, "Degraded")
        self.sample()
        self.sample()
        self.assertEqual(self.m.state, "Down")
        self.assertEqual(Incident.objects.count(), 1)
        self.sample(True)
        self.assertEqual(self.m.state, "Operational")
        self.assertEqual(Delivery.objects.count(), 2)
        self.assertTrue(Incident.objects.get().closed)

    def test_replay(self):
        token = self.sample()
        record(self.m.pk, token, False, 5, "HTTP 500")
        self.assertEqual(Sample.objects.count(), 1)

    def test_muted(self):
        Window.objects.create(
            monitor=self.m,
            title="private title",
            start=now() - timedelta(minutes=5),
            end=now() + timedelta(minutes=5),
        )
        self.sample()
        self.sample()
        self.assertFalse(Incident.objects.exists())
        m = summary("24h")["monitors"][0]
        self.assertEqual((m["state"], m["count"]), ("Maintenance", 0))

    def test_rollup(self):
        self.sample()
        self.sample(True)
        m = summary("30d")["monitors"][0]
        self.assertEqual(
            (len(m["points"]), m["points"][-1], m["quality"][-1]), (60, 200, 0.5)
        )

    def test_pause(self):
        self.m.state = "Paused"
        self.m.save()
        dispatch()
        self.m.refresh_from_db()
        self.assertFalse(self.m.lease)

    def test_stale(self):
        self.m.checked = now() - timedelta(minutes=8)
        self.m.save()
        self.assertEqual(summary("1h")["monitors"][0]["state"], "Stale")

    def test_mail(self):
        self.sample()
        self.sample()
        pk = Delivery.objects.get().pk
        notify(pk)
        notify(pk)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].bcc, ["test@example.com"])

    def test_public(self):
        self.sample()
        self.sample()
        self.assertFalse(self.client.get("/api/status/").json()["monitors"])
        self.m.public = True
        self.m.save()
        Window.objects.create(
            monitor=self.m,
            title="private title",
            start=now(),
            end=now() + timedelta(minutes=10),
        )
        cache.clear()
        payload = self.client.get("/api/status/").json()
        self.assertEqual(len(payload["monitors"]), 1)
        for term in ["example.com", "HTTP 503", "private title", "author", "user"]:
            self.assertNotIn(term, str(payload))

    def test_forbidden(self):
        self.assertEqual(self.client.get("/api/board/").status_code, 403)
        self.client.force_login(self.user)
        for action in [
            "member",
            "pause",
            "schedule",
            "note",
            "publish",
            "access",
            "add",
        ]:
            self.assertEqual(self.change(action=action, id=self.m.id).status_code, 403)

    def test_operator(self):
        self.user.is_staff = True
        self.user.save()
        self.client.force_login(self.user)
        self.assertEqual(self.change(action="publish", id=self.m.id).status_code, 403)
        self.assertEqual(self.change(action="pause", id=self.m.id).status_code, 200)

    def test_csrf(self):
        c = Client(enforce_csrf_checks=True)
        path = "/api/session/"
        args = (path, {"name": "test", "password": "local-test"}, "application/json")
        self.assertEqual(c.post(*args).status_code, 403)
        token = c.get(path).json()["csrf"]
        res = c.post(*args, HTTP_X_CSRFTOKEN=token)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["user"])
        self.assertEqual(
            c.post(
                "/api/change/", {"action": "read"}, content_type="application/json"
            ).status_code,
            403,
        )

    def test_limits(self):
        for _ in range(9):
            res = self.client.post(
                "/api/session/",
                {"name": "test", "password": "wrong"},
                content_type="application/json",
            )
        self.assertEqual(res.status_code, 429)

    def test_policy(self):
        self.assertEqual(
            target("https://example.com/health"), ("example.com", "/health")
        )
        for url in [
            "https://127.0.0.1",
            "https://example.com:8080",
            "http://example.com",
            "https://other.example.com",
            "https://example.com?secret",
            "https://user@example.com",
        ]:
            with self.assertRaises(ValueError):
                target(url)

    @patch("monitoring.probe.socket.getaddrinfo")
    def test_dns(self, dns):
        for ip in ["127.0.0.1", "10.0.0.1", "169.254.0.1", "224.1.2.3", "100.64.0.1"]:
            dns.return_value = [(0, 0, 0, 0, (a, 443)) for a in ["1.1.1.1", ip]]
            with self.assertRaises(ValueError):
                resolve("example.com")

    @patch("monitoring.probe.resolve", return_value="1.1.1.1")
    @patch("monitoring.probe.socket.create_connection")
    @patch("monitoring.probe.ssl.create_default_context")
    @patch("monitoring.probe.http.client.HTTPSConnection")
    def test_redirect_not_followed(self, conn, ctx, dial, dns):
        conn.return_value.getresponse.return_value.__enter__.return_value.status = 302
        ok, _, status = measure(self.m.url)
        self.assertEqual(status, "HTTP 302")
        self.assertTrue(ok)
        dial.assert_called_once_with(("1.1.1.1", 443), timeout=5)
        conn.return_value.request.assert_called_once()

    def test_operator_cannot_publish_on_creation(self):
        self.user.is_staff = True
        self.user.save()
        self.client.force_login(self.user)
        data = dict(
            action="add",
            name="Other",
            url="https://example.com/other",
            interval=300,
            public="true",
        )
        self.assertEqual(self.change(**data).status_code, 403)
        self.assertEqual(Monitor.objects.count(), 1)
        data.pop("public")
        self.assertEqual(self.change(**data).status_code, 200)
        self.assertFalse(Monitor.objects.get(name="Other").public)

    def test_missing_monitor_id_cannot_change_first_service(self):
        self.user.is_staff = True
        self.user.save()
        self.client.force_login(self.user)
        self.assertEqual(self.change(action="pause").status_code, 400)
        self.m.refresh_from_db()
        self.assertEqual(self.m.state, "Pending")

    def test_maintenance_overlap_and_cancel(self):
        self.user.is_staff = True
        self.user.save()
        self.client.force_login(self.user)
        start = now() + timedelta(days=1)
        data = dict(
            action="schedule",
            title="Upgrade",
            id=self.m.pk,
            start=start.isoformat(),
            end=(start + timedelta(hours=1)).isoformat(),
        )
        self.assertEqual(self.change(**data).status_code, 200)
        self.assertEqual(self.change(**data).status_code, 400)
        self.assertEqual(
            self.change(action="cancel", id=Window.objects.get().id).status_code, 200
        )
        self.assertFalse(Window.objects.exists())

    def test_delivery_failure_stays_pending(self):
        self.sample()
        self.sample()
        job = Delivery.objects.get()
        with (
            patch(
                "monitoring.tasks.send_alert",
                side_effect=OSError("transport unavailable"),
            ),
            self.assertRaises(OSError),
        ):
            notify(job.id)
        job.refresh_from_db()
        self.assertIsNone(job.sent)
        notify(job.id)
        job.refresh_from_db()
        self.assertIsNotNone(job.sent)

    def test_disable_member_ends_session(self):
        owner = User.objects.create_superuser(
            "admin", "owner@example.com", "example-test"
        )
        member_client = Client()
        member_client.force_login(self.user)
        self.client.force_login(owner)
        self.assertEqual(self.change(action="access", id=self.user.pk).status_code, 200)
        self.assertEqual(member_client.get("/api/board/").status_code, 403)
        self.user.refresh_from_db()
        self.assertFalse(self.user.has_usable_password())
