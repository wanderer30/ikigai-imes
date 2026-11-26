"""Durable offline queue for Raspberry Pi production-count events.

Standard library only. Every event is committed to SQLite before anyone tries
to send it, and an event only leaves the `pending` state when the MES positively
acknowledges it (`acked`) or permanently rejects it (`rejected`, kept for review).

Durability settings: WAL journal + synchronous=FULL, so a commit that returned
survives power loss. Each thread gets its own SQLite connection.

A corrupt database is never replaced or modified: initialize() raises
QueueCorruptError and the caller must stop, so pending counts can be recovered.
"""

from __future__ import annotations

import os
import shutil
import sqlite3
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Dict, List, Optional

DEFAULT_DB_PATH = "/var/lib/ikigai-mes/pending_events.db"

SCHEMA_VERSION = 1

STATUS_PENDING = "pending"
STATUS_ACKED = "acked"
STATUS_REJECTED = "rejected"

ACKED_RETENTION_SECONDS = 7 * 24 * 60 * 60

# Pending events scheduled further ahead than this are treated as due. Guards
# against a wall-clock jump backwards stranding events far in the "future".
MAX_SCHEDULE_AHEAD_SECONDS = 15 * 60

# sqlite3 primary result codes (low byte of extended codes).
_SQLITE_IOERR = 10
_SQLITE_CORRUPT = 11
_SQLITE_FULL = 13
_SQLITE_NOTADB = 26

_SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
    seq              INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id         TEXT    NOT NULL UNIQUE,
    device_code      TEXT    NOT NULL,
    quantity         INTEGER NOT NULL CHECK (quantity > 0),
    occurred_at      TEXT    NOT NULL,
    clock_synced     INTEGER,
    status           TEXT    NOT NULL
                     CHECK (status IN ('pending', 'acked', 'rejected')),
    attempts         INTEGER NOT NULL DEFAULT 0,
    next_attempt_at  REAL    NOT NULL,
    last_http_status INTEGER,
    last_error_code  TEXT,
    last_error       TEXT,
    created_at       REAL    NOT NULL,
    updated_at       REAL    NOT NULL,
    acked_at         REAL,
    rejected_at      REAL
);
CREATE INDEX IF NOT EXISTS idx_events_pending
    ON events (status, next_attempt_at, seq);
