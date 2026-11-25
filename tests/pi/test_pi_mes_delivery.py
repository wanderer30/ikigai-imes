"""Tests for pi_mes_delivery (no GPIO, HTTP mocked).

Run: python -B -m unittest discover -s tests/pi -v
"""

import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from pi_mes_delivery import (  # noqa: E402
    ACK,
    AUTH_WAIT,
    REJECT,
    RETRY,
    TIMESYNCD_SYNCED_FLAG,
    ClockSyncProbe,
    DeliveryWorker,
    HttpResponse,
    PressRecorder,
    TransportError,
    _probe_clock_synced,
    backoff_delay,
    classify_response,
    describe_clock_sync,
    handle_press,
    now_manila_iso,
)
from pi_offline_queue import OfflineQueue, QueueStorageError  # noqa: E402

T0 = 1_790_000_000.0


class FakeClock:
    def __init__(self, now=T0):
        self.now = now

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class FakeMes:
    """Scripted MES: returns queued responses (HttpResponse or exception)."""

    def __init__(self, *responses, default=None):
        self.responses = list(responses)
        self.default = default or HttpResponse(200, {"success": True})
        self.requests = []
        self.lock = threading.Lock()

    def __call__(self, base_url, payload):
        with self.lock:
            self.requests.append((base_url, dict(payload)))
            response = self.responses.pop(0) if self.responses else self.default
        if isinstance(response, BaseException):
            raise response
        return response


class Logs:
    def __init__(self):
        self.lines = []

    def __call__(self, level, message):
        self.lines.append((level, message))

    def text(self):
        return "\n".join(f"{level} {message}" for level, message in self.lines)


def r(status, **body):
    return HttpResponse(status, body or None)


class ClassificationTests(unittest.TestCase):
    def check(self, response, action, code=None):
        outcome = classify_response(response)
        self.assertEqual(outcome.action, action, response)
        if code is not None:
            self.assertEqual(outcome.code, code)
        return outcome

    def test_2xx_is_ack(self):
        self.check(r(200, success=True, slot="06:00 - 07:00"), ACK)
        self.check(r(201), ACK)
        self.check(HttpResponse(204, None), ACK)

    def test_409_duplicate_true_is_ack(self):
        self.check(r(409, success=True, duplicate=True, code="DUPLICATE"), ACK, "DUPLICATE")
        self.check(r(409, success=True, duplicate=True), ACK, "DUPLICATE")

    def test_not_every_409_is_a_duplicate(self):
        self.check(r(409, success=False, code="BOARD_NOT_ACTIVE", error="x"), RETRY)
        self.check(r(409, success=False, code="HISTORICAL_DAY", error="x"), REJECT)
        self.check(r(409, success=False, code="LINE_MISMATCH", error="x"), REJECT)
        self.check(r(409, success=False, code="INTERNAL_ERROR", error="x"), RETRY)
        self.check(r(409, success=False, error="legacy conflict"), RETRY)
        self.check(r(409, success=False, duplicate=False), RETRY)
        self.check(r(409, success=False, duplicate="true"), RETRY)

    def test_board_not_active_retries_on_any_status(self):
        self.check(r(404, success=False, code="BOARD_NOT_ACTIVE"), RETRY)

    def test_transient_statuses_retry(self):
        for status in (429, 500, 502, 503, 504):
            self.check(HttpResponse(status, None), RETRY)

    def test_auth_codes_wait(self):
        self.check(r(401, success=False, code="UNAUTHORIZED"), AUTH_WAIT, "UNAUTHORIZED")
        self.check(r(403, success=False, code="DEVICE_INACTIVE"), AUTH_WAIT, "DEVICE_INACTIVE")
        self.check(HttpResponse(401, None), AUTH_WAIT)
        self.check(HttpResponse(403, None), AUTH_WAIT)

    def test_permanent_codes_reject(self):
        for code in (
            "HISTORICAL_DAY",
            "LINE_MISMATCH",
            "INVALID_INPUT",
            "EVENT_ID_CONFLICT",
        ):
            outcome = self.check(r(409 if code != "INVALID_INPUT" else 400,
                                   success=False, code=code, error=f"{code} message"),
                                 REJECT, code)
            self.assertEqual(outcome.message, f"{code} message")

    def test_unknown_responses_retry(self):
        self.check(HttpResponse(400, None), RETRY)
        self.check(r(400, success=False, code="SOMETHING_NEW"), RETRY)
        self.check(HttpResponse(302, None), RETRY)
        self.check(HttpResponse(404, None), RETRY)
        self.check(r(418, code=123), RETRY)


