import hashlib
from datetime import timedelta

from django.conf import settings
from django.contrib import auth
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError as Invalid
from django.db import IntegrityError, transaction
from django.middleware.csrf import get_token
from django.utils.timezone import now
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers as s
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, Throttled
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import Audit, Delivery, Event, Incident, Monitor, Preference, Window
from .probe import target
from .summary import summary
from .tasks import signal


def role(u):
    return "Owner" if u.is_superuser else "Operator" if u.is_staff else "Viewer"


def profile(u):
    return dict(id=u.pk, name=u.username, role=role(u), active=u.is_active)


@never_cache
@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def session(request):
    if not isinstance(request.data, dict):
        raise s.ValidationError("Expected an object.")
    if request.method == "POST":
        if request.data.get("logout"):
            auth.logout(request)
        else:
            name = str(request.data.get("name", ""))[:150]
            for category, val, n in [
                ("address", request.META.get("REMOTE_ADDR", "local"), 25),
                ("name", name.lower(), 8),
            ]:
                key = f"login:{category}:" + hashlib.sha256(val.encode()).hexdigest()
                cache.add(key, 0, 300)
                if cache.incr(key) > n:
                    raise Throttled(300)
            user = auth.authenticate(
                request,
                username=name,
                password=str(request.data.get("password", ""))[:256],
            )
            if not user:
                return Response(
                    {"detail": "Check your username and password."}, status=400
                )
            auth.login(request, user)
    return Response(
        dict(
            csrf=get_token(request),
            user=profile(request.user) if request.user.is_authenticated else None,
        )
    )


@never_cache
@api_view(["GET"])
def board(request):
    pref, _ = Preference.objects.get_or_create(user=request.user)
    data = summary(request.GET.get("range"))
    data.update(
        user=profile(request.user),
        email=pref.email,
        read=pref.read,
        members=[profile(m) for m in User.objects.order_by("id")],
        hosts=sorted(settings.PROBE_HOSTS)
        if request.user.is_staff or request.user.is_superuser
        else [],
        audit=list(Audit.objects.order_by("-id").values("at", "actor", "action")[:20]),
        smtp=bool(settings.EMAIL_HOST),
        failed=Delivery.objects.filter(
            sent=None, attempts__gte=5, due__lt=now()
        ).count(),
    )
    return Response(data)


@never_cache
@api_view(["GET"])
@permission_classes([AllowAny])
def status(request):
    key = "published"
    data = cache.get(key)
    if data is None:
        data = summary("24h", True)
        cache.set(key, data, 15)
    return Response(data)


class Add(s.Serializer):
    name = s.CharField(max_length=60)
    url = s.CharField(max_length=200)
    interval = s.ChoiceField(choices=[60, 300, 900])
    public = s.BooleanField(default=False)


class Schedule(s.Serializer):
    start = s.DateTimeField()
    end = s.DateTimeField()
    title = s.CharField(max_length=90)


class Member(s.Serializer):
    name = s.RegexField(r"^[a-zA-Z0-9_.-]+$", max_length=40)
    email = s.EmailField()
    password = s.CharField(max_length=128, trim_whitespace=False)
    role = s.ChoiceField(choices=["Operator", "Viewer"])


def clean(serializer, data):
    form = serializer(data=data)
    form.is_valid(raise_exception=True)
    return form.validated_data


