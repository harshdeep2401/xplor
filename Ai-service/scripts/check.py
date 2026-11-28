"""
Run every check CI runs for the AI service, in order, stopping at the first
failure (the Python counterpart of `npm run check`):

    uv run python scripts/check.py          lint, format, types, tests + coverage
    uv run python scripts/check.py --fix    fix what ruff can fix first

Tests that need the trained weights (Model/best.pt) are skipped when the file
is missing, as in CI.
"""

import subprocess
import sys
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[1]


def run(*command: str) -> None:
    print(f"\n$ {' '.join(command)}", flush=True)
    if subprocess.run(command, cwd=SERVICE_ROOT).returncode != 0:
        sys.exit(f"Failed: {' '.join(command)}")


def main() -> None:
    fix = "--fix" in sys.argv[1:]
    if fix:
        run("ruff", "check", "--fix")
        run("ruff", "format")
    run("ruff", "check")
    run("ruff", "format", "--check")
    run("mypy")
    run("pytest", "--cov", "-q")
    print("\nAll checks passed.")


if __name__ == "__main__":
    main()