class BackoffTests(unittest.TestCase):
    def test_exponential_and_capped_with_jitter(self):
        top = lambda: 1.0  # noqa: E731
        bottom = lambda: 0.0  # noqa: E731
        self.assertEqual(backoff_delay(1, rng=top), 2.0)
        self.assertEqual(backoff_delay(2, rng=top), 4.0)
        self.assertEqual(backoff_delay(5, rng=top), 32.0)
        self.assertEqual(backoff_delay(6, rng=top), 60.0)
        self.assertEqual(backoff_delay(100, rng=top), 60.0)
        self.assertAlmostEqual(backoff_delay(100, rng=bottom), 48.0)
        self.assertEqual(backoff_delay(0, rng=top), 2.0)


class ClockProbeTests(unittest.TestCase):
    def test_probe_never_blocks_press_and_caches(self):
        calls = []
        release = threading.Event()

        def slow_check():
            calls.append(1)
            release.wait(2)
            return True

        probe = ClockSyncProbe(check=slow_check, ttl_seconds=60)
        started = time.monotonic()
        self.assertIsNone(probe())
        self.assertLess(time.monotonic() - started, 0.5)
        release.set()
        for _ in range(100):
            if probe._checked_at is not None:
                break
            time.sleep(0.01)
        self.assertIs(probe(), True)
        self.assertEqual(len(calls), 1)

    def test_probe_errors_mean_unknown(self):
        def broken():
            raise RuntimeError("no timedatectl")

        self.assertIsNone(ClockSyncProbe(check=broken).refresh())

    def probe(self, flag=False, stdout=None, error=None, posix=True):
        calls = []

        def run(args, **kwargs):
            calls.append(args)
            if error is not None:
                raise error
            return subprocess.CompletedProcess(args, 0, stdout=stdout, stderr="")

        result = _probe_clock_synced(
            exists=lambda path: flag and path == TIMESYNCD_SYNCED_FLAG,
            run=run,
            posix=posix,
        )
        return result, calls

    def test_timesyncd_flag_means_synced(self):
        result, calls = self.probe(flag=True)
        self.assertIs(result, True)
        self.assertEqual(calls, [])

    def test_timedatectl_reports_kernel_sync_state(self):
        self.assertIs(self.probe(stdout="yes\n")[0], True)
        self.assertIs(self.probe(stdout="no\n")[0], False)
        _, calls = self.probe(stdout="no\n")
        self.assertEqual(
            calls, [["timedatectl", "show", "-p", "NTPSynchronized", "--value"]]
        )

    def test_unknown_sync_state_is_never_fabricated(self):
        self.assertIsNone(self.probe(stdout="")[0])
        self.assertIsNone(self.probe(stdout="maybe")[0])
        self.assertIsNone(self.probe(error=FileNotFoundError("timedatectl"))[0])
        self.assertIsNone(
            self.probe(error=subprocess.TimeoutExpired("timedatectl", 2))[0]
        )
        self.assertIsNone(self.probe(flag=True, posix=False)[0])

    def test_startup_clock_messages(self):
        level, message = describe_clock_sync(True)
        self.assertEqual(level, "INFO")
        self.assertIn("NTP-synchronized", message)
        level, message = describe_clock_sync(False)
        self.assertEqual(level, "WARNING")
        self.assertIn("CLOCK NOT SYNCHRONIZED", message)
        self.assertIn("Counting continues", message)
        level, message = describe_clock_sync(None)
        self.assertEqual(level, "WARNING")
        self.assertIn("CLOCK SYNC UNKNOWN", message)

    def test_unsynced_clock_does_not_block_or_alter_press(self):
        tmp = tempfile.mkdtemp(prefix="mesc-")
        try:
            queue = OfflineQueue(os.path.join(tmp, "q.db"))
            queue.initialize()
            recorder = PressRecorder(
                queue,
                "PI-LINE-01",
                clock_probe=lambda: False,
                now_iso=lambda: "2020-01-01T08:00:00+08:00",
            )
            result = recorder.record()
            self.assertTrue(result.saved)
            event = queue.get(result.event_id)
            self.assertIs(event.clock_synced, False)
            self.assertEqual(event.occurred_at, "2020-01-01T08:00:00+08:00")
            queue.close()
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class DeliveryTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mesd-")
        self.path = os.path.join(self.tmp, "pending_events.db")
        self.clock = FakeClock()
        self.queue = self.open_queue()
        self.logs = Logs()
        self.ids = iter(f"PI-LINE-01-evt-{n:03d}" for n in range(1, 10_000))
        self.times = iter(
            f"2026-09-27T08:{n // 60:02d}:{n % 60:02d}+08:00" for n in range(0, 3600)
        )
        self.recorder = self.make_recorder(self.queue)

    def tearDown(self):
        self.queue.close()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def open_queue(self):
        queue = OfflineQueue(self.path, clock=self.clock)
        queue.initialize()
        return queue

    def make_recorder(self, queue):
        return PressRecorder(
            queue,
            "PI-LINE-01",
            clock_probe=lambda: True,
            now_iso=lambda: next(self.times),
            id_factory=lambda code: next(self.ids),
        )

    def make_worker(self, post, queue=None, url="http://mes.test:3000", **kwargs):
        options = dict(
            log=self.logs,
            recorder=self.recorder,
            rng=lambda: 1.0,
            base_retry_seconds=2.0,
            max_retry_seconds=60.0,
            auth_retry_seconds=300.0,
        )
        options.update(kwargs)
        return DeliveryWorker(queue or self.queue, post, lambda: url, **options)


