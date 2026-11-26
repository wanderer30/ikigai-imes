# Raspberry Pi offline queue — deployment and rollback

The Pi counter (`relaylog.py`) saves every relay press to a local SQLite queue before sending it to the MES. Presses made while the MES, Wi‑Fi or PC is down are delivered later with their **original event ID and timestamp**.

Files (repo root, deployed together into the same directory on the Pi):

| File | Role |
|---|---|
| `relaylog.py` | GPIO 17 + mDNS discovery + HTTP (same pin, debounce and discovery as before) |
| `pi_offline_queue.py` | SQLite queue (standard library only). Also a read-only review CLI |
| `pi_mes_delivery.py` | Press capture, MES response handling, background sender (standard library only) |
| `tests/pi/` | Unit tests (no GPIO hardware; gpiozero mock-pin tests run when gpiozero is installed) and `integration_relaylog_mes.py` (needs a running MES) |

## How it behaves

- **Press:** event ID (`<DEVICE_CODE>-<uuid4>`) and Asia/Manila timestamp are created at press time, committed to `/var/lib/ikigai-mes/pending_events.db` (WAL, `synchronous=FULL`), then the sender is woken.
- **Sender:** sends the oldest due event; one request at a time; survives errors; resumes all pending events on start.
- **Retries:** exponential backoff 2 s → 60 s cap with jitter. While the MES is unreachable only the oldest event is probed.
- **Nothing is deleted until the MES acknowledges it.** Acked rows are purged after 7 days; rejected rows are kept forever for review.
- **Storage failure** (disk full, read-only, I/O): logged as `CRITICAL`, the press is held in memory and saved as soon as storage recovers; it is never sent unsaved.
- **Corrupt database:** the script logs `QUEUE CORRUPT`, leaves the file untouched and exits with code 3. **Storage failure at startup:** exits with code 2. **Unusable env file** (see Configuration): exits with code 4.
- **Clock:** at startup the log shows `CLOCK - System clock is NTP-synchronized`, `CLOCK NOT SYNCHRONIZED` or `CLOCK SYNC UNKNOWN`. Counting continues in every case. Timestamps always come from the Pi clock unchanged; each event records whether the clock was synchronized (`true` / `false` / unknown).

| MES response | Pi action |
|---|---|
| 2xx | acked |
| 409 with `duplicate: true` | acked (already counted) |
| `BOARD_NOT_ACTIVE`, `INTERNAL_ERROR`, connection error, timeout, 429, 5xx | stays pending, retried |
| `UNAUTHORIZED`, `DEVICE_INACTIVE` (or bare 401/403) | stays pending, `CRITICAL` log once, retried every 5 min |
| `HISTORICAL_DAY`, `LINE_MISMATCH`, `INVALID_INPUT`, `EVENT_ID_CONFLICT` | rejected, kept for review, never resent |
| anything else | stays pending, retried |

Late counts keep their original timestamp. The MES decides; the Pi never rewrites the timestamp or targets an archived board.

