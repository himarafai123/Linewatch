"""One bounded HTTPS GET. Only operators with server access set the host list."""

import http.client
import ipaddress
import re
import socket
import ssl
import time
from urllib.parse import urlsplit

from django.conf import settings


def target(value):
    if (
        not re.fullmatch(r"https://[a-zA-Z0-9.-]+(?:/[A-Za-z0-9._~/-]*)?", value)
        or len(value) > 200
    ):
        raise ValueError("Use an HTTPS URL without a port, query or credentials.")
    parts = urlsplit(value)
    host = parts.hostname
    if (
        host not in settings.PROBE_HOSTS
        or "." not in host
        or any(
            not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
            for label in host.split(".")
        )
        or ".." in parts.path
    ):
        raise ValueError(
            "Choose an exact domain configured in PROBE_HOSTS and a simple path."
        )
    return host, parts.path or "/"


def resolve(host):
    # IPv4 by design. Reject mixed public/private answers and pin a numeric address.
    addresses = [
        ipaddress.IPv4Address(r[4][0])
        for r in socket.getaddrinfo(host, 443, socket.AF_INET, socket.SOCK_STREAM)
    ]
    if not addresses or any(
        not a.is_global or a.is_multicast or a.is_reserved for a in addresses
    ):
        raise ValueError("Blocked address")
    return str(addresses[0])


def measure(url):
    start = time.monotonic()
    ok = False
    conn = None
    try:
        host, path = target(url)
        address = resolve(host)
        context = ssl.create_default_context()
        conn = http.client.HTTPSConnection(host, timeout=5, context=context)
        with socket.create_connection((address, 443), timeout=5) as raw:
            conn.sock = context.wrap_socket(raw, server_hostname=host)
            conn.request(
                "GET",
                path,
                headers={"User-Agent": "Linewatch/1.0", "Connection": "close"},
            )
            with conn.getresponse() as response:
                ok = 200 <= response.status < 400
                result = f"HTTP {response.status}"
    except ssl.SSLError:
        result = "TLS error"
    except socket.gaierror:
        result = "DNS error"
    except TimeoutError:
        result = "Timeout"
    except ValueError:
        result = "Blocked by policy"
    except (OSError, http.client.HTTPException):
        result = "Connection error"
    finally:
        if conn:
            conn.close()
    return ok, round((time.monotonic() - start) * 1000), result
