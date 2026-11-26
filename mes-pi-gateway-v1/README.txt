MES Raspberry Pi gateway package — mes-pi-gateway-v1
Created: 2026-11-26T01:30:20.8847763+08:00
Refreshed: 2026-11-26 (security: remove legacy demo token fallback)
Architecture: common scripts on every Pi; per-Pi config only via iMES Devices + relaylog.env
Includes: mDNS discovery, SQLite offline queue, 30s heartbeat, GPIO 17, root crontab flock/runuser
Does NOT include: Docker, systemd units, MQTT, real credentials, or filled env files

================================================================================
SOURCE REVISION
================================================================================
Git HEAD at package refresh: 6a92b9b8e112b97a0e3d3c4dd3b09f46dc8a2cdc
  Commit: security(pi): remove legacy demo token fallback
Packaged files are byte-copies of the workspace scripts (relaylog.py +
pi_offline_queue.py + pi_mes_delivery.py). DEVICE_TOKEN is required in
relaylog.env (or the environment); there is no built-in demo token.
relaylog.py must NOT be either of these rejected artifacts:
  REJECTED (pre-heartbeat Nov 25): 1B1FBD082036251618854BCB903141E42AB1E216FE166E67906AEEEB2B5F6864
  REJECTED (pre-security-fix):     66F4D198F8EB04C89B3464FACD1A1F538312F483FFAFDFB53A22D3C63572CF7F

Verify this folder:
  sha256sum -c SHA256SUMS.txt

================================================================================
PACKAGE CONTENTS
================================================================================
  relaylog.py              GPIO + mDNS + production-count + heartbeat
  pi_offline_queue.py      SQLite queue + read-only CLI
  pi_mes_delivery.py       Press capture + delivery worker
  SHA256SUMS.txt           Checksums for all packaged text files
  README.txt               This file
  env/relaylog.env.example Placeholders only (<SERVICE_USER>, <DEVICE_CODE>, …)

Install scripts to the same directory on the Pi (TEST used Desktop) so imports resolve:
  /home/<SERVICE_USER>/Desktop/

================================================================================
PLACEHOLDERS (substitute per site / per Pi)
================================================================================
  <SERVICE_USER>   Linux service user (TEST used demotest; production should standardize)
  <DEVICE_CODE>    Unique code from iMES Devices
  <DEVICE_TOKEN>   One-time plaintext token from iMES Devices (manual entry only)
  <MES_INSTANCE>   Optional identify instance string
  <DIR>            Directory holding the three .py files

================================================================================
CLIENT DECISIONS (required before production go-live)
================================================================================
  - Map six gateways onto Assembly Lines 1/2/3 (iMES line model unchanged; sharing not assumed)
  - Standardize <SERVICE_USER> and install paths on all six Pis
  - Canonical DEVICE_CODE names and whether to set MES_INSTANCE

================================================================================
0. PREREQUISITES (each Pi)
================================================================================
  getent passwd <SERVICE_USER> && getent group <SERVICE_USER>
  python3 --version            # 3.9+
  python3 -c "import sqlite3, gpiozero, requests, zeroconf; print(gpiozero.__version__, requests.__version__, zeroconf.__version__)"
  timedatectl                  # System clock synchronized: yes expected

================================================================================
1. DEVICE PROVISIONING (iMES — not in this package)
================================================================================
  Admin → Devices:
    1) Register device (deviceCode, name)
    2) Assign Assembly Line 1, 2, or 3
    3) Leave Active
    4) Copy one-time plaintext token
  Manually set DEVICE_CODE and DEVICE_TOKEN in that Pi's relaylog.env only.
  Never put real tokens in this package. Never reuse one token on two Pis.