Production client deploy (package, license, Devices UI, common Pi bundle) is summarized in [RPI_INTEGRATION.md §14](./RPI_INTEGRATION.md#14-production-deployment-procedure-client-pc--one-or-more-pis).

### MES version requirement

The Pi must connect to an MES instance that includes the updated production-count API: error responses carry a `code` field (`HISTORICAL_DAY`, `LINE_MISMATCH`, `BOARD_NOT_ACTIVE`, …), and duplicates are checked before the production day. Against an older MES nothing is lost or double counted, but permanently failing events (late counts, line mismatch, invalid input) are retried forever instead of being set aside, filling the log. Update the MES PC first.

Check from the Pi before deploying. Send a deliberately late event (two days ago) and expect `"code":"HISTORICAL_DAY"`; it is not counted:

```bash
read -rs -p "Device token: " TOKEN; echo     # keeps the token out of shell history
DEV=PI-LINE-01
curl -s -X POST http://<mes-host>:3000/api/devices/production-count \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d "{\"deviceCode\":\"$DEV\",\"eventId\":\"$DEV-version-check-$(date +%s)\",\"quantity\":1,\"timestamp\":\"$(TZ=Asia/Manila date -d '2 days ago' --iso-8601=seconds)\"}"
unset TOKEN
```

A response without `"code"` means the MES is too old. `"code":"UNAUTHORIZED"` means the token or device code is wrong.

## Configuration

Environment variables, else `/etc/ikigai-mes/relaylog.env` (`KEY=VALUE` lines; path overridable with `MES_ENV_FILE`).

- **`DEVICE_TOKEN` is required.** Every Pi must use its own provisioned device token from iMES Devices (register or rotate). There is no built-in demo token.
- **Missing or empty `DEVICE_TOKEN`:** the script logs `CONFIG ERROR` and exits with code 4 before opening the offline queue or touching GPIO.
- **Env file exists but cannot be read or parsed**, or `MES_ENV_FILE` names a missing file: the script logs `CONFIG ERROR` and exits with code 4. The message names the file and line, never the values.

> **Comments must be on their own line.** An inline comment after a value (`MES_INSTANCE=mes-abc  # note`) is refused with `CONFIG ERROR`, because it would otherwise become part of the value. A `#` inside a value with no space before it (`abc#def`) is allowed.

| Key | Default |
|---|---|
| `DEVICE_CODE` | `PI-LINE-01` |
| `DEVICE_TOKEN` | **required** — no default; missing/empty → exit 4 |
| `MES_URL` | empty → mDNS discovery |
| `MES_INSTANCE` | empty |
| `MES_QUEUE_DB` | `/var/lib/ikigai-mes/pending_events.db` |
| `MES_LOG_FILE` | `/home/demotest/Desktop/relay_log.txt` (rotates at 5 MB, keeps 5) |

The token is sent only in the `Authorization` header and is never logged.

## Deploy

Replace `<DIR>` with the directory holding the current `relaylog.py`, and `demotest` with the service user if different. Nothing below deletes logs or queue data.

1. **Check prerequisites** on the Pi, and confirm the MES version (see [MES version requirement](#mes-version-requirement)):

   ```bash
   python3 --version            # 3.9 or newer
   python3 -c "import sqlite3, gpiozero, requests, zeroconf; print('ok')"
   timedatectl                  # "System clock synchronized: yes" expected
   ```

   Without a synchronized clock, timestamps may be wrong: counts can land in the wrong slot or be rejected as `HISTORICAL_DAY`. The Pi has no battery clock, so it needs a reachable NTP server (internet or a local one) after every boot.

2. **Find how the script is started** (to stop and restart it the same way; the auto-start entry itself is not changed):

   ```bash
   pgrep -af relaylog.py
   systemctl list-units --all | grep -i relay; crontab -l | grep -i relay
   grep -ril relaylog ~/.config/autostart ~/.config/lxsession /etc/xdg/autostart /etc/rc.local 2>/dev/null
   ```

3. **Back up** the current script and log (rotation eventually removes old rotated logs):

   ```bash
   STAMP=$(date +%Y%m%d-%H%M%S)
   cp -p <DIR>/relaylog.py <DIR>/relaylog.py.pre-queue-$STAMP
   cp -p /home/demotest/Desktop/relay_log.txt /home/demotest/Desktop/relay_log.pre-queue-$STAMP.txt
   ```

4. **Create the queue directory** (owned by the service user, private):

   ```bash
   sudo install -d -m 700 -o demotest -g demotest /var/lib/ikigai-mes
   ```

5. **Configure** the device credentials outside the source:

   ```bash
   sudo install -d -m 755 /etc/ikigai-mes
   sudo install -m 640 -o root -g demotest /dev/null /etc/ikigai-mes/relaylog.env
   sudoedit /etc/ikigai-mes/relaylog.env
   ```

   ```text
   # Device identity registered in the MES
   DEVICE_CODE=PI-LINE-01
   # Token from the MES admin
   DEVICE_TOKEN=<token>
   # Uncomment when more than one MES is on the LAN
   # MES_INSTANCE=mes-xxxxxxxxxxxx
   # Uncomment only to skip mDNS discovery
   # MES_URL=http://192.168.x.x:3000
   ```

   Keep every comment on its own line; never add `# ...` after a value. Then confirm the service user can read it:

   ```bash
   sudo -u demotest test -r /etc/ikigai-mes/relaylog.env && echo readable
   ```

6. **Stage** the new files next to (not over) the running script, from the PC:

   ```bash
   ssh demotest@<pi> mkdir -p ~/mes-queue-release
   scp relaylog.py pi_offline_queue.py pi_mes_delivery.py demotest@<pi>:~/mes-queue-release/
   scp -r tests demotest@<pi>:~/mes-queue-release/
   ```

7. **Test on the Pi** before switching:

   ```bash
   cd ~/mes-queue-release
   python3 -B -m unittest discover -s tests/pi      # expect: OK
   ```

   Stop the running counter the way step 2 showed and confirm `pgrep -af relaylog.py` prints nothing (two running copies can double count). Then run the new one by hand **as the service user, not with sudo** (a root run creates a root-owned queue the service user cannot open):

   ```bash
   python3 relaylog.py
   ```

   > **Warning: every manual test press creates a real production count** on the MES board it reaches, including presses made while the network is unplugged (they are delivered on reconnect). Test while the line is idle and record how many test presses were made so they can be accounted for, or point `MES_URL` at a non-production MES for the test.

   Expect `CLOCK …`, `QUEUE READY`, `Initial relay state`, then per press `EVENT SAVED` followed by `API SUCCESS`. No `CONFIG ERROR` and no demo-token warning. Unplug the network, press a few times (`API RETRY …`), reconnect and watch the backlog deliver. Stop with Ctrl+C.

8. **Install** (the backup from step 3 stays in place):

   ```bash
   cp ~/mes-queue-release/pi_offline_queue.py ~/mes-queue-release/pi_mes_delivery.py <DIR>/
   cp ~/mes-queue-release/relaylog.py <DIR>/relaylog.py
   ```

9. **Start** it with the existing auto-start mechanism (or reboot) and verify:

   ```bash
   pgrep -af relaylog.py                    # exactly one
   grep -E "CLOCK|QUEUE READY|CONFIG ERROR|CRITICAL|demo token" /home/demotest/Desktop/relay_log.txt | tail
   sudo -u demotest python3 <DIR>/pi_offline_queue.py status
   gpioinfo | grep -i GPIO17                # must show the line in use; "unused" = presses are not seen
   ```

   If the existing auto-start runs the script as root (for example a root `@reboot python3 …` crontab line), change it to run as the service user, or the queue becomes root-owned. The line used on the validated Pi is shown under [Field validation](#field-validation).

## Field validation

Validated on 2026-09-28 on the line Pi: Raspberry Pi 5 Model B Rev 1.1, Python 3.13.5, service user `demotest`, the three scripts in `/home/demotest/Desktop/`, relay contact on GPIO 17 (physical pin 11) to GND.

Auto-start as tested (root crontab). `flock -n` prevents a second copy (double counting), `runuser` keeps the queue owned by `demotest`, `cd` gives the GPIO library a writable working directory, and tracebacks go to `relaylog-stderr.log`:

```text
@reboot cd /home/demotest && /usr/bin/flock -n /run/lock/ikigai-relaylog.lock /usr/sbin/runuser -u demotest -- /usr/bin/python3 /home/demotest/Desktop/relaylog.py >/dev/null 2>>/home/demotest/relaylog-stderr.log
```

| Test | Result |
|---|---|
| Online press | MES Actual 15 → 16 |
| Offline recovery: MES stopped, one press, MES restored | Event saved to the queue while the MES was down, delivered after restore; MES Actual 16 → 17 |
| Queue afterwards | pending 0, acked 2, rejected 0 |

An earlier attempt recorded no presses: `main()` did not keep a reference to the GPIO `Button`, so it was garbage-collected right after `Initial relay state` was logged. Fixed in `relaylog.py`; `MainLifetimeTests` in `tests/pi/test_relaylog_config.py` guards against it.

Not covered by this validation: restart or reboot with events still pending, rejection codes (`HISTORICAL_DAY`, `LINE_MISMATCH`, `INVALID_INPUT`) from the live MES, storage failures, and a backlog crossing 06:00. The test button latches, so it counts once per two presses (only the closing press counts); a machine relay contact should close once per product.

## Review queue contents

Read-only; safe while the counter runs. **Run these as the queue owner (`sudo -u demotest …`) or as root (`sudo …`).** The queue directory is private (mode 0700), so any other user gets a misleading `No queue database` message. Running as root is safe; SQLite keeps its side files owned by the queue owner.

```bash
sudo -u demotest python3 <DIR>/pi_offline_queue.py status     # counts per status
sudo -u demotest python3 <DIR>/pi_offline_queue.py pending    # undelivered events
sudo -u demotest python3 <DIR>/pi_offline_queue.py rejected   # permanently rejected, kept for review
```

All three statuses are always shown, including zero counts. `pending` and `rejected` then list matching events oldest first, or say `(no pending events)` / `(no rejected events)`. Example of a fully drained queue:

```text
$ sudo -u demotest python3 <DIR>/pi_offline_queue.py pending
Queue: /var/lib/ikigai-mes/pending_events.db
  pending: 0
  acked: 42
  rejected: 1
  (no pending events)
```

A queued event is listed as one line:

```text
PI-LINE-01-3f2a…  qty=1  occurred=2026-09-28T08:15:02+08:00  clock_synced=True  attempts=2  http=None  code=TRANSPORT_CONNECTION  error=Connection error: …  updated=2026-09-28 08:16:40
```

`No queue database at <path>` (exit code 1) means the counter has not created the queue yet, or the command was not run as the queue owner or root. The commands never create or change the database.

These commands do not read `relaylog.env`. If `MES_QUEUE_DB` is customised, pass the path as the last argument.

## Rollback

**Drain the queue first.** The old script cannot send queued events. Any event still pending when the next **06:00 Asia/Manila** production-day boundary passes will be rejected as `HISTORICAL_DAY` if it is delivered later: it is kept on the Pi but never reaches the MES board. So, while the new script is still running and the MES is reachable, wait until `pending` is `0`, preferably well before 06:00:

```bash
watch -n 5 sudo -u demotest python3 <DIR>/pi_offline_queue.py status
```

1. Stop the counter (step 2 method) and confirm `pgrep -af relaylog.py` prints nothing.
2. Record anything still undelivered: `sudo -u demotest python3 <DIR>/pi_offline_queue.py pending`. These events stay safely in the queue; enter them in the MES manually if they cannot be delivered before 06:00.
3. Restore the previous script:

   ```bash
   cp -p <DIR>/relaylog.py.pre-queue-<STAMP> <DIR>/relaylog.py
   ```

4. Start it the usual way.

Do **not** delete `/var/lib/ikigai-mes/` or the `pi_*.py` files. Pending and acked rows are kept; nothing purges them while the old script runs. Redeploying later delivers any pending events with their original IDs (same production day only, see above); the MES treats anything already counted as a duplicate.

## If the queue is reported corrupt

The counter stops (exit code 3) so no count is recorded unsafely.

1. Copy the evidence: `mkdir -p ~/queue-corrupt-$STAMP && cp -p /var/lib/ikigai-mes/pending_events.db* ~/queue-corrupt-$STAMP/`
2. Optional salvage (needs the `sqlite3` CLI): `sqlite3 ~/queue-corrupt-$STAMP/pending_events.db ".recover" | sqlite3 ~/queue-corrupt-$STAMP/recovered.db`
3. To resume counting, move (not delete) the damaged files aside: `sudo mv /var/lib/ikigai-mes/pending_events.db /var/lib/ikigai-mes/pending_events.db.corrupt-$STAMP` (same for any `-wal` / `-shm`), then start the counter. A new empty queue is created.

## Running the tests elsewhere

No GPIO needed:

```bash
python3 -B -m unittest discover -s tests/pi -v
```

End-to-end against a running MES (installs `gpiozero requests zeroconf`; see the file header):

```bash
MES_TEST_URL=http://localhost:3000 python3 -B tests/pi/integration_relaylog_mes.py
```

The integration test posts real counts to the MES it targets. Use a dev instance.
