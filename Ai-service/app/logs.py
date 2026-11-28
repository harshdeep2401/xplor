"""
Structured logging, the Python counterpart of the server's pino setup.

Every log line is one JSON object (LOG_FORMAT=json, the default) or a short
readable line (LOG_FORMAT=text, handy in a terminal), and carries the ids
that tie it to the Node server's logs:

  requestId  the X-Request-Id the server sent (or a new one), echoed back on
             the response
  jobId      the detection job, once the request names one

    logger.info("Detection finished", extra={"walls": 12, "ms": 840})

Facts go in `extra`, the message says what happened. Never log images,
detection results, secrets or headers.
"""

import json
import logging
import re
import sys
import time
import uuid
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any, Literal

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

SERVICE = "xplor-ai-service"
logger = logging.getLogger("xplor.ai_service")

# Same rule as the server (middleware/requestLogger.ts): a caller's id is used
# only if it looks like one.
REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

# Per request: the ids, in a mutable dict so code deeper in the request (the
# router naming the job) can add to what the request's log line shows.
_context: ContextVar[dict[str, str] | None] = ContextVar("xplor_log_context", default=None)

# Health probes run every few seconds; logging them only buries real traffic.
QUIET_PATHS = {"/", "/health"}

# Attributes every LogRecord has; anything else came in through `extra`
# (uvicorn adds `color_message`, the message with terminal colour codes).
_STANDARD = set(vars(logging.LogRecord("", 0, "", 0, "", None, None))) | {
    "message",
    "asctime",
    "taskName",
    "color_message",
}


def set_job_id(job_id: str) -> None:
    """Tag the rest of this request's log lines with the job it serves."""
    context = _context.get()
    if context is not None and REQUEST_ID.match(job_id):
        context["jobId"] = job_id


def current_ids() -> dict[str, str]:
    return dict(_context.get() or {})


def _fields(record: logging.LogRecord) -> dict[str, Any]:
    return {k: v for k, v in vars(record).items() if k not in _STANDARD and not k.startswith("_")}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry: dict[str, Any] = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname.lower(),
            "service": SERVICE,
            "logger": record.name,
            "msg": record.getMessage(),
            **current_ids(),
            **_fields(record),
        }
        if record.exc_info:
            entry["err"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str)


class TextFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        stamp = datetime.fromtimestamp(record.created).strftime("%H:%M:%S")
        facts = {**current_ids(), **_fields(record)}
        line = f"{stamp} {record.levelname:<7} {record.getMessage()}"
        if facts:
            line += "  " + " ".join(f"{k}={v}" for k, v in facts.items())
        if record.exc_info:
            line += "\n" + self.formatException(record.exc_info)
        return line


def setup_logging(level: str = "INFO", fmt: Literal["json", "text"] = "json") -> None:
    """One handler on the root logger; uvicorn's loggers go through it too,
    and its access log is off (RequestLogMiddleware logs each request)."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter() if fmt == "json" else TextFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())
    for name in ("uvicorn", "uvicorn.error"):
        uvicorn_logger = logging.getLogger(name)
        uvicorn_logger.handlers = []
        uvicorn_logger.propagate = True
    logging.getLogger("uvicorn.access").disabled = True


class RequestLogMiddleware:
    """Outermost middleware: picks the request id, echoes it as X-Request-Id
    and logs one line per finished request (method, path, status, time),
    never headers, bodies or query strings."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = dict(scope["headers"]).get(b"x-request-id", b"").decode("latin-1")
        request_id = incoming if REQUEST_ID.match(incoming) else str(uuid.uuid4())
        token = _context.set({"requestId": request_id})
        started = time.monotonic()
        status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message).append("X-Request-Id", request_id)
            await send(message)

        path = scope["path"]
        try:
            await self.app(scope, receive, send_with_id)
        except Exception:
            logger.exception(
                f"{scope['method']} {path} failed",
                extra={"method": scope["method"], "path": path, "status": 500},
            )
            raise
        else:
            if path not in QUIET_PATHS:
                level = logging.ERROR if status >= 500 else logging.WARNING if status >= 400 else logging.INFO
                ms = round((time.monotonic() - started) * 1000)
                logger.log(
                    level,
                    f"{scope['method']} {path} {status} {ms}ms",
                    extra={"method": scope["method"], "path": path, "status": status, "ms": ms},
                )
        finally:
            _context.reset(token)
