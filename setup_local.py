"""Create local secrets without displaying them or overwriting configuration."""

import os
import secrets
from pathlib import Path

base = Path(__file__).resolve().parent
text = (base / ".env.example").read_text()
for key in ["SECRET_KEY", "POSTGRES_PASSWORD", "REDIS_PASSWORD"]:
    text = text.replace(key + "=\n", key + "=" + secrets.token_hex(36) + "\n")
try:
    with os.fdopen(
        os.open(base / ".env", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w"
    ) as f:
        f.write(text)
except FileExistsError:
    raise SystemExit("Existing .env left unchanged.") from None
print("Created .env. Add the exact domains you control to PROBE_HOSTS before starting.")