================================================================================
2. NEW PI INSTALLATION
================================================================================
  A) Create dirs / permissions (service user must already exist):
       sudo install -d -m 755 /etc/ikigai-mes
       sudo install -m 640 -o root -g <SERVICE_USER> /dev/null /etc/ikigai-mes/relaylog.env
       sudoedit /etc/ikigai-mes/relaylog.env
         # DEVICE_CODE=<DEVICE_CODE>
         # DEVICE_TOKEN=<DEVICE_TOKEN>
         # optional: MES_INSTANCE=<MES_INSTANCE>
       sudo -u <SERVICE_USER> test -r /etc/ikigai-mes/relaylog.env && echo env_readable

       sudo install -d -m 700 -o <SERVICE_USER> -g <SERVICE_USER> /var/lib/ikigai-mes
       # Queue DB is created on first successful start if absent.
       # Do NOT delete pending_events.db / -wal / -shm if somehow already present.

  B) Copy the three .py files to <DIR>, then:
       cd <DIR> && sha256sum -c /path/to/mes-pi-gateway-v1/SHA256SUMS.txt
       # or verify the three scripts against the sums file after copying sums alongside

  C) Root crontab @reboot (once; do not duplicate). Preserve this arrangement:
       @reboot cd /home/<SERVICE_USER> && /usr/bin/flock -n /run/lock/ikigai-relaylog.lock /usr/sbin/runuser -u <SERVICE_USER> -- /usr/bin/python3 /home/<SERVICE_USER>/Desktop/relaylog.py >/dev/null 2>>/home/<SERVICE_USER>/relaylog-stderr.log

  D) Start with root privileges (same chain as crontab) — see section 5.

  E) Verify — see section 7.

================================================================================
3. EXISTING PI UPGRADE (preserve queue + env + token)
================================================================================
  Never overwrite relaylog.env. Never delete live WAL/SHM by hand.
  Never clear/ack/reject queue events as part of upgrade.

  A) Record queue status:
       sudo -u <SERVICE_USER> python3 <DIR>/pi_offline_queue.py status

  B) Verified SQLite backup (live DB untouched):
       STAMP=$(date +%Y%m%d-%H%M%S)
       QDIR=/var/lib/ikigai-mes
       LIVE=$QDIR/pending_events.db
       BAK_DIR=$QDIR/upgrade-backup-$STAMP
       BAK_DB=$BAK_DIR/pending_events.db
       sudo -u <SERVICE_USER> mkdir -p "$BAK_DIR"
       export LIVE BAK_DB
       sudo -u <SERVICE_USER> -E python3 - <<'PY'
import os, sqlite3
live, bak = os.environ["LIVE"], os.environ["BAK_DB"]
src = sqlite3.connect(live)
dst = sqlite3.connect(bak)
with dst:
    src.backup(dst)
dst.close(); src.close()
row = sqlite3.connect(bak).execute("PRAGMA integrity_check").fetchone()
print("integrity=", row[0])
assert row[0] == "ok"
print("backup_ok", bak)
PY
       # Rollback location for DB contents (only if a later incident requires it):
       #   $BAK_DIR/pending_events.db

  C) Backup scripts:
       cd <DIR>
       cp -a relaylog.py relaylog.py.bak-$STAMP
       cp -a pi_offline_queue.py pi_offline_queue.py.bak-$STAMP
       cp -a pi_mes_delivery.py pi_mes_delivery.py.bak-$STAMP

  D) Stage new scripts; verify SHA-256 against this package SHA256SUMS.txt

  E) Safe stop (section 4) until Python relaylog is gone and parents cleared/inspected

  F) Replace ONLY the three .py files. Preserve env, pending_events.db, -wal, -shm, crontab.

  G) Safe start (section 5). Verify (section 7). Compare queue status to pre-upgrade snapshot.