class DeliveryTests(DeliveryTestCase):
    def test_success_acks_and_sends_original_payload(self):
        press = self.recorder.record()
        mes = FakeMes(r(200, success=True))
        step = self.make_worker(mes).process_one()
        self.assertEqual(step.kind, ACK)
        self.assertEqual(mes.requests, [(
            "http://mes.test:3000",
            {
                "deviceCode": "PI-LINE-01",
                "eventId": press.event_id,
                "quantity": 1,
                "timestamp": press.occurred_at,
            },
        )])
        self.assertEqual(self.queue.get(press.event_id).status, "acked")

    def test_acked_event_is_not_resent(self):
        self.recorder.record()
        mes = FakeMes(r(200, success=True))
        worker = self.make_worker(mes)
        self.assertEqual(worker.process_one().kind, ACK)
        self.clock.advance(3600)
        self.assertEqual(worker.process_one().kind, "idle")
        self.assertEqual(len(mes.requests), 1)

    def test_duplicate_ack_is_handled_safely(self):
        press = self.recorder.record()
        mes = FakeMes(r(409, success=True, duplicate=True, code="DUPLICATE",
                        submissionId="s1", slot="08:00 - 09:00"))
        step = self.make_worker(mes).process_one()
        self.assertEqual(step.kind, ACK)
        event = self.queue.get(press.event_id)
        self.assertEqual(event.status, "acked")
        self.assertEqual(event.last_error_code, "DUPLICATE")
        self.assertEqual(event.last_http_status, 409)
        self.assertIn("DUPLICATE", self.logs.text())

    def test_historical_day_is_rejected_and_kept_with_original_timestamp(self):
        press = self.recorder.record()
        mes = FakeMes(r(409, success=False, code="HISTORICAL_DAY",
                        error="Event belongs to a closed production day"))
        worker = self.make_worker(mes)
        self.assertEqual(worker.process_one().kind, REJECT)
        event = self.queue.get(press.event_id)
        self.assertEqual(event.status, "rejected")
        self.assertEqual(event.occurred_at, press.occurred_at)
        self.assertEqual(event.last_error_code, "HISTORICAL_DAY")
        self.assertEqual(mes.requests[0][1]["timestamp"], press.occurred_at)
        self.clock.advance(3600)
        self.assertEqual(worker.process_one().kind, "idle")
        self.assertEqual(len(mes.requests), 1)
        self.assertIn("kept for review", self.logs.text())

    def test_failed_request_stays_pending_with_future_retry(self):
        press = self.recorder.record()
        mes = FakeMes(TransportError("connection", "Connection refused"))
        step = self.make_worker(mes).process_one()
        self.assertEqual(step.kind, RETRY)
        event = self.queue.get(press.event_id)
        self.assertEqual(event.status, "pending")
        self.assertEqual(event.attempts, 1)
        self.assertEqual(event.next_attempt_at, T0 + 2.0)
        self.assertEqual(event.last_error_code, "TRANSPORT_CONNECTION")
        self.assertIsNone(self.queue.next_due())

    def test_board_not_active_and_server_errors_retry(self):
        press = self.recorder.record()
        mes = FakeMes(
            r(409, success=False, code="BOARD_NOT_ACTIVE", error="no board"),
            HttpResponse(503, None),
            r(429),
            TransportError("timeout", "Request timed out"),
            r(200, success=True),
        )
        worker = self.make_worker(mes)
        kinds = []
        for _ in range(5):
            step = worker.process_one()
            kinds.append(step.kind)
            self.clock.advance(61)
        self.assertEqual(kinds, [RETRY, RETRY, RETRY, RETRY, ACK])
        self.assertEqual(self.queue.get(press.event_id).attempts, 5)

    def test_retry_delay_grows_and_caps(self):
        press = self.recorder.record()
        worker = self.make_worker(FakeMes(default=HttpResponse(503, None)))
        delays = []
        for _ in range(8):
            before = self.clock.now
            worker.process_one()
            delays.append(self.queue.get(press.event_id).next_attempt_at - before)
            self.clock.advance(61)
        self.assertEqual(delays, [2, 4, 8, 16, 32, 60, 60, 60])

    def test_event_id_and_timestamp_preserved_across_retries(self):
        press = self.recorder.record()
        mes = FakeMes(
            TransportError("connection", "down"),
            HttpResponse(500, None),
            r(409, success=False, code="BOARD_NOT_ACTIVE"),
            r(200, success=True),
        )
        worker = self.make_worker(mes)
        for _ in range(4):
            worker.process_one()
            self.clock.advance(120)
        payloads = [payload for _, payload in mes.requests]
        self.assertEqual(len(payloads), 4)
        self.assertEqual({p["eventId"] for p in payloads}, {press.event_id})
        self.assertEqual({p["timestamp"] for p in payloads}, {press.occurred_at})

    def test_auth_errors_stay_pending_and_retry_slowly(self):
        press = self.recorder.record()
        mes = FakeMes(
            r(401, success=False, code="UNAUTHORIZED", error="Invalid device token"),
            r(403, success=False, code="DEVICE_INACTIVE", error="Device is inactive"),
            r(200, success=True),
        )
        worker = self.make_worker(mes)
        step = worker.process_one()
        self.assertEqual(step.kind, AUTH_WAIT)
        self.assertEqual(step.pause, 300.0)
        event = self.queue.get(press.event_id)
        self.assertEqual(event.status, "pending")
        self.assertEqual(event.next_attempt_at, T0 + 300.0)
        self.assertIsNone(self.queue.next_due())
        self.clock.advance(300)
        self.assertEqual(worker.process_one().kind, AUTH_WAIT)
        self.clock.advance(300)
        self.assertEqual(worker.process_one().kind, ACK)
        critical = [m for level, m in self.logs.lines if level == "CRITICAL"]
        self.assertEqual(len(critical), 1)
        self.assertIn("UNAUTHORIZED", critical[0])

    def test_unreachable_mes_slows_down_all_events(self):
        self.recorder.record()
        self.recorder.record()
        worker = self.make_worker(FakeMes(default=TransportError("connection", "down")))
        pauses = []
        for _ in range(3):
            pauses.append(worker.process_one().pause)
            self.clock.advance(1000)
        self.assertEqual(pauses, [2.0, 4.0, 8.0])

    def test_event_specific_retry_does_not_block_newer_events(self):
        stuck = self.recorder.record()
        newer = self.recorder.record()
        mes = FakeMes(r(400, success=False, code="NEW_CODE"), r(200, success=True))
        worker = self.make_worker(mes)
        step = worker.process_one()
        self.assertEqual((step.kind, step.event_id), (RETRY, stuck.event_id))
        self.assertLessEqual(step.pause, 1.0)
        step = worker.process_one()
        self.assertEqual((step.kind, step.event_id), (ACK, newer.event_id))
        self.assertEqual(self.queue.get(stuck.event_id).status, "pending")

    def test_unknown_response_is_retried_not_deleted(self):
        press = self.recorder.record()
        worker = self.make_worker(FakeMes(r(400, success=False, code="NEW_CODE")))
        self.assertEqual(worker.process_one().kind, RETRY)
        self.assertEqual(self.queue.get(press.event_id).status, "pending")

    def test_no_discovered_mes_keeps_event_pending(self):
        press = self.recorder.record()
        mes = FakeMes()
        worker = self.make_worker(mes, url=None)
        self.assertEqual(worker.process_one().kind, RETRY)
        self.assertEqual(mes.requests, [])
        event = self.queue.get(press.event_id)
        self.assertEqual((event.status, event.last_error_code), ("pending", "MES_UNAVAILABLE"))

    def test_unexpected_post_exception_is_retried(self):
        press = self.recorder.record()
        worker = self.make_worker(FakeMes(ValueError("boom")))
        self.assertEqual(worker.process_one().kind, RETRY)
        event = self.queue.get(press.event_id)
        self.assertEqual((event.status, event.last_error_code), ("pending", "SENDER_EXCEPTION"))

    def test_restarted_sender_resumes_pending_events(self):
        presses = [self.recorder.record() for _ in range(3)]
        down = self.make_worker(FakeMes(default=TransportError("connection", "down")))
        down.process_one()
        self.queue.close()

        queue = self.open_queue()
        try:
            self.assertEqual(queue.reset_schedule(), 3)
            mes = FakeMes()
            worker = self.make_worker(mes, queue=queue, recorder=None)
            while worker.process_one().kind != "idle":
                pass
            self.assertEqual(
                [p["eventId"] for _, p in mes.requests],
                [press.event_id for press in presses],
            )
            self.assertEqual(queue.counts(), {"pending": 0, "acked": 3, "rejected": 0})
        finally:
            queue.close()

    def test_mark_failure_after_send_leaves_event_pending_for_safe_resend(self):
        press = self.recorder.record()

        class FlakyQueue:
            def __init__(self, inner):
                self.inner = inner
                self.fail = True

            def mark_acked(self, *args, **kwargs):
                if self.fail:
                    self.fail = False
                    raise QueueStorageError("disk I/O error")
                return self.inner.mark_acked(*args, **kwargs)

            def __getattr__(self, name):
                return getattr(self.inner, name)

        flaky = FlakyQueue(self.queue)
        mes = FakeMes(r(200, success=True), r(409, success=True, duplicate=True))
        worker = self.make_worker(mes, queue=flaky)
        with self.assertRaises(QueueStorageError):
            worker.process_one()
        self.assertEqual(self.queue.get(press.event_id).status, "pending")
        self.assertEqual(worker.process_one().kind, ACK)
        self.assertEqual(self.queue.get(press.event_id).status, "acked")
        self.assertEqual({p["eventId"] for _, p in mes.requests}, {press.event_id})


