"""Install the portfolio edition from an extracted release on macOS or Linux."""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
FILES = (
    "web/app/page.tsx", "web/app/workspace/page.tsx", "web/app/style.css",
    "web/components/Workspace.tsx", "web/components/Status.tsx",
    "web/components/Landing.tsx", "server/monitoring/portfolio.json",
    "server/monitoring/management/__init__.py",
    "server/monitoring/management/commands/__init__.py",
    "server/monitoring/management/commands/add_portfolio.py",
    "server/monitoring/tests/test_portfolio.py", "README.md",
    "docs/landing.png", "docs/visibility.png", "install_portfolio.py",
)


def install(root, projects):
    for name in ("compose.yaml", "setup_local.py", "web/components/Workspace.tsx",
                 "server/monitoring/probe.py"):
        if not (root / name).is_file():
            raise SystemExit("Open Terminal in your Linewatch folder first.")
    env = root / ".env"
    if not env.exists():
        subprocess.run([sys.executable, "setup_local.py"], cwd=root, check=True)
    raw = env.read_text()
    matches = [line for line in raw.splitlines() if line.startswith("PROBE_HOSTS=")]
    if len(matches) != 1 or any(c in matches[0] for c in "'\"#$"):
        raise SystemExit("Expected one unquoted PROBE_HOSTS= line in .env.")
    current = matches[0].split("=", 1)[1]
    hosts = [s.strip() for s in current.split(",") if s.strip()]
    hosts.extend(projects.values())
    new = "PROBE_HOSTS=" + ",".join(dict.fromkeys(hosts))
    backup = Path(tempfile.mkdtemp(prefix="Linewatch-backup-", dir=root.parent))
    print("Backup folder (contains private .env, keep it private):", backup)
    shutil.copy2(env, backup / ".env")
    if root != SOURCE:
        for name in FILES:
            dest = root / name
            if dest.exists():
                (backup / name).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(dest, backup / name)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(SOURCE / name, dest)
    env.write_text("".join(new + "\n" if line.rstrip("\n") == matches[0] else line
                           for line in raw.splitlines(keepends=True)))
    env.chmod(0o600)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--monitor-projects", action="store_true", required=True,
                        help="Approve the hosts and publish newly created monitors")
    parser.parse_args()
    projects = json.loads((SOURCE / "server/monitoring/portfolio.json").read_text())
    root = Path.cwd().resolve()
    subprocess.run(["docker", "info"], stdout=subprocess.DEVNULL, check=True)
    print("New monitors will be public. Existing choices will be preserved.")
    for name, host in projects.items():
        print(name, host)
    if input("Type yes to install and start monitoring these sites: ").strip() != "yes":
        raise SystemExit("No changes made.")
    install(root, projects)
    for args in (["up", "-d", "--build"], ["exec", "-T", "web", "python",
                                          "manage.py", "add_portfolio"]):
        subprocess.run(["docker", "compose", *args], cwd=root, check=True)
    print("Open http://localhost:8000/status/ to see the first checks.")


if __name__ == "__main__":
    main()