"""

_COLUMNS = (
    "seq, event_id, device_code, quantity, occurred_at, clock_synced, status, "
    "attempts, next_attempt_at, last_http_status, last_error_code, last_error, "
    "created_at, updated_at, acked_at, rejected_at"
)


class QueueError(Exception):
    """Base class for queue failures."""


class QueueStorageError(QueueError):
    """The queue could not read or write storage (disk full, I/O, permissions).

    When raised from add_event(), the event was NOT saved.
    """


class QueueCorruptError(QueueError):
    """The database file failed its integrity check. The file is left untouched."""


@dataclass(frozen=True)
class QueuedEvent:
    seq: int
    event_id: str
    device_code: str
    quantity: int
    occurred_at: str
    clock_synced: Optional[bool]
    status: str
    attempts: int
    next_attempt_at: float
    last_http_status: Optional[int]
    last_error_code: Optional[str]
    last_error: Optional[str]
    created_at: float
    updated_at: float
    acked_at: Optional[float]
    rejected_at: Optional[float]

    def payload(self) -> Dict[str, object]:
        """Body for POST /api/devices/production-count (unchanged MES contract)."""
        return {
            "deviceCode": self.device_code,
            "eventId": self.event_id,
            "quantity": self.quantity,
            "timestamp": self.occurred_at,
        }


def _row_to_event(row: tuple) -> QueuedEvent:
    clock_synced = None if row[5] is None else bool(row[5])
    return QueuedEvent(
        seq=row[0],
        event_id=row[1],
        device_code=row[2],
        quantity=row[3],
        occurred_at=row[4],
        clock_synced=clock_synced,
        status=row[6],
        attempts=row[7],
        next_attempt_at=row[8],
        last_http_status=row[9],
        last_error_code=row[10],
        last_error=row[11],
        created_at=row[12],
        updated_at=row[13],
        acked_at=row[14],
        rejected_at=row[15],
    )


def _sqlite_code(error: BaseException) -> Optional[int]:
    code = getattr(error, "sqlite_errorcode", None)
    return None if code is None else code & 0xFF


def is_corruption_error(error: BaseException) -> bool:
    code = _sqlite_code(error)
    if code in (_SQLITE_CORRUPT, _SQLITE_NOTADB):
        return True
    message = str(error).lower()
    return "malformed" in message or "not a database" in message


def describe_storage_error(error: BaseException) -> str:
    code = _sqlite_code(error)
    message = str(error)
    lowered = message.lower()
    if code == _SQLITE_FULL or "disk is full" in lowered:
        return f"storage full ({message})"
    if code == _SQLITE_IOERR or "disk i/o" in lowered:
        return f"disk I/O error ({message})"
    if "readonly" in lowered or "read-only" in lowered:
        return f"database is read-only ({message})"
    if "unable to open" in lowered:
        return f"cannot open database file ({message})"
    if "locked" in lowered or "busy" in lowered:
        return f"database busy ({message})"
    return message


def _truncate(text: Optional[str], limit: int = 500) -> Optional[str]:
    if text is None:
        return None
    return text if len(text) <= limit else text[: limit - 3] + "..."


class OfflineQueue:
    """Thread-safe (one connection per thread) SQLite queue of production events."""

    def __init__(
        self,
        path: str = DEFAULT_DB_PATH,
        *,
        clock: Callable[[], float] = time.time,
        busy_timeout_seconds: float = 30.0,
    ) -> None:
        self.path = os.path.abspath(path)
        self._clock = clock
        self._busy_timeout = busy_timeout_seconds
        self._local = threading.local()
        self._initialized = False
        self.warnings: List[str] = []

    # ------------------------------------------------------------------ setup

    def initialize(self) -> List[str]:
        """Create or open the database, verify integrity, apply schema.

        Returns non-fatal warnings (e.g. loose directory permissions).
        Raises QueueCorruptError or QueueStorageError; the caller must stop.
        """
        self.warnings = []
        directory = os.path.dirname(self.path)
        try:
            os.makedirs(directory, mode=0o700, exist_ok=True)
        except OSError as error:
            raise QueueStorageError(
                f"Cannot create queue directory {directory}: {error}"
            ) from error
        if not os.path.isdir(directory):
            raise QueueStorageError(f"Queue directory {directory} is not a directory")
        if os.path.isdir(self.path):
            raise QueueStorageError(f"Queue path {self.path} is a directory")

        existed = os.path.exists(self.path)
        if not existed:
            try:
                fd = os.open(self.path, os.O_RDWR | os.O_CREAT | os.O_EXCL, 0o600)
                os.close(fd)
            except FileExistsError:
                existed = True
            except OSError as error:
                raise QueueStorageError(
                    f"Cannot create queue database {self.path}: {error}"
                ) from error

        self._check_permissions(directory)

        conn = self._open_connection()
        try:
            if existed:
                self._verify_integrity(conn)
            self._apply_schema(conn)
        except BaseException:
            conn.close()
            raise
        self._local.conn = conn
        self._initialized = True
        return list(self.warnings)

    def _check_permissions(self, directory: str) -> None:
        if os.name != "posix":
            return
        try:
            mode = os.stat(self.path).st_mode
            if mode & 0o077:
                os.chmod(self.path, 0o600)
        except OSError as error:
            self.warnings.append(
                f"Could not restrict permissions on {self.path}: {error}"
            )
        try:
            dir_mode = os.stat(directory).st_mode
            if dir_mode & 0o077:
                self.warnings.append(
                    f"Queue directory {directory} is accessible to other users "
                    f"(mode {oct(dir_mode & 0o777)}); expected 0700"
                )
        except OSError as error:
            self.warnings.append(f"Could not inspect {directory}: {error}")

    def _open_connection(self) -> sqlite3.Connection:
        # mode=rw never creates a file: a vanished database is an error,
        # not a silent fresh start.
        uri = Path(self.path).as_uri() + "?mode=rw"
        try:
            conn = sqlite3.connect(
                uri,
                uri=True,
                timeout=self._busy_timeout,
                isolation_level=None,
            )
        except sqlite3.Error as error:
            if is_corruption_error(error):
                raise QueueCorruptError(self._corrupt_message(error)) from error
            raise QueueStorageError(
                f"Cannot open queue database {self.path}: "
                f"{describe_storage_error(error)}"
            ) from error
        try:
            conn.execute("PRAGMA synchronous=FULL")
        except sqlite3.Error as error:
            conn.close()
            if is_corruption_error(error):
                raise QueueCorruptError(self._corrupt_message(error)) from error
            raise QueueStorageError(
                f"Cannot configure queue database {self.path}: "
                f"{describe_storage_error(error)}"
            ) from error
        return conn

    def _corrupt_message(self, detail: object) -> str:
        return (
            f"Queue database {self.path} is corrupt ({detail}). It has NOT been "
            f"modified or replaced. Stop the counter, copy the file (and any "
            f"-wal/-shm files) for recovery, then contact the MES administrator."
        )

    def _verify_integrity(self, conn: sqlite3.Connection) -> None:
        try:
            rows = conn.execute("PRAGMA integrity_check").fetchall()
        except sqlite3.Error as error:
            if is_corruption_error(error):
                raise QueueCorruptError(self._corrupt_message(error)) from error
            raise QueueStorageError(
                f"Cannot check queue database {self.path}: "
                f"{describe_storage_error(error)}"
            ) from error
        if rows != [("ok",)]:
            detail = "; ".join(str(r[0]) for r in rows[:5])
            raise QueueCorruptError(self._corrupt_message(detail))

        try:
            version = conn.execute("PRAGMA user_version").fetchone()[0]
        except sqlite3.Error as error:
            raise QueueStorageError(
                f"Cannot read schema version of {self.path}: {error}"
            ) from error
        if version > SCHEMA_VERSION:
            raise QueueStorageError(
                f"Queue database {self.path} has schema version {version}, newer "
                f"than this program supports ({SCHEMA_VERSION}). Refusing to use it."
            )

    def _apply_schema(self, conn: sqlite3.Connection) -> None:
        try:
            mode = conn.execute("PRAGMA journal_mode=WAL").fetchone()[0]
            if str(mode).lower() != "wal":
                self.warnings.append(
                    f"SQLite WAL mode unavailable (journal_mode={mode}); "
                    f"durability still relies on synchronous=FULL"
                )
            conn.execute("BEGIN IMMEDIATE")
            try:
                for statement in _SCHEMA.split(";"):
                    if statement.strip():
                        conn.execute(statement)
                conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
                conn.execute("COMMIT")
            except BaseException:
                self._rollback(conn)
                raise
        except sqlite3.Error as error:
            if is_corruption_error(error):
                raise QueueCorruptError(self._corrupt_message(error)) from error
            raise QueueStorageError(
                f"Cannot initialize queue database {self.path}: "
                f"{describe_storage_error(error)}"
            ) from error

    # ------------------------------------------------------------ connections

    def _conn(self) -> sqlite3.Connection:
        if not self._initialized:
            raise QueueStorageError("Queue used before initialize()")
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = self._open_connection()
            self._local.conn = conn
        return conn

    def close(self) -> None:
        """Close this thread's connection (each thread closes its own)."""
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            self._local.conn = None
            try:
                conn.close()
            except sqlite3.Error:
                pass

    @staticmethod
    def _rollback(conn: sqlite3.Connection) -> None:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass

    def _write(self, sql: str, params: tuple) -> int:
        """Run one statement in its own IMMEDIATE transaction; return rowcount.

        Raises QueueStorageError unless COMMIT succeeded.
        """
        conn = self._conn()
        try:
            conn.execute("BEGIN IMMEDIATE")
            try:
                rowcount = conn.execute(sql, params).rowcount
                conn.execute("COMMIT")
            except BaseException:
                self._rollback(conn)
                raise
        except sqlite3.IntegrityError:
            raise
        except sqlite3.Error as error:
            raise QueueStorageError(
                f"Queue write failed ({describe_storage_error(error)}) "
                f"on {self.path}"
            ) from error
        return rowcount

    def _read(self, sql: str, params: tuple = ()) -> List[tuple]:
        try:
            return self._conn().execute(sql, params).fetchall()
        except sqlite3.Error as error:
            raise QueueStorageError(
                f"Queue read failed ({describe_storage_error(error)}) on {self.path}"
            ) from error

    # ------------------------------------------------------------- operations

    def add_event(
        self,
        event_id: str,
        device_code: str,
        quantity: int,
        occurred_at: str,
        clock_synced: Optional[bool],
    ) -> None:
        """Durably save a new pending event. Returns only after COMMIT.

        Idempotent for the same event_id (a retried save of an event that is
        already stored is a no-op). Raises QueueStorageError if not saved.
        """
        if not event_id:
            raise ValueError("event_id is required")
        if quantity <= 0:
            raise ValueError("quantity must be positive")
        now = self._clock()
        synced = None if clock_synced is None else int(bool(clock_synced))
        try:
            self._write(
                "INSERT INTO events (event_id, device_code, quantity, occurred_at, "
                "clock_synced, status, attempts, next_attempt_at, created_at, "
                "updated_at) VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?)",
                (event_id, device_code, quantity, occurred_at, synced, now, now, now),
            )
        except sqlite3.IntegrityError as error:
            if self.get(event_id) is not None:
                return
            raise QueueStorageError(
                f"Queue rejected event {event_id}: {error}"
            ) from error

    def get(self, event_id: str) -> Optional[QueuedEvent]:
        rows = self._read(
            f"SELECT {_COLUMNS} FROM events WHERE event_id = ?", (event_id,)
        )
        return _row_to_event(rows[0]) if rows else None

    def next_due(self, now: Optional[float] = None) -> Optional[QueuedEvent]:
        """Oldest pending event (by save order) whose retry time has come."""
        now = self._clock() if now is None else now
        rows = self._read(
            f"SELECT {_COLUMNS} FROM events WHERE status = 'pending' "
            f"AND (next_attempt_at <= ? OR next_attempt_at > ?) "
            f"ORDER BY seq LIMIT 1",
            (now, now + MAX_SCHEDULE_AHEAD_SECONDS),
        )
        return _row_to_event(rows[0]) if rows else None

    def seconds_until_next_due(self, now: Optional[float] = None) -> Optional[float]:
        """Seconds until the earliest pending retry, or None if nothing pending."""
        now = self._clock() if now is None else now
        rows = self._read(
            "SELECT MIN(next_attempt_at) FROM events WHERE status = 'pending'"
        )
        earliest = rows[0][0] if rows else None
        if earliest is None:
            return None
        return max(0.0, min(earliest - now, MAX_SCHEDULE_AHEAD_SECONDS))

    def mark_acked(
        self, event_id: str, http_status: Optional[int], code: Optional[str] = None
    ) -> bool:
        now = self._clock()
        return (
            self._write(
                "UPDATE events SET status = 'acked', attempts = attempts + 1, "
                "last_http_status = ?, last_error_code = ?, last_error = NULL, "
                "acked_at = ?, updated_at = ? "
                "WHERE event_id = ? AND status = 'pending'",
                (http_status, code, now, now, event_id),
            )
            == 1
        )

    def mark_rejected(
        self,
        event_id: str,
        http_status: Optional[int],
        code: Optional[str],
        error: Optional[str],
    ) -> bool:
        """Permanent MES rejection. The event is kept for manual review."""
        now = self._clock()
        return (
            self._write(
                "UPDATE events SET status = 'rejected', attempts = attempts + 1, "
                "last_http_status = ?, last_error_code = ?, last_error = ?, "
                "rejected_at = ?, updated_at = ? "
                "WHERE event_id = ? AND status = 'pending'",
                (http_status, code, _truncate(error), now, now, event_id),
            )
            == 1
        )

    def mark_retry(
        self,
        event_id: str,
        delay_seconds: float,
        http_status: Optional[int],
        code: Optional[str],
        error: Optional[str],
    ) -> bool:
        """Record a failed attempt; the event stays pending until now + delay."""
        now = self._clock()
        return (
            self._write(
                "UPDATE events SET attempts = attempts + 1, next_attempt_at = ?, "
                "last_http_status = ?, last_error_code = ?, last_error = ?, "
                "updated_at = ? WHERE event_id = ? AND status = 'pending'",
                (
                    now + max(0.0, delay_seconds),
                    http_status,
                    code,
                    _truncate(error),
                    now,
                    event_id,
                ),
            )
            == 1
        )

    def reset_schedule(self) -> int:
        """Make every pending event due now (used on startup to resume at once)."""
        now = self._clock()
        return self._write(
            "UPDATE events SET next_attempt_at = ? WHERE status = 'pending'",
            (now,),
        )

    def purge_acked(self, retention_seconds: float = ACKED_RETENTION_SECONDS) -> int:
        """Delete acked events older than the retention. Never touches pending
        or rejected events."""
        cutoff = self._clock() - retention_seconds
        return self._write(
            "DELETE FROM events WHERE status = 'acked' AND acked_at IS NOT NULL "
            "AND acked_at <= ?",
            (cutoff,),
        )

    def counts(self) -> Dict[str, int]:
        result = {STATUS_PENDING: 0, STATUS_ACKED: 0, STATUS_REJECTED: 0}
        for status, count in self._read(
            "SELECT status, COUNT(*) FROM events GROUP BY status"
        ):
            result[status] = count
        return result

    def list_events(
        self, status: Optional[str] = None, limit: int = 100
    ) -> List[QueuedEvent]:
        if status is None:
            rows = self._read(
                f"SELECT {_COLUMNS} FROM events ORDER BY seq LIMIT ?", (limit,)
            )
        else:
            rows = self._read(
                f"SELECT {_COLUMNS} FROM events WHERE status = ? ORDER BY seq LIMIT ?",
                (status, limit),
            )
        return [_row_to_event(row) for row in rows]

    def free_bytes(self) -> Optional[int]:
        try:
            return shutil.disk_usage(os.path.dirname(self.path)).free
        except OSError:
            return None


