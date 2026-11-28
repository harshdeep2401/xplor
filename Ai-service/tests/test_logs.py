"""Structured logs and request ids (app/logs.py): every response carries an
X-Request-Id and every log line the ids that tie it to the server's logs."""

import io
import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.logs import JsonFormatter, TextFormatter, setup_logging
from app.main import app
from tests.test_service import AUTH, SECRET, upload


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(settings, "fastapi_secret", SECRET)
    monkeypatch.setattr(settings, "detector", "opencv")
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def log_lines():
    """The service's log output as parsed JSON objects."""
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    service_logger = logging.getLogger("xplor.ai_service")
    service_logger.addHandler(handler)
    previous = service_logger.level
    service_logger.setLevel(logging.INFO)
    try:
        yield lambda: [json.loads(line) for line in stream.getvalue().splitlines()]
    finally:
        service_logger.removeHandler(handler)
        service_logger.setLevel(previous)


def test_the_callers_request_id_is_echoed(client):
    resp = client.get("/status", headers={**AUTH, "X-Request-Id": "req-abc.123"})
    assert resp.headers["X-Request-Id"] == "req-abc.123"


@pytest.mark.parametrize("sent", [None, "has spaces", "x" * 65, "semi;colon"])
def test_a_missing_or_odd_request_id_is_replaced(client, sent):
    headers = {**AUTH, **({"X-Request-Id": sent} if sent else {})}
    returned = client.get("/status", headers=headers).headers["X-Request-Id"]
    assert returned != sent and len(returned) == 36  # a fresh UUID


def test_refused_requests_get_a_request_id_too(client):
    resp = client.get("/status", headers={"X-Request-Id": "req-401"})
    assert resp.status_code == 401
    assert resp.headers["X-Request-Id"] == "req-401"


def test_a_detection_logs_its_request_and_job_ids_and_nothing_secret(client, log_lines):
    resp = upload(client, headers={**AUTH, "X-Request-Id": "req-777"})
    assert resp.status_code == 200
    lines = log_lines()
    finished = next(line for line in lines if line["msg"] == "Detection finished")
    assert finished["requestId"] == "req-777" and finished["jobId"] == "j1"
    assert finished["method"] == "opencv-heuristic" and isinstance(finished["ms"], int)
    request_line = lines[-1]
    assert request_line["msg"].startswith("POST /process-floor-plan 200 ")
    assert request_line["jobId"] == "j1" and request_line["status"] == 200
    assert request_line["level"] == "info" and request_line["service"] == "xplor-ai-service"
    assert SECRET not in json.dumps(lines)


def test_failures_log_at_warning_and_health_probes_not_at_all(client, log_lines):
    client.get("/health")
    client.get("/")
    upload(client, headers={"Authorization": "Bearer wrong"})
    lines = log_lines()
    assert [line["status"] for line in lines] == [401]
    assert lines[0]["level"] == "warning"


def test_a_failed_detection_says_why(client, log_lines):
    upload(client, data=b"not an image")
    failed = next(line for line in log_lines() if line["msg"] == "Detection failed")
    assert failed["level"] == "warning" and "decode" in failed["reason"]


def test_an_unhandled_error_is_logged_with_its_trace(client, log_lines, monkeypatch):
    def explode(_: bytes) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr("app.services.detector.detect", explode)
    with TestClient(app, raise_server_exceptions=False) as crashing:
        resp = upload(crashing)
    assert resp.status_code == 500
    crash = next(line for line in log_lines() if line.get("status") == 500)
    assert crash["level"] == "error" and "RuntimeError: boom" in crash["err"]


def test_text_format_is_one_readable_line():
    record = logging.LogRecord("xplor.ai_service", logging.INFO, "", 0, "Detection finished", None, None)
    record.walls = 3
    line = TextFormatter().format(record)
    assert "INFO" in line and "Detection finished" in line and "walls=3" in line


def test_setup_routes_uvicorn_through_one_handler_and_mutes_its_access_log():
    root = logging.getLogger()
    saved_handlers, saved_level = root.handlers[:], root.level
    try:
        setup_logging("WARNING", "text")
        assert len(root.handlers) == 1 and isinstance(root.handlers[0].formatter, TextFormatter)
        assert root.level == logging.WARNING
        assert logging.getLogger("uvicorn.error").handlers == []
        assert logging.getLogger("uvicorn.access").disabled
    finally:
        root.handlers = saved_handlers
        root.setLevel(saved_level)


def test_uvicorns_coloured_copy_of_the_message_is_left_out():
    record = logging.LogRecord("uvicorn.error", logging.INFO, "", 0, "Started server process", None, None)
    record.color_message = "Started server process [\x1b[36m1\x1b[0m]"
    entry = json.loads(JsonFormatter().format(record))
    assert entry["msg"] == "Started server process" and "color_message" not in entry
