"""Gateway heartbeat: independent of production queue and button capture.

Run: python -B -m unittest tests.pi.test_heartbeat -v
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(__file__))

PRELUDE = """
import os, sys, json, signal
sys.path.insert(0, os.environ["REPO_ROOT"])
sys.path.insert(0, os.environ["TEST_PI_DIR"])
if not hasattr(signal, "pause"):
    signal.pause = lambda: None
import relaylog_stubs
relaylog_stubs.install(real_gpiozero=os.environ.get("STUB_REAL_GPIOZERO") == "1")
import relaylog
"""


def emit_snippet(expr="None"):
    return f"""
def emit(**kwargs):
    print("RESULT:" + json.dumps(kwargs, default=str))
{expr}
"""


class HeartbeatRelaylogTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="relaylog-hb-")
        self.queue_db = os.path.join(self.tmp, "queue.db")
        self.env_path = os.path.join(self.tmp, "relaylog.env")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def env_file(self, content):
        with open(self.env_path, "w", encoding="utf-8") as handle:
            handle.write(content)

    def run_relaylog(self, code, **extra_env):
        script = PRELUDE + "\n" + code
        env = os.environ.copy()
        env.update(
            {
                "REPO_ROOT": ROOT,
                "TEST_PI_DIR": os.path.dirname(__file__),
                "MES_ENV_FILE": self.env_path,
                "MES_QUEUE_DB": self.queue_db,
                "MES_LOG_FILE": os.path.join(self.tmp, "relay.log"),
                "PYTHONPATH": ROOT + os.pathsep + os.path.dirname(__file__),
            }
        )
        env.update(extra_env)
        proc = subprocess.run(
            [sys.executable, "-B", "-c", script],
            capture_output=True,
            text=True,
            env=env,
            cwd=ROOT,
            timeout=30,
        )
        result = None
        for line in proc.stdout.splitlines():
            if line.startswith("RESULT:"):
                result = json.loads(line[len("RESULT:") :])
        return proc, result

    def test_heartbeat_does_not_modify_offline_queue(self):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        code = emit_snippet(
            """
from pi_offline_queue import OfflineQueue
queue = OfflineQueue(os.environ["MES_QUEUE_DB"])
queue.initialize()
queue.add_event("evt-keep", "PI-LINE-01", 1, "2026-11-25T08:00:00+08:00", True)
before = queue.counts()
relaylog.mes_url = "http://192.168.0.100:3000"
ok = relaylog.heartbeat_tick()
event = queue.get("evt-keep")
after = queue.counts()
queue.close()
calls = [c for c in relaylog_stubs.calls if c[0] == "POST"]
emit(
    ok=ok,
    before=before,
    after=after,
    status=event.status,
    event_id=event.event_id,
    post_urls=[c[1] for c in calls],
)
"""
        )
        proc, result = self.run_relaylog(code)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertTrue(result["ok"])
        self.assertEqual(result["before"], result["after"])
        self.assertEqual(result["status"], "pending")
        self.assertEqual(result["event_id"], "evt-keep")
        self.assertTrue(
            any("/api/devices/heartbeat" in url for url in result["post_urls"])
        )
        self.assertFalse(
            any("/api/devices/production-count" in url for url in result["post_urls"])
        )

    def test_heartbeat_timeout_clears_cached_url_without_touching_queue(self):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        code = emit_snippet(
            """
from pi_offline_queue import OfflineQueue
queue = OfflineQueue(os.environ["MES_QUEUE_DB"])
queue.initialize()
queue.add_event("evt-1", "PI-LINE-01", 1, "2026-11-25T08:00:00+08:00", True)
relaylog.mes_url = "http://192.168.0.100:3000"
ok = relaylog.heartbeat_tick()
event = queue.get("evt-1")
queue.close()
emit(ok=ok, cached=relaylog.mes_url, queue_status=event.status)
"""
        )
        proc, result = self.run_relaylog(code, STUB_POST_ERROR="timeout")
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertFalse(result["ok"])
        self.assertIsNone(result["cached"])
        self.assertEqual(result["queue_status"], "pending")

    def test_heartbeat_skips_when_mes_unavailable(self):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        code = emit_snippet(
            """
