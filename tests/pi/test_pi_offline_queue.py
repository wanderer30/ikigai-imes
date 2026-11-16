"""Tests for pi_offline_queue. Run: python -B -m unittest discover -s tests/pi -v"""

import contextlib
import hashlib
import io
import os
import shutil
import sqlite3
import stat
import sys
import tempfile
import threading
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from pi_offline_queue import (  # noqa: E402
    ACKED_RETENTION_SECONDS,
    MAX_SCHEDULE_AHEAD_SECONDS,
    OfflineQueue,
    QueueCorruptError,
    QueueStorageError,
    _cli,
)

T0 = 1_790_000_000.0


class FakeClock:
    def __init__(self, now=T0):
        self.now = now

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


def sha256(path):
    with open(path, "rb") as file:
        return hashlib.sha256(file.read()).hexdigest()


class QueueTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mesq-")
        self.path = os.path.join(self.tmp, "queue", "pending_events.db")
        self.clock = FakeClock()
        self.queues = []

    def tearDown(self):
        for queue in self.queues:
            queue.close()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def open_queue(self, path=None):
        queue = OfflineQueue(path or self.path, clock=self.clock)
        queue.initialize()
        self.queues.append(queue)
        return queue

    def add(self, queue, n, quantity=1):
        event_id = f"PI-LINE-01-evt-{n}"
        queue.add_event(
            event_id, "PI-LINE-01", quantity, f"2026-09-27T08:00:{n:02d}+08:00", True
        )
        return event_id