================================================================================
4. SAFE PROCESS STOP (precise PID — no broad pkill)
================================================================================
  TEST lesson: killing the launcher shell does NOT reliably stop flock/runuser/Python.
  Do NOT use PID ranges. Do NOT use SIGKILL as the normal path.
  Do NOT kill the shell running these commands. Do NOT kill unrelated python3.

  SCRIPT="/home/<SERVICE_USER>/Desktop/relaylog.py"
  PY="/usr/bin/python3"

  pgrep -af -- "$SCRIPT"
  ps -eo pid,user,args | awk -v s="$SCRIPT" -v py="$PY" 'index($0,s) && index($0,py) { print }'

  # Choose the python3 + full script path PID. Verify with:
  PID=<verified_python_relaylog_pid>
  ps -fp "$PID"
  # Confirm: owner is <SERVICE_USER>; CMD contains $PY and $SCRIPT; not your bash/ssh.

  kill -TERM "$PID"
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if ! ps -p "$PID" >/dev/null 2>&1; then break; fi
    sleep 1
  done
  ps -p "$PID" >/dev/null 2>&1 && { echo "STOP: still running — escalate; do not SIGKILL"; exit 1; }

  # Allow flock/runuser to exit naturally
  pgrep -af -- "$SCRIPT" || echo "NO_SCRIPT_PROCS"
  pgrep -af 'ikigai-relaylog' || echo "NO_FLOCK_LOCK_PROCS"

  # If a parent remains: inspect BEFORE any signal
  #   pstree -sp <pid> ; ps -fp <pid>
  # Only if clearly the ikigai-relaylog flock/runuser waiter with no child python:
  #   kill -TERM <that_single_pid>
  # If unclear: STOP and escalate.

================================================================================
5. SAFE START (requires root / sudo)
================================================================================
  SCRIPT="/home/<SERVICE_USER>/Desktop/relaylog.py"
  pgrep -af -- "$SCRIPT" && { echo "REFUSE: still running"; exit 1; }

  sudo /usr/bin/flock -n /run/lock/ikigai-relaylog.lock \
    /usr/sbin/runuser -u <SERVICE_USER> -- /usr/bin/python3 "$SCRIPT" \
    >/dev/null 2>>/home/<SERVICE_USER>/relaylog-stderr.log &

  sleep 2
  ps -eo pid,user,args | awk -v s="$SCRIPT" 'index($0,s) && /python3/ { print }'
  # Expect exactly one python3 … relaylog.py owned by <SERVICE_USER>

  Preserve root crontab @reboot; do not replace it with a user-only start.

================================================================================
6. SCRIPT ROLLBACK
================================================================================
  1) Safe stop (section 4)
  2) cp -a relaylog.py.bak-<STAMP> relaylog.py
     (restore the other two .bak files if they were replaced)
  3) Confirm script SHA matches pre-upgrade backup
  4) Safe start (section 5)
  5) Confirm Devices presence + queue status; do not rewrite env or live DB

================================================================================
7. VERIFICATION
================================================================================
  Process: exactly one python3 with full relaylog.py path; owner <SERVICE_USER>
  Discovery: MES READY / expected LAN MES (mDNS); optional identify instance
  Heartbeat (PRIMARY): iMES Devices → Online within 90s; Last Seen advances after ~30s+ refresh
            Do NOT require a success heartbeat log line (implementation logs failures more than success)
  Auth: no repeated UNAUTHORIZED in relay_log.txt
  FD: no "Too many open files"
  Queue: sudo -u <SERVICE_USER> python3 <DIR>/pi_offline_queue.py status|pending|rejected
  Production (optional, idle line): one press → Actual on assigned Assembly Line
  Recovery: restart MES → rediscovery; Devices returns Online

================================================================================
8. WHAT NEVER TO DO
================================================================================
  - Do not clear, resend, acknowledge, or reject queue events during deploy
  - Do not overwrite relaylog.env on upgrade
  - Do not run relaylog.py as root (queue ownership breaks)
  - Do not introduce Docker, systemd services, or MQTT in place of this arrangement
  - Do not modify iMES line model as part of packaging
  - Do not press the production button during pure script-upgrade verification unless intended

================================================================================
SUPPORT
================================================================================
  Docs in MES repo: apps/local/docs/RPI_OFFLINE_QUEUE.md , RPI_INTEGRATION.md