relaylog.mes_url = None
ok = relaylog.heartbeat_tick()
posts = [c for c in relaylog_stubs.calls if c[0] == "POST"]
emit(ok=ok, posts=len(posts))
"""
        )
        proc, result = self.run_relaylog(code)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertFalse(result["ok"])
        self.assertEqual(result["posts"], 0)

    def test_heartbeat_failure_does_not_block_button_or_delivery(self):
        self.env_file("DEVICE_CODE=PI-LINE-01\nDEVICE_TOKEN=tok-123\n")
        code = emit_snippet(
            """
from pi_offline_queue import OfflineQueue
from pi_mes_delivery import HttpResponse
import time

queue = OfflineQueue(os.environ["MES_QUEUE_DB"])
queue.initialize()
sent = []
failed = {"n": 0}

def post(url, payload):
    sent.append([url, payload])
    return HttpResponse(200, {"success": True})

def boom(_base_url):
    failed["n"] += 1
    raise relaylog.TransportError("timeout", "Heartbeat timed out")

relaylog.setup_logging()
relaylog.MES_URL = "http://mes.test:3000"
runtime = relaylog.start_runtime(
    queue,
    post=post,
    start_discovery=False,
    start_heartbeat_task=False,
)
relaylog.heartbeat_tick(post=boom)
relaylog_stubs.press(relaylog.RELAY_PIN)
relaylog_stubs.release(relaylog.RELAY_PIN)
deadline = time.time() + 10
while not sent and time.time() < deadline:
    time.sleep(0.05)
time.sleep(0.2)
status = queue.get(sent[0][1]["eventId"]).status if sent else None
runtime.worker.stop()
queue.close()
emit(
    heartbeat_failures=failed["n"],
    sent=sent,
    status=status,
)
"""
        )
        proc, result = self.run_relaylog(code)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertGreaterEqual(result["heartbeat_failures"], 1)
        self.assertEqual(len(result["sent"]), 1)
        self.assertEqual(result["status"], "acked")

    def test_stop_heartbeat_ends_worker(self):
        self.env_file("DEVICE_TOKEN=tok-123\nMES_URL=http://mes.test:3000\n")
        code = emit_snippet(
            """
ticks = {"n": 0}

def counting_post(base_url):
    ticks["n"] += 1
    return relaylog.HttpResponse(200, {"ok": True})

thread = relaylog.start_heartbeat(post=counting_post, interval_s=0.05)
import time
time.sleep(0.2)
relaylog.stop_heartbeat()
alive_after = thread.is_alive()
n_after_stop = ticks["n"]
time.sleep(0.15)
emit(
    alive_after=alive_after,
    ticks=n_after_stop,
    ticks_later=ticks["n"],
)
"""
        )
        proc, result = self.run_relaylog(code)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertFalse(result["alive_after"])
        self.assertGreaterEqual(result["ticks"], 1)
        self.assertEqual(result["ticks"], result["ticks_later"])

    def test_recovery_after_mes_unavailable_then_rediscovered(self):
        """Heartbeat clears URL on transport fail; rediscovery restores it."""
        self.env_file("DEVICE_TOKEN=tok-123\n")
        code = emit_snippet(
            """
relaylog.mes_url = "http://192.168.0.100:3000"
# Fail heartbeat → clear cache (MES restart / network drop).
import os
os.environ["STUB_POST_ERROR"] = "timeout"
ok1 = relaylog.heartbeat_tick()
cleared = relaylog.mes_url
# Simulate rediscovery after MES comes back.
del os.environ["STUB_POST_ERROR"]
relaylog.mes_url = "http://192.168.0.200:3000"
ok2 = relaylog.heartbeat_tick()
emit(ok1=ok1, cleared=cleared, ok2=ok2, restored=relaylog.mes_url)
"""
        )
        proc, result = self.run_relaylog(code)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertFalse(result["ok1"])
        self.assertIsNone(result["cleared"])
        self.assertTrue(result["ok2"])
        self.assertEqual(result["restored"], "http://192.168.0.200:3000")


if __name__ == "__main__":
    unittest.main()