# ---------------------------------------------------------------- review CLI


def _format_time(epoch: Optional[float]) -> str:
    if epoch is None:
        return "-"
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(epoch))


def _cli(argv: List[str]) -> int:
    """Read-only review: `python3 pi_offline_queue.py [status|rejected|pending] [DB]`."""
    command = argv[1] if len(argv) > 1 else "status"
    path = argv[2] if len(argv) > 2 else os.environ.get("MES_QUEUE_DB", DEFAULT_DB_PATH)
    if command not in ("status", "rejected", "pending"):
        print(__doc__)
        print("Usage: python3 pi_offline_queue.py [status|rejected|pending] [DB_PATH]")
        return 2
    if not os.path.exists(path):
        print(f"No queue database at {path}")
        return 1
    try:
        conn = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)
        rows = conn.execute(
            "SELECT status, COUNT(*) FROM events GROUP BY status"
        ).fetchall()
        counts = {STATUS_PENDING: 0, STATUS_ACKED: 0, STATUS_REJECTED: 0}
        counts.update(dict(rows))
        print(f"Queue: {path}")
        for status in (STATUS_PENDING, STATUS_ACKED, STATUS_REJECTED):
            print(f"  {status}: {counts[status]}")
        if command in ("rejected", "pending"):
            events = conn.execute(
                f"SELECT {_COLUMNS} FROM events WHERE status = ? ORDER BY seq",
                (command,),
            ).fetchall()
            if not events:
                print(f"  (no {command} events)")
            for row in events:
                ev = _row_to_event(row)
                print(
                    f"{ev.event_id}  qty={ev.quantity}  occurred={ev.occurred_at}  "
                    f"clock_synced={ev.clock_synced}  attempts={ev.attempts}  "
                    f"http={ev.last_http_status}  code={ev.last_error_code}  "
                    f"error={ev.last_error}  updated={_format_time(ev.updated_at)}"
                )
        conn.close()
    except sqlite3.Error as error:
        print(f"Cannot read {path}: {error}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(_cli(sys.argv))