class DurabilityTests(QueueTestCase):
    def test_event_persists_after_reopening_database(self):
        queue = self.open_queue()
        event_id = self.add(queue, 1, quantity=3)
        queue.close()

        reopened = self.open_queue()
        event = reopened.get(event_id)
        self.assertIsNotNone(event)
        self.assertEqual(event.status, "pending")
        self.assertEqual(event.quantity, 3)
        self.assertEqual(event.occurred_at, "2026-09-27T08:00:01+08:00")
        self.assertIs(event.clock_synced, True)
        self.assertEqual(event.created_at, T0)
        self.assertEqual(reopened.counts()["pending"], 1)

    def test_uses_wal_and_synchronous_full(self):
        queue = self.open_queue()
        conn = queue._conn()
        self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0], "wal")
        self.assertEqual(conn.execute("PRAGMA synchronous").fetchone()[0], 2)

    def test_insert_is_committed_before_returning(self):
        queue = self.open_queue()
        event_id = self.add(queue, 1)
        other = sqlite3.connect(self.path)
        try:
            rows = other.execute(
                "SELECT status FROM events WHERE event_id = ?", (event_id,)
            ).fetchall()
        finally:
            other.close()
        self.assertEqual(rows, [("pending",)])

    def test_same_event_id_saved_twice_is_a_single_event(self):
        queue = self.open_queue()
        self.add(queue, 1)
        self.add(queue, 1)
        self.assertEqual(queue.counts()["pending"], 1)

    def test_clock_synced_unknown_is_stored_as_none(self):
        queue = self.open_queue()
        queue.add_event("e-unknown", "PI-LINE-01", 1, "2026-09-27T08:00:00+08:00", None)
        self.assertIsNone(queue.get("e-unknown").clock_synced)

    def test_each_thread_uses_its_own_connection(self):
        queue = self.open_queue()
        errors = []

        def worker(offset):
            try:
                for i in range(25):
                    queue.add_event(
                        f"t{offset}-{i}", "PI-LINE-01", 1, "2026-09-27T08:00:00+08:00", True
                    )
            except Exception as error:  # pragma: no cover - reported below
                errors.append(error)
            finally:
                queue.close()

        threads = [threading.Thread(target=worker, args=(n,)) for n in range(8)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(errors, [])
        self.assertEqual(queue.counts()["pending"], 200)


class OrderingAndStateTests(QueueTestCase):
    def test_events_are_returned_in_chronological_order(self):
        queue = self.open_queue()
        ids = [self.add(queue, n) for n in range(1, 6)]
        delivered = []
        while True:
            event = queue.next_due()
            if event is None:
                break
            delivered.append(event.event_id)
            queue.mark_acked(event.event_id, 200)
        self.assertEqual(delivered, ids)

    def test_acked_event_is_not_returned_again(self):
        queue = self.open_queue()
        event_id = self.add(queue, 1)
        self.assertTrue(queue.mark_acked(event_id, 200))
        self.assertIsNone(queue.next_due())
        self.assertFalse(queue.mark_retry(event_id, 5, 500, "INTERNAL_ERROR", "x"))
        self.assertFalse(queue.mark_rejected(event_id, 409, "HISTORICAL_DAY", "x"))
        event = queue.get(event_id)
        self.assertEqual(event.status, "acked")
        self.assertEqual(event.acked_at, T0)

    def test_rejected_event_is_kept(self):
        queue = self.open_queue()
        event_id = self.add(queue, 1)
        queue.mark_rejected(event_id, 409, "HISTORICAL_DAY", "Production day closed")
        self.clock.advance(ACKED_RETENTION_SECONDS * 10)
        queue.purge_acked()
        event = queue.get(event_id)
        self.assertEqual(event.status, "rejected")
        self.assertEqual(event.last_http_status, 409)
        self.assertEqual(event.last_error_code, "HISTORICAL_DAY")
        self.assertEqual(event.last_error, "Production day closed")
        self.assertIsNone(queue.next_due())
        self.assertFalse(queue.mark_acked(event_id, 200))

    def test_failed_request_stays_pending_with_future_retry(self):
        queue = self.open_queue()
        event_id = self.add(queue, 1)
        queue.mark_retry(event_id, 8.0, 503, None, "Service Unavailable")
        event = queue.get(event_id)
        self.assertEqual(event.status, "pending")
        self.assertEqual(event.attempts, 1)
        self.assertEqual(event.next_attempt_at, T0 + 8.0)
        self.assertEqual(event.last_http_status, 503)
        self.assertEqual(event.last_error, "Service Unavailable")
        self.assertIsNone(queue.next_due())
        self.assertAlmostEqual(queue.seconds_until_next_due(), 8.0)
        self.clock.advance(8.0)
        self.assertEqual(queue.next_due().event_id, event_id)

    def test_backed_off_event_does_not_block_newer_due_events(self):
        queue = self.open_queue()
        first = self.add(queue, 1)
        second = self.add(queue, 2)
        queue.mark_retry(first, 30, None, "TRANSPORT_TIMEOUT", "timeout")
        self.assertEqual(queue.next_due().event_id, second)

    def test_far_future_schedule_is_treated_as_due(self):
        queue = self.open_queue()
        event_id = self.add(queue, 1)
        queue.mark_retry(event_id, MAX_SCHEDULE_AHEAD_SECONDS + 3600, None, "X", "clock")
        self.assertEqual(queue.next_due().event_id, event_id)

    def test_reset_schedule_makes_pending_due_now(self):
        queue = self.open_queue()
        event_id = self.add(queue, 1)
        queue.mark_retry(event_id, 60, None, "TRANSPORT_CONNECTION", "down")
        self.assertIsNone(queue.next_due())
        self.assertEqual(queue.reset_schedule(), 1)
        self.assertEqual(queue.next_due().event_id, event_id)
        self.assertEqual(queue.get(event_id).attempts, 1)

    def test_acked_events_purged_only_after_seven_days(self):
        queue = self.open_queue()
        acked = self.add(queue, 1)
        pending = self.add(queue, 2)
        rejected = self.add(queue, 3)
        queue.mark_acked(acked, 200)
        queue.mark_rejected(rejected, 409, "LINE_MISMATCH", "wrong line")
        self.clock.advance(ACKED_RETENTION_SECONDS - 1)
        self.assertEqual(queue.purge_acked(), 0)
        self.assertIsNotNone(queue.get(acked))
        self.clock.advance(1)
        self.assertEqual(queue.purge_acked(), 1)
        self.assertIsNone(queue.get(acked))
        self.assertIsNotNone(queue.get(pending))
        self.assertIsNotNone(queue.get(rejected))


class IntegrityTests(QueueTestCase):
    def _seed(self, count=3):
        queue = self.open_queue()
        for n in range(1, count + 1):
            self.add(queue, n)
        queue.close()
        self.queues.remove(queue)
        self.assertFalse(os.path.exists(self.path + "-wal") and os.path.getsize(self.path + "-wal"))

    def test_garbage_file_is_reported_and_left_untouched(self):
        os.makedirs(os.path.dirname(self.path))
        with open(self.path, "wb") as file:
            file.write(b"this is not a sqlite database" * 200)
        before = sha256(self.path)

        queue = OfflineQueue(self.path, clock=self.clock)
        with self.assertRaises(QueueCorruptError) as ctx:
            queue.initialize()
        self.assertIn("corrupt", str(ctx.exception))
        self.assertIn("NOT been modified", str(ctx.exception))
        self.assertEqual(sha256(self.path), before)
        with self.assertRaises(QueueStorageError):
            queue.next_due()

    def test_corrupted_page_does_not_erase_pending_data(self):
        self._seed(50)
        page_size = 4096
        with open(self.path, "r+b") as file:
            file.seek(page_size)
            file.write(b"\xff" * page_size)
        before = sha256(self.path)
        size_before = os.path.getsize(self.path)

        queue = OfflineQueue(self.path, clock=self.clock)
        with self.assertRaises(QueueCorruptError):
            queue.initialize()
        self.assertTrue(os.path.exists(self.path))
        self.assertEqual(os.path.getsize(self.path), size_before)
        self.assertEqual(sha256(self.path), before)
        leftovers = [
            name for name in os.listdir(os.path.dirname(self.path))
            if not name.startswith("pending_events.db")
        ]
        self.assertEqual(leftovers, [])

    def test_newer_schema_version_is_refused(self):
        self._seed(1)
        conn = sqlite3.connect(self.path)
        conn.execute("PRAGMA user_version = 99")
        conn.commit()
        conn.close()
        with self.assertRaises(QueueStorageError) as ctx:
            OfflineQueue(self.path, clock=self.clock).initialize()
        self.assertIn("newer", str(ctx.exception))


class StorageFailureTests(QueueTestCase):
    def test_full_database_is_reported_and_event_not_saved(self):
        queue = self.open_queue()
        saved_before = self.add(queue, 0)
        conn = queue._conn()
        pages = conn.execute("PRAGMA page_count").fetchone()[0]
        conn.execute(f"PRAGMA max_page_count = {pages}")

        failure = None
        saved = []
        for n in range(1, 5000):
            event_id = f"full-{n}"
            try:
                queue.add_event(event_id, "PI-LINE-01" + "x" * 500, 1, "2026-09-27T08:00:00+08:00", True)
                saved.append(event_id)
            except QueueStorageError as error:
                failure = (event_id, error)
                break
        self.assertIsNotNone(failure, "database never filled up")
        failed_id, error = failure
        self.assertIn("full", str(error).lower())
        self.assertIsNone(queue.get(failed_id))
        self.assertIsNotNone(queue.get(saved_before))
        for event_id in saved:
            self.assertIsNotNone(queue.get(event_id))

        conn.execute("PRAGMA max_page_count = 1073741823")
        queue.add_event(failed_id, "PI-LINE-01", 1, "2026-09-27T08:00:00+08:00", True)
        self.assertEqual(queue.get(failed_id).status, "pending")

    def test_unwritable_location_is_reported(self):
        blocker = os.path.join(self.tmp, "not-a-dir")
        with open(blocker, "w") as file:
            file.write("x")
        queue = OfflineQueue(os.path.join(blocker, "pending_events.db"), clock=self.clock)
        with self.assertRaises(QueueStorageError) as ctx:
            queue.initialize()
        self.assertIn("queue directory", str(ctx.exception).lower())

    def test_path_that_is_a_directory_is_reported(self):
        os.makedirs(self.path)
        with self.assertRaises(QueueStorageError):
            OfflineQueue(self.path, clock=self.clock).initialize()

    @unittest.skipUnless(os.name == "posix" and hasattr(os, "geteuid") and os.geteuid() != 0,
                         "needs a non-root POSIX user")
    def test_read_only_directory_is_reported(self):
        directory = os.path.dirname(self.path)
        os.makedirs(directory)
        os.chmod(directory, 0o500)
        try:
            with self.assertRaises(QueueStorageError):
                OfflineQueue(self.path, clock=self.clock).initialize()
        finally:
            os.chmod(directory, 0o700)

    @unittest.skipUnless(os.name == "posix" and hasattr(os, "geteuid") and os.geteuid() != 0,
                         "needs a non-root POSIX user")
    def test_read_only_database_write_is_reported(self):
        queue = self.open_queue()
        self.add(queue, 1)
        queue.close()
        os.chmod(self.path, 0o400)
        try:
            reopened = OfflineQueue(self.path, clock=self.clock)
            with self.assertRaises(QueueStorageError):
                reopened.initialize()
                self.queues.append(reopened)
                self.add(reopened, 2)
        finally:
            os.chmod(self.path, 0o600)


class ReviewCliTests(QueueTestCase):
    def run_cli(self, command, path=None):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            code = _cli(["pi_offline_queue.py", command, path or self.path])
        return code, output.getvalue().splitlines()

    def closed_queue(self, setup=None):
        queue = self.open_queue()
        if setup is not None:
            setup(queue)
        queue.close()
        self.queues.remove(queue)

    def test_empty_queue_shows_all_statuses_with_zero(self):
        self.closed_queue()
        code, lines = self.run_cli("status")
        self.assertEqual(code, 0)
        self.assertEqual(lines, [
            f"Queue: {self.path}",
            "  pending: 0",
            "  acked: 0",
            "  rejected: 0",
        ])

    def test_empty_lists_say_so(self):
        self.closed_queue()
        for command in ("pending", "rejected"):
            code, lines = self.run_cli(command)
            self.assertEqual(code, 0)
            self.assertEqual(lines[1:4], ["  pending: 0", "  acked: 0", "  rejected: 0"])
            self.assertEqual(lines[4:], [f"  (no {command} events)"])

    def test_drained_queue_shows_pending_zero(self):
        def drain(queue):
            for n in (1, 2, 3):
                queue.mark_acked(self.add(queue, n), 200)

        self.closed_queue(drain)
        _, lines = self.run_cli("status")
        self.assertEqual(lines[1:], ["  pending: 0", "  acked: 3", "  rejected: 0"])
        _, lines = self.run_cli("pending")
        self.assertEqual(lines[-1], "  (no pending events)")

    def test_populated_lists_show_matching_events_in_order(self):
        ids = {}

        def populate(queue):
            ids["p1"] = self.add(queue, 1)
            ids["p2"] = self.add(queue, 2)
            ids["r"] = self.add(queue, 3)
            ids["a"] = self.add(queue, 4)
            queue.mark_retry(ids["p2"], 30, 503, None, "Service Unavailable")
            queue.mark_rejected(ids["r"], 409, "HISTORICAL_DAY", "closed day")
            queue.mark_acked(ids["a"], 200)

        self.closed_queue(populate)
        _, lines = self.run_cli("status")
        self.assertEqual(lines[1:], ["  pending: 2", "  acked: 1", "  rejected: 1"])

        _, lines = self.run_cli("pending")
        events = lines[4:]
        self.assertEqual(len(events), 2)
        self.assertTrue(events[0].startswith(ids["p1"] + " "))
        self.assertTrue(events[1].startswith(ids["p2"] + " "))
        self.assertIn("attempts=1", events[1])
        self.assertIn("http=503", events[1])
        self.assertNotIn("(no pending events)", lines)

        _, lines = self.run_cli("rejected")
        events = lines[4:]
        self.assertEqual(len(events), 1)
        self.assertTrue(events[0].startswith(ids["r"] + " "))
        self.assertIn("code=HISTORICAL_DAY", events[0])
        self.assertIn("occurred=2026-09-27T08:00:03+08:00", events[0])

    def test_missing_database_is_reported_and_not_created(self):
        missing = os.path.join(self.tmp, "absent", "pending_events.db")
        for command in ("status", "pending", "rejected"):
            code, lines = self.run_cli(command, missing)
            self.assertEqual(code, 1)
            self.assertEqual(lines, [f"No queue database at {missing}"])
        self.assertFalse(os.path.exists(missing))
        self.assertFalse(os.path.exists(os.path.dirname(missing)))

    def test_unknown_command_shows_usage(self):
        self.closed_queue()
        code, lines = self.run_cli("purge")
        self.assertEqual(code, 2)
        self.assertIn("Usage: python3 pi_offline_queue.py [status|rejected|pending] [DB_PATH]", lines)

    def test_review_commands_do_not_modify_queue(self):
        def populate(queue):
            self.add(queue, 1)
            queue.mark_rejected(self.add(queue, 2), 409, "LINE_MISMATCH", "wrong line")
            queue.mark_acked(self.add(queue, 3), 200)

        self.closed_queue(populate)

        def snapshot():
            conn = sqlite3.connect(self.path)
            try:
                return conn.execute("SELECT * FROM events ORDER BY seq").fetchall()
            finally:
                conn.close()

        rows_before = snapshot()
        hash_before = sha256(self.path)
        for command in ("status", "pending", "rejected", "status"):
            self.assertEqual(self.run_cli(command)[0], 0)
        self.assertEqual(sha256(self.path), hash_before)
        self.assertEqual(snapshot(), rows_before)

        reopened = self.open_queue()
        self.assertEqual(reopened.counts(), {"pending": 1, "acked": 1, "rejected": 1})
        self.assertEqual(reopened.next_due().event_id, "PI-LINE-01-evt-1")


@unittest.skipUnless(os.name == "posix", "POSIX permissions")
class PermissionTests(QueueTestCase):
    def test_new_database_and_directory_are_private(self):
        self.open_queue()
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(os.path.dirname(self.path)).st_mode) & 0o077, 0)

    def test_loose_file_permissions_are_tightened_and_loose_dir_warned(self):
        queue = self.open_queue()
        queue.close()
        os.chmod(self.path, 0o666)
        os.chmod(os.path.dirname(self.path), 0o755)
        reopened = OfflineQueue(self.path, clock=self.clock)
        warnings = reopened.initialize()
        self.queues.append(reopened)
        self.assertEqual(stat.S_IMODE(os.stat(self.path).st_mode), 0o600)
        self.assertTrue(any("0700" in w for w in warnings))


if __name__ == "__main__":
    unittest.main()
