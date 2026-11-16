"""End-to-end check: relaylog.py with simulated GPIO against a running MES.

Not collected by unittest discovery (needs a live MES dev server). Requires
gpiozero, requests and zeroconf. Example (from the repo root, MES on the host):

  docker run --rm -v "$PWD:/work:ro" -w /work python:3.11-slim-bookworm sh -c \
    "pip install -q gpiozero requests zeroconf && \
     MES_TEST_URL=http://host.docker.internal:3000 \
     python -B tests/pi/integration_relaylog_mes.py"

Scenarios: MES outage while pressing, recovery delivers the backlog in order,
restart resumes pending events, a late (historical) event is rejected and kept
with its original timestamp, and a resend of an already-counted event is
acknowledged as a duplicate.
"""

import os
import sys
import tempfile
import time
from datetime import datetime, timedelta

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, ROOT)

WORK = tempfile.mkdtemp(prefix="relaylog-it-")
MES = os.environ.get("MES_TEST_URL", "http://localhost:3000").rstrip("/")
DOWN = "http://127.0.0.1:9"

os.environ["GPIOZERO_PIN_FACTORY"] = "mock"
os.environ["MES_URL"] = DOWN
os.environ.setdefault("DEVICE_CODE", "PI-LINE-01")
os.environ.setdefault("DEVICE_TOKEN", "pi-demo-token-change-me")
ENV_FILE = os.path.join(WORK, "relaylog.env")
with open(ENV_FILE, "w", encoding="utf-8") as env_file:
    env_file.write("# integration test settings (values come from the environment)\n")
os.environ["MES_ENV_FILE"] = ENV_FILE
os.environ["MES_QUEUE_DB"] = os.path.join(WORK, "queue", "pending_events.db")
os.environ["MES_LOG_FILE"] = os.path.join(WORK, "relay_log.txt")

import relaylog  # noqa: E402
from pi_mes_delivery import MANILA_TZ  # noqa: E402
from pi_offline_queue import OfflineQueue  # noqa: E402

failures = []


def check(condition, label):
    print(("PASS " if condition else "FAIL ") + label, flush=True)
    if not condition:
        failures.append(label)


def wait_for(predicate, timeout):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.2)
    return False


def press(runtime, times=1):
    for _ in range(times):
        runtime.relay.pin.drive_low()
        time.sleep(0.2)
        runtime.relay.pin.drive_high()
        time.sleep(0.2)


def start(db_path):
    queue = OfflineQueue(db_path)
    queue.initialize()
    return relaylog.start_runtime(queue, start_discovery=False)


def shutdown(runtime):
    runtime.worker.stop()
    runtime.relay.close()
    runtime.queue.close()


def main():
    relaylog.setup_logging()
    db_path = os.environ["MES_QUEUE_DB"]

    # 1. MES unreachable: presses are saved and stay pending.
    runtime = start(db_path)
    press(runtime, 3)
    check(runtime.queue.counts()["pending"] == 3, "3 presses saved while MES is down")
    time.sleep(3)
    events = runtime.queue.list_events("pending")
    check(len(events) == 3 and events[0].attempts >= 1,
          "oldest event probed during outage, all still pending")
    check(all(e.last_error_code == "TRANSPORT_CONNECTION" for e in events if e.attempts),
          "connection errors recorded")
    original = {e.event_id: e.occurred_at for e in events}

    # 2. Restart while MES is still down: pending events survive and resume.
    shutdown(runtime)
    runtime = start(db_path)
    check(runtime.queue.counts()["pending"] == 3, "pending events survive restart")

    # 3. MES comes back: backlog delivered with original IDs/timestamps.
    relaylog.MES_URL = MES
    press(runtime, 2)
    delivered = wait_for(lambda: runtime.queue.counts()["pending"] == 0, 90)
    check(delivered, "backlog delivered after MES recovery")
    acked = runtime.queue.list_events("acked")
    check(len(acked) == 5, f"5 events acked (got {len(acked)})")
    check(all(e.last_http_status == 200 for e in acked),
          f"MES accepted each event with 200: {[(e.last_http_status, e.last_error_code) for e in acked]}")
    check(all(original.get(e.event_id, e.occurred_at) == e.occurred_at for e in acked),
          "timestamps unchanged across outage and restart")
    check([e.seq for e in acked] == sorted(e.seq for e in acked), "delivered in press order")

    # 4. Late count from a closed production day: rejected and kept.
    late_ts = (datetime.now(MANILA_TZ) - timedelta(days=2)).isoformat()
    late_id = f"{relaylog.DEVICE_CODE}-it-late-{int(time.time())}"
    runtime.queue.add_event(late_id, relaylog.DEVICE_CODE, 1, late_ts, True)
    runtime.worker.wake()
    wait_for(lambda: runtime.queue.get(late_id).status != "pending", 30)
    late = runtime.queue.get(late_id)
    check(late.status == "rejected" and late.last_error_code == "HISTORICAL_DAY",
          f"late event rejected as HISTORICAL_DAY (got {late.status} {late.last_error_code})")
    check(late.occurred_at == late_ts, "late event keeps its original timestamp")

    # 5. Ack lost / resend of an already-counted event: acked as duplicate.
    counted = acked[0]
    shutdown(runtime)
    resend_db = os.path.join(WORK, "resend", "pending_events.db")
    resend_queue = OfflineQueue(resend_db)
    resend_queue.initialize()
    resend_queue.add_event(counted.event_id, counted.device_code, counted.quantity,
                           counted.occurred_at, True)
    runtime = relaylog.start_runtime(resend_queue, start_discovery=False)
    wait_for(lambda: resend_queue.get(counted.event_id).status != "pending", 30)
    resent = resend_queue.get(counted.event_id)
    check(resent.status == "acked" and resent.last_error_code == "DUPLICATE"
          and resent.last_http_status == 409,
          f"resend acked as duplicate (got {resent.status} {resent.last_http_status} "
          f"{resent.last_error_code})")
    shutdown(runtime)

    with open(os.environ["MES_LOG_FILE"], encoding="utf-8") as file:
        log_text = file.read()
    check(os.environ["DEVICE_TOKEN"] not in log_text, "device token never written to log")
    check("EVENT SAVED" in log_text and "API SUCCESS" in log_text, "log file written")

    print(f"\nWork dir: {WORK}")
    print("RESULT: " + ("OK" if not failures else f"{len(failures)} FAILED"))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
