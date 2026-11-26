"""Press capture and MES delivery for the Raspberry Pi counter.

Standard library only (HTTP is injected), so everything here is testable
without GPIO, requests or zeroconf.

Flow: a press gets its event ID and Asia/Manila timestamp immediately, is
committed to the offline queue, and only then is the sender woken. The sender
delivers the oldest due event, reusing the same ID and timestamp on every retry,
and only stops sending an event once the MES acknowledges or permanently
rejects it.
"""

from __future__ import annotations

import collections
import os
import random
import subprocess
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone, tzinfo
from typing import Any, Callable, Deque, Dict, Optional

from pi_offline_queue import OfflineQueue, QueueStorageError

try:
    from zoneinfo import ZoneInfo

    MANILA_TZ: tzinfo = ZoneInfo("Asia/Manila")
except Exception:  # pragma: no cover - tzdata missing; Manila has no DST
    MANILA_TZ = timezone(timedelta(hours=8), "Asia/Manila")

ACK = "ack"
RETRY = "retry"
AUTH_WAIT = "auth_wait"
REJECT = "reject"

RETRYABLE_CODES = frozenset({"BOARD_NOT_ACTIVE", "INTERNAL_ERROR"})
PERMANENT_CODES = frozenset({
    "HISTORICAL_DAY",
    "LINE_MISMATCH",
    "INVALID_INPUT",
    "EVENT_ID_CONFLICT",
})
AUTH_CODES = frozenset({"UNAUTHORIZED", "DEVICE_INACTIVE"})

BASE_RETRY_SECONDS = 2.0
MAX_RETRY_SECONDS = 60.0
AUTH_RETRY_SECONDS = 300.0

LogFn = Callable[[str, str], None]


def _default_log(level: str, message: str) -> None:
    print(f"[{level}] {message}", flush=True)


def now_manila_iso(now: Optional[datetime] = None) -> str:
    moment = now if now is not None else datetime.now(MANILA_TZ)
    return moment.astimezone(MANILA_TZ).isoformat()


def new_event_id(device_code: str) -> str:
    return f"{device_code}-{uuid.uuid4()}"


# --------------------------------------------------------------- clock sync


TIMESYNCD_SYNCED_FLAG = "/run/systemd/timesync/synchronized"