@transaction.atomic
def mutate(u, data):
    action = data.get("action")
    if action == "password":
        key = f"password:{u.pk}"
        cache.add(key, 0, 300)
        if cache.incr(key) > 6:
            raise Throttled(300)
        if not u.check_password(str(data.get("current", ""))[:256]):
            raise s.ValidationError("Current password incorrect.")
        password = s.CharField(trim_whitespace=False, max_length=128).run_validation(
            data.get("password")
        )
        try:
            validate_password(password, u)
        except Invalid as exc:
            raise s.ValidationError({"password": exc.messages}) from exc
        u.set_password(password)
        u.save(update_fields=["password"])
        return
    if action in ("read", "email"):
        pref, _ = Preference.objects.get_or_create(user=u)
        if action == "read":
            pref.read = now()
        else:
            pref.email = not pref.email
        pref.save()
        return
    if not (u.is_staff or u.is_superuser):
        raise PermissionDenied()
    if action not in ("member", "add"):
        pk = s.IntegerField(min_value=1, max_value=2147483647).run_validation(
            data.get("id")
        )
    if action in ("member", "access"):
        if not u.is_superuser:
            raise PermissionDenied()
        if action == "member":
            item = clean(Member, data)
            member = User(
                username=item["name"],
                email=item["email"],
                is_staff=item["role"] == "Operator",
            )
            try:
                validate_password(item["password"], member)
            except Invalid as exc:
                raise s.ValidationError({"password": exc.messages}) from exc
            member.set_password(item["password"])
            member.save()
        else:
            member = get_object_or_404(
                User.objects.select_for_update(), pk=pk, is_superuser=False
            )
            if not member.is_active:
                raise s.ValidationError(
                    "To restore access, reset credentials from the server."
                )
            member.is_active = False
            member.set_unusable_password()
            member.save()
        message = ("Added " if action == "member" else "Disabled ") + member.username
    elif action == "add":
        item = clean(Add, data)
        if item["public"] and not u.is_superuser:
            raise PermissionDenied()
        try:
            target(item["url"])
        except ValueError as exc:
            raise s.ValidationError(str(exc)) from exc
        if Monitor.objects.filter(archived=False).count() >= 40:
            raise s.ValidationError("Workspace limit reached (40 services).")
        m = Monitor.objects.create(**item)
        message = "Created " + m.name
    elif action == "note":
        inc = get_object_or_404(Incident, pk=pk, monitor__archived=False)
        text = s.CharField(max_length=400).run_validation(data.get("text"))
        Event.objects.create(incident=inc, text=text, author=u.username)
        message = "Updated incident " + str(pk)
    elif action == "cancel":
        w = get_object_or_404(Window, pk=pk, start__gt=now())
        message = "Cancelled " + w.title
        w.delete()
    else:
        m = get_object_or_404(
            Monitor.objects.select_for_update(), pk=pk, archived=False
        )
        if action == "schedule":
            w = clean(Schedule, data)
            if w["start"] < now() or not timedelta(0) < w["end"] - w[
                "start"
            ] <= timedelta(days=7):
                raise s.ValidationError("Select a future window up to seven days long.")
            if Window.objects.filter(
                monitor=m, start__lt=w["end"], end__gt=w["start"]
            ).exists():
                raise s.ValidationError("This window overlaps existing maintenance.")
            Window.objects.create(monitor=m, **w)
            message = "Scheduled maintenance for " + m.name
        elif action == "publish":
            if not u.is_superuser:
                raise PermissionDenied()
            m.public = not m.public
            m.save()
            message = ("Published " if m.public else "Unpublished ") + m.name
        elif action in ("pause", "resume"):
            if Incident.objects.filter(monitor=m, closed=None).exists():
                raise s.ValidationError("Wait for the open incident to resolve.")
            if (m.state == "Paused") != (action == "resume"):
                raise s.ValidationError("State has changed. Refresh first.")
            m.state = "Paused" if action == "pause" else "Pending"
            m.failures = 0
            m.lease = None
            m.checked = None
            m.due = now()
            m.save()
            message = action.title() + " " + m.name
        else:
            raise s.ValidationError("Unknown action.")
    Audit.objects.create(actor=u.username, action=message)
    transaction.on_commit(lambda: cache.delete("published"), robust=True)
    transaction.on_commit(signal, robust=True)


@never_cache
@api_view(["POST"])
def change(request):
    if not isinstance(request.data, dict):
        raise s.ValidationError("Expected a JSON object.")
    try:
        mutate(request.user, request.data)
        if request.data.get("action") == "password":
            auth.update_session_auth_hash(request, request.user)
    except IntegrityError:
        return Response({"detail": "That name or URL is already in use."}, status=409)
    return Response({"ok": True})
