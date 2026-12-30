"""Authorize the static Next bootstrap scripts by content hash at startup."""

import re
from base64 import b64encode
from functools import lru_cache
from hashlib import sha256
from pathlib import Path


@lru_cache(maxsize=1)
def policy():
    hashes = set()
    root = Path(__file__).resolve().parents[2] / "web" / "out"
    for page in root.rglob("*.html"):
        for body in re.findall(
            rb"<script[^>]*>(.*?)</script>", page.read_bytes(), re.S
        ):
            if body:
                hashes.add("'sha256-" + b64encode(sha256(body).digest()).decode() + "'")
    return (
        "default-src 'self'; script-src 'self' "
        + " ".join(sorted(hashes))
        + "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    )


def apply(headers, path, url):
    if str(path).endswith(".html"):
        headers["Content-Security-Policy"] = policy()
    headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