class PressTests(DeliveryTestCase):
    def test_press_generates_manila_timestamp_and_unique_id(self):
        recorder = PressRecorder(self.queue, "PI-LINE-01")
        first = recorder.record()
        second = recorder.record()
        self.assertNotEqual(first.event_id, second.event_id)
        self.assertTrue(first.event_id.startswith("PI-LINE-01-"))
        self.assertTrue(first.occurred_at.endswith("+08:00"), first.occurred_at)
        self.assertTrue(now_manila_iso().endswith("+08:00"))

    def test_rapid_presses_create_separate_events(self):
        recorder = PressRecorder(self.queue, "PI-LINE-01", clock_probe=lambda: True)
        results = []
        lock = threading.Lock()

        def press_many():
            for _ in range(50):
                result = recorder.record()
                with lock:
                    results.append(result)
            self.queue.close()

        threads = [threading.Thread(target=press_many) for _ in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(len(results), 200)
        self.assertTrue(all(result.saved for result in results))
        self.assertEqual(len({result.event_id for result in results}), 200)
        self.assertEqual(self.queue.counts()["pending"], 200)

    def test_press_commits_before_waking_sender(self):
        seen = []

        def wake():
            seen.append(self.queue.counts()["pending"])

        handle_press(self.recorder, wake, self.logs)
        self.assertEqual(seen, [1])

    def test_logging_failure_does_not_erase_committed_event(self):
        def broken_log(level, message):
            raise OSError("No space left on device (log file)")

        woken = []
        result = handle_press(self.recorder, lambda: woken.append(1), broken_log)
        self.assertTrue(result.saved)
        self.assertEqual(woken, [1])
        self.assertEqual(self.queue.get(result.event_id).status, "pending")

        worker = self.make_worker(FakeMes(), log=broken_log)
        self.assertEqual(worker.process_one().kind, ACK)
        self.assertEqual(self.queue.get(result.event_id).status, "acked")

    def test_storage_failure_is_reported_and_never_sent_unsaved(self):
        conn = self.queue._conn()
        pages = conn.execute("PRAGMA page_count").fetchone()[0]
        conn.execute(f"PRAGMA max_page_count = {pages}")
        big = PressRecorder(
            self.queue,
            "PI-LINE-01" + "x" * 900,
            clock_probe=lambda: True,
            now_iso=lambda: next(self.times),
            id_factory=lambda code: next(self.ids),
        )
        results = [big.record() for _ in range(40)]
        unsaved = [result for result in results if not result.saved]
        self.assertTrue(unsaved, "storage never filled")
        self.assertIn("full", unsaved[0].error.lower())
        self.assertEqual(big.unsaved_count, len(unsaved))

        logs = Logs()
        woken = []
        result = handle_press(big, lambda: woken.append(1), logs)
        self.assertFalse(result.saved)
        self.assertEqual(woken, [])
        self.assertIn("EVENT NOT SAVED TO DISK", logs.text())

        for held in unsaved + [result]:
            self.assertIsNone(self.queue.get(held.event_id))

        conn.execute("PRAGMA max_page_count = 1073741823")
        mes = FakeMes()
        worker = self.make_worker(mes, recorder=big)
        while worker.process_one().kind != "idle":
            pass
        self.assertEqual(big.unsaved_count, 0)
        all_ids = [r.event_id for r in results + [result]]
        self.assertEqual([p["eventId"] for _, p in mes.requests], all_ids)
        for event_id in all_ids:
            self.assertEqual(self.queue.get(event_id).status, "acked")


class WorkerThreadTests(DeliveryTestCase):
    def wait_for(self, predicate, timeout=5.0):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if predicate():
                return True
            time.sleep(0.02)
        return False

    def test_press_wakes_idle_sender(self):
        worker = self.make_worker(FakeMes(), idle_poll_seconds=30)
        worker.start()
        try:
            time.sleep(0.1)
            result = handle_press(self.recorder, worker.wake, self.logs)
            self.assertTrue(self.wait_for(
                lambda: self.queue.get(result.event_id).status == "acked", 2.0))
        finally:
            worker.stop()
        self.assertFalse(worker.is_alive)

    def test_sender_survives_unexpected_errors(self):
        class BrokenOnceQueue:
            def __init__(self, inner):
                self.inner = inner
                self.broken = 2

            def next_due(self, *args, **kwargs):
                if self.broken:
                    self.broken -= 1
                    raise RuntimeError("transient failure")
                return self.inner.next_due(*args, **kwargs)

            def __getattr__(self, name):
                return getattr(self.inner, name)

        press = self.recorder.record()
        worker = self.make_worker(
            FakeMes(ValueError("post exploded"), r(200, success=True)),
            queue=BrokenOnceQueue(self.queue),
            error_pause_seconds=0.01,
            base_retry_seconds=0.01,
            max_retry_seconds=0.02,
        )
        self.clock.now = time.time()
        real_clock = self.queue._clock
        self.queue._clock = time.time
        try:
            worker.start()
            self.assertTrue(self.wait_for(
                lambda: self.queue.get(press.event_id).status == "acked"))
        finally:
            worker.stop()
            self.queue._clock = real_clock
        self.assertIn("transient failure", self.logs.text())


if __name__ == "__main__":
    unittest.main()