def _probe_clock_synced(
    exists: Callable[[str], bool] = os.path.exists,
    run: Callable[..., Any] = subprocess.run,
    posix: bool = os.name == "posix",
) -> Optional[bool]:
    """True/False from the kernel NTP status, None when it cannot be determined.

    The flag file is written by systemd-timesyncd (Bullseye/Bookworm default)
    once synchronized. `timedatectl ... NTPSynchronized` reports the kernel
    sync state for any NTP client (timesyncd, chrony, ntpd).
    """
    if not posix:
        return None
    if exists(TIMESYNCD_SYNCED_FLAG):
        return True
    try:
        result = run(
            ["timedatectl", "show", "-p", "NTPSynchronized", "--value"],
            capture_output=True,
            text=True,
            timeout=2,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    value = (getattr(result, "stdout", "") or "").strip().lower()
    if value == "yes":
        return True
    if value == "no":
        return False
    return None


def describe_clock_sync(synced: Optional[bool]) -> "tuple[str, str]":
    """Startup log level and message for the clock sync state. Never blocks counting."""
    now = now_manila_iso()
    if synced is True:
        return "INFO", f"CLOCK - System clock is NTP-synchronized ({now})"
    if synced is False:
        return (
            "WARNING",
            f"CLOCK NOT SYNCHRONIZED - Pi time is {now}. Event timestamps use this "
            f"clock unchanged and may land in the wrong slot or day. Counting "
            f"continues; events are flagged clock_synced=false. Check network/NTP "
            f"with: timedatectl",
        )
    return (
        "WARNING",
        f"CLOCK SYNC UNKNOWN - could not confirm NTP synchronization (Pi time is "
        f"{now}). Counting continues; events are flagged clock_synced=unknown. "
        f"Check with: timedatectl",
    )


class ClockSyncProbe:
    """Cached answer to "is the system clock NTP-synchronized?" (None = unknown).

    Calling the probe never blocks on the system check: a stale value is
    returned while a background refresh runs, so a press is saved immediately.
    """

    def __init__(
        self,
        check: Callable[[], Optional[bool]] = _probe_clock_synced,
        ttl_seconds: float = 30.0,
        monotonic: Callable[[], float] = time.monotonic,
    ) -> None:
        self._check = check
        self._ttl = ttl_seconds
        self._monotonic = monotonic
        self._lock = threading.Lock()
        self._value: Optional[bool] = None
        self._checked_at: Optional[float] = None
        self._refreshing = False

    def refresh(self) -> Optional[bool]:
        try:
            value = self._check()
        except Exception:
            value = None
        with self._lock:
            self._value = value
            self._checked_at = self._monotonic()
            self._refreshing = False
        return value

    def __call__(self) -> Optional[bool]:
        with self._lock:
            stale = (
                self._checked_at is None
                or self._monotonic() - self._checked_at >= self._ttl
            )
            value = self._value
            start_refresh = stale and not self._refreshing
            if start_refresh:
                self._refreshing = True
        if start_refresh:
            threading.Thread(
                target=self.refresh, name="clock-sync-probe", daemon=True
            ).start()
        return value


# ------------------------------------------------------------ press capture


@dataclass(frozen=True)
class PressResult:
    event_id: str
    occurred_at: str
    clock_synced: Optional[bool]
    saved: bool
    error: Optional[str] = None


@dataclass(frozen=True)
class _UnsavedPress:
    event_id: str
    device_code: str
    quantity: int
    occurred_at: str
    clock_synced: Optional[bool]


class PressRecorder:
    """Turns a button press into a durably queued event.

    If storage fails the press is held in memory (never sent unsaved) and
    re-saved by flush_unsaved(); memory copies are lost only if the process
    dies before storage recovers.
    """

    def __init__(
        self,
        queue: OfflineQueue,
        device_code: str,
        *,
        clock_probe: Callable[[], Optional[bool]] = lambda: None,
        now_iso: Callable[[], str] = now_manila_iso,
        id_factory: Callable[[str], str] = new_event_id,
    ) -> None:
        self._queue = queue
        self._device_code = device_code
        self._clock_probe = clock_probe
        self._now_iso = now_iso
        self._id_factory = id_factory
        self._unsaved: Deque[_UnsavedPress] = collections.deque()
        self._lock = threading.Lock()

    @property
    def unsaved_count(self) -> int:
        with self._lock:
            return len(self._unsaved)

    def record(self, quantity: int = 1) -> PressResult:
        event_id = self._id_factory(self._device_code)
        occurred_at = self._now_iso()
        try:
            clock_synced = self._clock_probe()
        except Exception:
            clock_synced = None
        press = _UnsavedPress(
            event_id, self._device_code, quantity, occurred_at, clock_synced
        )
        with self._lock:
            # Keep save order == press order while older presses await storage.
            if self._unsaved:
                self._unsaved.append(press)
                self._flush_locked()
                saved = press not in self._unsaved
                return PressResult(
                    event_id,
                    occurred_at,
                    clock_synced,
                    saved,
                    None if saved else "queued in memory; storage unavailable",
                )
            try:
                self._save(press)
            except QueueStorageError as error:
                self._unsaved.append(press)
                return PressResult(
                    event_id, occurred_at, clock_synced, False, str(error)
                )
        return PressResult(event_id, occurred_at, clock_synced, True)

    def flush_unsaved(self) -> int:
        """Retry saving presses that storage refused. Returns how many were saved."""
        with self._lock:
            return self._flush_locked()

    def _flush_locked(self) -> int:
        saved = 0
        while self._unsaved:
            try:
                self._save(self._unsaved[0])
            except QueueStorageError:
                break
            self._unsaved.popleft()
            saved += 1
        return saved

    def _save(self, press: _UnsavedPress) -> None:
        self._queue.add_event(
            press.event_id,
            press.device_code,
            press.quantity,
            press.occurred_at,
            press.clock_synced,
        )


def handle_press(
    recorder: PressRecorder,
    wake: Callable[[], None],
    log: LogFn,
    quantity: int = 1,
) -> PressResult:
    """GPIO callback body: commit first, then wake the sender, then log.

    A logging failure can never undo or hide a committed event.
    """
    result = recorder.record(quantity)
    if result.saved:
        wake()
    try:
        if result.saved:
            log("INFO", f"EVENT SAVED - {result.event_id} at {result.occurred_at}")
        else:
            log(
                "CRITICAL",
                f"EVENT NOT SAVED TO DISK - {result.event_id} at "
                f"{result.occurred_at} held in memory "
                f"({recorder.unsaved_count} unsaved): {result.error}",
            )
    except Exception:
        pass
    return result


# ---------------------------------------------------------- classification


@dataclass(frozen=True)
class HttpResponse:
    status: int
    body: Optional[Dict[str, Any]]


class TransportError(Exception):
    """No HTTP response (connection refused, DNS, timeout...)."""

    def __init__(self, kind: str, message: str) -> None:
        super().__init__(message)
        self.kind = kind
        self.message = message


@dataclass(frozen=True)
class Outcome:
    action: str
    http_status: Optional[int]
    code: Optional[str]
    message: Optional[str]


def classify_response(response: HttpResponse) -> Outcome:
    """Map an MES response to ack / retry / auth-wait / reject.

    Anything not recognized is retried: an event is never dropped on an
    unfamiliar answer.
    """
    status = response.status
    body = response.body if isinstance(response.body, dict) else {}
    raw_code = body.get("code")
    code = raw_code if isinstance(raw_code, str) else None
    raw_message = body.get("error")
    message = raw_message if isinstance(raw_message, str) else None

    if 200 <= status < 300:
        return Outcome(ACK, status, code, None)
    if status == 409 and (
        body.get("duplicate") is True
        or (code == "DUPLICATE" and body.get("success") is True)
    ):
        return Outcome(ACK, status, "DUPLICATE", None)
    if code in AUTH_CODES:
        return Outcome(AUTH_WAIT, status, code, message)
    if code in PERMANENT_CODES:
        return Outcome(REJECT, status, code, message)
    if code in RETRYABLE_CODES:
        return Outcome(RETRY, status, code, message)
    if code is None and status in (401, 403):
        return Outcome(AUTH_WAIT, status, None, message)
    if status == 429 or status >= 500:
        return Outcome(RETRY, status, code, message)
    return Outcome(
        RETRY,
        status,
        code,
        message or f"Unrecognized MES response (HTTP {status}); will retry",
    )


def backoff_delay(
    attempt: int,
    *,
    base: float = BASE_RETRY_SECONDS,
    cap: float = MAX_RETRY_SECONDS,
    rng: Callable[[], float] = random.random,
) -> float:
    """Exponential backoff capped at `cap`, with -20% jitter."""
    raw = min(cap, base * (2 ** (max(attempt, 1) - 1)))
    return raw * (0.8 + 0.2 * rng())


# ------------------------------------------------------------------ sender


@dataclass(frozen=True)
class StepResult:
    kind: str  # "idle" | ACK | RETRY | AUTH_WAIT | REJECT
    event_id: Optional[str] = None
    pause: float = 0.0
    outcome: Optional[Outcome] = None


class DeliveryWorker:
    """Background sender. One event at a time, oldest first; survives errors."""

    def __init__(
        self,
        queue: OfflineQueue,
        post: Callable[[str, Dict[str, object]], HttpResponse],
        get_base_url: Callable[[], Optional[str]],
        *,
        log: LogFn = _default_log,
        recorder: Optional[PressRecorder] = None,
        clock_probe: Optional[ClockSyncProbe] = None,
        rng: Callable[[], float] = random.random,
        base_retry_seconds: float = BASE_RETRY_SECONDS,
        max_retry_seconds: float = MAX_RETRY_SECONDS,
        auth_retry_seconds: float = AUTH_RETRY_SECONDS,
        idle_poll_seconds: float = 5.0,
        error_pause_seconds: float = 5.0,
        event_retry_pause_seconds: float = 1.0,
        maintenance_interval_seconds: float = 3600.0,
        min_free_bytes: int = 50 * 1024 * 1024,
        monotonic: Callable[[], float] = time.monotonic,
    ) -> None:
        self._queue = queue
        self._post = post
        self._get_base_url = get_base_url
        self._log = log
        self._recorder = recorder
        self._clock_probe = clock_probe
        self._rng = rng
        self._base = base_retry_seconds
        self._cap = max_retry_seconds
        self._auth_retry = auth_retry_seconds
        self._idle_poll = idle_poll_seconds
        self._error_pause = error_pause_seconds
        self._event_retry_pause = event_retry_pause_seconds
        self._maintenance_interval = maintenance_interval_seconds
        self._min_free_bytes = min_free_bytes
        self._monotonic = monotonic
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._consecutive_failures = 0
        self._last_maintenance: Optional[float] = None
        self._auth_problem_logged = False

    # -- control

    def wake(self) -> None:
        self._wake.set()

    def stop(self, timeout: Optional[float] = 10.0) -> None:
        self._stop.set()
        self._wake.set()
        if self._thread is not None:
            self._thread.join(timeout)

    def start(self) -> threading.Thread:
        self._thread = threading.Thread(
            target=self.run, name="mes-sender", daemon=True
        )
        self._thread.start()
        return self._thread

    @property
    def is_alive(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    # -- helpers

    def _safe_log(self, level: str, message: str) -> None:
        try:
            self._log(level, message)
        except Exception:
            pass

    def _retry_delay(self, attempt: int) -> float:
        return backoff_delay(attempt, base=self._base, cap=self._cap, rng=self._rng)

    # -- one step

    def process_one(self) -> StepResult:
        if self._recorder is not None and self._recorder.unsaved_count:
            saved = self._recorder.flush_unsaved()
            if saved:
                self._safe_log(
                    "WARNING", f"Saved {saved} press(es) that were held in memory"
                )

        event = self._queue.next_due()
        if event is None:
            return StepResult("idle")

        base_url = None
        try:
            base_url = self._get_base_url()
        except Exception as error:
            self._safe_log("ERROR", f"MES URL lookup failed: {error!r}")

        if not base_url:
            outcome = Outcome(RETRY, None, "MES_UNAVAILABLE", "No MES server discovered")
        else:
            try:
                outcome = classify_response(self._post(base_url, event.payload()))
            except TransportError as error:
                outcome = Outcome(
                    RETRY, None, f"TRANSPORT_{error.kind.upper()}", error.message
                )
            except Exception as error:
                outcome = Outcome(RETRY, None, "SENDER_EXCEPTION", repr(error))

        return self._apply(event, outcome)

    def _apply(self, event, outcome: Outcome) -> StepResult:
        label = f"{event.event_id} (occurred {event.occurred_at})"
        if outcome.action == ACK:
            self._queue.mark_acked(event.event_id, outcome.http_status, outcome.code)
            self._consecutive_failures = 0
            self._auth_problem_logged = False
            if outcome.code == "DUPLICATE":
                self._safe_log("INFO", f"API DUPLICATE (already counted) - {label}")
            else:
                self._safe_log(
                    "INFO", f"API SUCCESS - Product count sent: {event.quantity} {label}"
                )
            return StepResult(ACK, event.event_id, 0.0, outcome)

        if outcome.action == REJECT:
            self._queue.mark_rejected(
                event.event_id, outcome.http_status, outcome.code, outcome.message
            )
            self._consecutive_failures = 0
            self._safe_log(
                "ERROR",
                f"EVENT REJECTED BY MES (kept for review) - {label} "
                f"HTTP {outcome.http_status} {outcome.code}: {outcome.message}",
            )
            return StepResult(REJECT, event.event_id, 0.0, outcome)

        self._consecutive_failures += 1
        if outcome.action == AUTH_WAIT:
            delay = self._auth_retry
            self._queue.mark_retry(
                event.event_id, delay, outcome.http_status, outcome.code, outcome.message
            )
            if not self._auth_problem_logged:
                self._auth_problem_logged = True
                self._safe_log(
                    "CRITICAL",
                    f"API ERROR - {outcome.code or 'HTTP ' + str(outcome.http_status)}: "
                    f"check DEVICE_CODE/DEVICE_TOKEN and that the device is active "
                    f"in MES. Events stay queued; retrying every {int(delay)}s.",
                )
            return StepResult(AUTH_WAIT, event.event_id, delay, outcome)

        delay = self._retry_delay(event.attempts + 1)
        self._queue.mark_retry(
            event.event_id, delay, outcome.http_status, outcome.code, outcome.message
        )
        status = outcome.http_status
        if status is None or status == 429 or status >= 500:
            # MES unreachable or overloaded: slow down for every event.
            pause = self._retry_delay(self._consecutive_failures)
        else:
            # MES answered for this event only: let newer due events through.
            pause = min(self._event_retry_pause, self._retry_delay(self._consecutive_failures))
        self._safe_log(
            "WARNING",
            f"API RETRY in {delay:.0f}s - {label} attempt {event.attempts + 1} "
            f"HTTP {outcome.http_status} {outcome.code}: {outcome.message}",
        )
        return StepResult(RETRY, event.event_id, pause, outcome)

    # -- maintenance

    def maintenance(self, force: bool = False) -> None:
        now = self._monotonic()
        if (
            not force
            and self._last_maintenance is not None
            and now - self._last_maintenance < self._maintenance_interval
        ):
            return
        self._last_maintenance = now
        if self._clock_probe is not None:
            synced = self._clock_probe.refresh()
            if synced is False:
                self._safe_log(
                    "WARNING",
                    "System clock is NOT NTP-synchronized; new events are flagged "
                    "clock_synced=false",
                )
        try:
            purged = self._queue.purge_acked()
            if purged:
                self._safe_log("INFO", f"Purged {purged} acked event(s) older than 7 days")
            counts = self._queue.counts()
            if counts["pending"] or counts["rejected"]:
                self._safe_log(
                    "INFO",
                    f"Queue: {counts['pending']} pending, {counts['rejected']} rejected",
                )
        except QueueStorageError as error:
            self._safe_log("CRITICAL", f"QUEUE STORAGE ERROR - {error}")
        free = self._queue.free_bytes()
        if free is not None and free < self._min_free_bytes:
            self._safe_log(
                "CRITICAL",
                f"LOW DISK SPACE - {free // (1024 * 1024)} MB free for the event queue",
            )

    # -- loop

    def run(self) -> None:
        try:
            while not self._stop.is_set():
                pause = 0.0
                idle = False
                try:
                    self.maintenance()
                    step = self.process_one()
                    idle = step.kind == "idle"
                    pause = step.pause
                except QueueStorageError as error:
                    self._safe_log("CRITICAL", f"QUEUE STORAGE ERROR - {error}")
                    pause = self._error_pause
                except Exception as error:
                    self._safe_log("ERROR", f"Sender error (continuing): {error!r}")
                    pause = self._error_pause

                if self._stop.is_set():
                    break
                if idle:
                    timeout = self._idle_poll
                    try:
                        until_due = self._queue.seconds_until_next_due()
                        if until_due is not None:
                            timeout = min(timeout, max(until_due, 0.05))
                    except Exception:
                        pass
                    self._wake.wait(timeout)
                    self._wake.clear()
                elif pause > 0:
                    self._stop.wait(pause)
        finally:
            self._queue.close()
