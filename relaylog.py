from gpiozero import Button
from signal import pause
from time import sleep
from threading import Event, Thread, current_thread
from logging.handlers import RotatingFileHandler
import atexit
import ipaddress
import logging
import os
import subprocess
import sys
import requests
from zeroconf import Zeroconf, ServiceBrowser, ServiceListener

from pi_offline_queue import (
    DEFAULT_DB_PATH,
    OfflineQueue,
    QueueCorruptError,
    QueueStorageError,
)
from pi_mes_delivery import (
    ClockSyncProbe,
    DeliveryWorker,
    HttpResponse,
    PressRecorder,
    TransportError,
    describe_clock_sync,
    handle_press,
)

# --------------------------
# CONFIGURATION
# --------------------------
# Values come from the environment, then from an optional env file
# (MES_ENV_FILE, default /etc/ikigai-mes/relaylog.env, KEY=VALUE lines,
# comments only on their own lines).
# DEVICE_TOKEN must be set explicitly (env or env file); there is no built-in
# demo token. An env file that exists but cannot be read or parsed, an
# explicitly configured MES_ENV_FILE that is missing, or a missing/empty
# DEVICE_TOKEN stops the script before queue or GPIO start.

DEFAULT_ENV_FILE = "/etc/ikigai-mes/relaylog.env"
_EXPLICIT_ENV_FILE = os.environ.get("MES_ENV_FILE", "").strip()
ENV_FILE = _EXPLICIT_ENV_FILE or DEFAULT_ENV_FILE
ENV_FILE_EXPLICIT = bool(_EXPLICIT_ENV_FILE)


class ConfigError(Exception):
    """Configuration unusable. Messages never contain configuration values."""


def load_env_file(path, required=False):
    try:
        with open(path, encoding="utf-8") as file:
            lines = file.read().splitlines()
    except FileNotFoundError:
        if required:
            raise ConfigError(
                f"Environment file {path} (set by MES_ENV_FILE) does not exist"
            )
        return {}
    except UnicodeDecodeError:
        raise ConfigError(f"Environment file {path} is not valid UTF-8 text")
    except OSError as error:
        reason = error.strerror or type(error).__name__
        raise ConfigError(f"Cannot read environment file {path}: {reason}")

    values = {}
    for number, raw in enumerate(lines, 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            raise ConfigError(f"{path} line {number}: expected KEY=VALUE")
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if not key:
            raise ConfigError(f"{path} line {number}: missing key before '='")
        if any(value[i] == "#" and value[i - 1].isspace() for i in range(1, len(value))):
            raise ConfigError(
                f"{path} line {number} ({key}): inline comments after a value "
                f"are not supported; put comments on their own line"
            )
        values[key] = value.strip('"').strip("'")
    return values


try:
    _FILE_ENV = load_env_file(ENV_FILE, required=ENV_FILE_EXPLICIT)
    CONFIG_ERROR = None
except ConfigError as error:
    _FILE_ENV = {}
    CONFIG_ERROR = str(error)


def config(name, default=""):
    value = os.environ.get(name)
    if value is None:
        value = _FILE_ENV.get(name, default)
    return value.strip()


# --------------------------
# GPIO CONFIGURATION
# --------------------------

RELAY_PIN = 17

# --------------------------
# MES API CONFIGURATION
# --------------------------

MES_URL = config("MES_URL").rstrip("/")
MES_INSTANCE = config("MES_INSTANCE")
DEVICE_CODE = config("DEVICE_CODE", "PI-LINE-01") or "PI-LINE-01"
DEVICE_TOKEN = config("DEVICE_TOKEN")

API_PATH = "/api/devices/production-count"
HEARTBEAT_PATH = "/api/devices/heartbeat"
IDENTIFY_PATH = "/api/devices/identify"
HEARTBEAT_INTERVAL_S = 30

SERVICE_TYPE = "_ikigai-mes._tcp.local."

mes_url = None
_heartbeat_stop = Event()
_heartbeat_thread = None

# --------------------------
# QUEUE + LOG CONFIGURATION
# --------------------------

QUEUE_DB = config("MES_QUEUE_DB", DEFAULT_DB_PATH) or DEFAULT_DB_PATH
LOG_FILE = config("MES_LOG_FILE", "/home/demotest/Desktop/relay_log.txt")
LOG_MAX_BYTES = 5 * 1024 * 1024
LOG_BACKUP_COUNT = 5

logger = logging.getLogger("relaylog")


# --------------------------
# LOCAL LOGGING
# --------------------------

def setup_logging():
    logger.setLevel(logging.INFO)
    logger.propagate = False
    formatter = logging.Formatter(
        "%(asctime)s - %(levelname)s - %(message)s", "%Y-%m-%d %H:%M:%S"
    )

    console = logging.StreamHandler(sys.stdout)
    console.setFormatter(formatter)
    logger.addHandler(console)

    try:
        file_handler = RotatingFileHandler(
            LOG_FILE,
            maxBytes=LOG_MAX_BYTES,
            backupCount=LOG_BACKUP_COUNT,
            encoding="utf-8",
        )
        file_handler.setFormatter(formatter)
        logger.addHandler(file_handler)
    except OSError as error:
        logger.error(f"LOG FILE UNAVAILABLE - {LOG_FILE}: {error}; stdout only")


def write_log(message, level="INFO"):
    try:
        logger.log(getattr(logging, level, logging.INFO), message)
    except Exception:
        pass


def delivery_log(level, message):
    write_log(message, level)


# --------------------------
# MES DISCOVERY
# --------------------------

class MESListener(ServiceListener):

    def __init__(self):
        self.services = []

    def add_service(self, zeroconf, service_type, name):
        info = zeroconf.get_service_info(service_type, name)

        if not info:
            return

        properties = {
            key.decode(errors="replace"): (
                value.decode(errors="replace") if value is not None else ""
            )
            for key, value in info.properties.items()
        }

        if properties.get("product") != "ikigai-mes":
            return

        self.services.append({
            "instance": properties.get("instance", ""),
            "addresses": info.parsed_addresses(),
            "port": info.port
        })

    def update_service(self, zeroconf, service_type, name):
        pass

    def remove_service(self, zeroconf, service_type, name):
        pass


def _read_local_ipv4_networks():
    """Global IPv4 networks from `ip`, with each interface's real prefix.

    None means the prefix could not be read. An empty list means the command
    succeeded and no global IPv4 address is configured.
    """
    try:
        output = subprocess.check_output(
            ["ip", "-4", "-o", "addr", "show", "scope", "global"],
            text=True,
            timeout=2,
        )
    except (OSError, subprocess.SubprocessError):
        return None

    networks = []
    for line in output.splitlines():
        parts = line.split()
        if "inet" not in parts:
            continue
        cidr = parts[parts.index("inet") + 1]
        if "/" not in cidr:
            return None
        try:
            networks.append(ipaddress.ip_network(cidr, strict=False))
        except ValueError:
            return None
    return networks


def local_ipv4_networks():
    return _read_local_ipv4_networks()


def network_signature(networks):
    if networks is None:
        return None
    return tuple(sorted(str(network) for network in networks))


_last_network_signature = None
_network_signature_seen = False


def choose_service_address(addresses, networks):
    """First advertised IPv4 that sits in a current local interface network."""
    if not networks:
        return None
    for address in addresses:
        try:
            ip = ipaddress.ip_address(address)
        except ValueError:
            continue
        if ip.version != 4:
            continue
        if any(ip in network for network in networks):
            return str(ip)
    return None


def clear_cached_mes_url(reason):
    """Drop the discovered URL. A configured MES_URL and the queue stay."""
    global mes_url
    if MES_URL or not mes_url:
        return False
    write_log(f"MES CACHE CLEARED - {reason}")
    mes_url = None
    return True


def identity_matches(url, announce=True):
    try:
        response = requests.get(
            f"{url}{IDENTIFY_PATH}",
            timeout=5,
        )
        response.raise_for_status()
        identity = response.json()
    except requests.exceptions.Timeout:
        write_log("MES IDENTITY FAILED - timed out")
        return False
    except (requests.RequestException, ValueError) as error:
        write_log(f"MES IDENTITY FAILED - {error}")
        return False

    if identity.get("product") != "ikigai-mes":
        write_log("MES IDENTITY FAILED - Invalid product")
        return False

    if MES_INSTANCE and identity.get("instance") != MES_INSTANCE:
        write_log("MES IDENTITY FAILED - Instance mismatch")
        return False

    if announce:
        write_log(f"MES IDENTITY VERIFIED - {identity.get('instance')}")
    return True


def validate_cached_identity():
    """Re-check the cached URL. Failure clears it when MES_URL is unset."""
    if MES_URL or not mes_url:
        return True
    if identity_matches(mes_url, announce=False):
        return True
    clear_cached_mes_url("identity check failed")
    return False


def note_local_networks():
    """Clear a discovered URL when the Pi's interface address or prefix changes."""
    global _last_network_signature, _network_signature_seen
    signature = network_signature(local_ipv4_networks())
    if signature is None:
        return
    if _network_signature_seen and signature != _last_network_signature:
        clear_cached_mes_url("local network changed")
    _last_network_signature = signature
    _network_signature_seen = True


def discover_mes():

    write_log("MES DISCOVERY - Searching...")

    zeroconf = Zeroconf()
    listener = MESListener()
    browser = None

    try:
        browser = ServiceBrowser(
            zeroconf,
            SERVICE_TYPE,
            listener
        )

        sleep(3)
    finally:
        # Always close Zeroconf, even if cancel() raises (FD leak risk otherwise).
        try:
            if browser is not None:
                browser.cancel()
        except Exception as err:
            write_log(f"MES DISCOVERY - browser cancel warning: {err}")
        try:
            zeroconf.close()
        except Exception as err:
            write_log(f"MES DISCOVERY - zeroconf close warning: {err}")

    if not listener.services:
        write_log("MES DISCOVERY FAILED - No MES found")
        return None

    if MES_INSTANCE:
        listener.services = [
            service for service in listener.services
            if service["instance"] == MES_INSTANCE
        ]

    if len(listener.services) != 1:
        write_log(
            f"MES DISCOVERY FAILED - "
            f"{len(listener.services)} valid MES instance(s) found"
        )
        return None

    service = listener.services[0]
    networks = local_ipv4_networks()
    if networks is None:
        write_log("MES DISCOVERY FAILED - Local subnet prefix is unavailable")
        return None

    address = choose_service_address(service["addresses"], networks)

    if not address:
        write_log("MES DISCOVERY FAILED - No address in a local subnet")
        return None

    url = f"http://{address}:{service['port']}"

    write_log(f"MES DISCOVERY - Selected {url}")

    if not identity_matches(url):
        return None

    return url


def mes_discovery_worker():

    global mes_url

    while True:

        try:
            if MES_URL:
                mes_url = MES_URL

            else:
                note_local_networks()
                if mes_url:
                    validate_cached_identity()
                if not mes_url:
                    discovered_url = discover_mes()

                    if discovered_url:
                        mes_url = discovered_url
                        write_log("MES READY")

        except Exception as error:
            write_log(f"MES DISCOVERY ERROR - {error!r}", "ERROR")

        sleep(5)


def current_mes_url():
    return MES_URL or mes_url


# --------------------------
# MES API FUNCTION
# --------------------------
# One HTTP attempt per call. Retries, backoff and the ack/reject decision
# live in pi_mes_delivery.DeliveryWorker; the event ID and timestamp come
# from the queue, so every retry resends the original values.

def post_production_count(base_url, payload):

    headers = {
        "Content-Type": "application/json"
    }

    if DEVICE_TOKEN:
        headers["Authorization"] = f"Bearer {DEVICE_TOKEN}"

    try:
        response = requests.post(
            f"{base_url}{API_PATH}",
            json=payload,
            headers=headers,
            timeout=5
        )

    except requests.exceptions.Timeout as error:
        clear_cached_mes_url("request timed out")
        raise TransportError("timeout", "Request timed out") from error

    except requests.exceptions.ConnectionError as error:
        clear_cached_mes_url("connection failed")
        raise TransportError("connection", f"Connection error: {error}") from error

    except requests.exceptions.RequestException as error:
        raise TransportError("request", f"Request error: {error}") from error

    try:
        body = response.json()
    except ValueError:
        body = None

    return HttpResponse(response.status_code, body if isinstance(body, dict) else None)


def post_heartbeat(base_url):
    """POST presence-only heartbeat. Never touches the offline queue."""

    headers = {
        "Content-Type": "application/json",
    }
    if DEVICE_TOKEN:
        headers["Authorization"] = f"Bearer {DEVICE_TOKEN}"

    payload = {"deviceCode": DEVICE_CODE}

    try:
        response = requests.post(
            f"{base_url}{HEARTBEAT_PATH}",
            json=payload,
            headers=headers,
            timeout=5,
        )
    except requests.exceptions.Timeout as error:
        clear_cached_mes_url("heartbeat timed out")
        raise TransportError("timeout", "Heartbeat timed out") from error
    except requests.exceptions.ConnectionError as error:
        clear_cached_mes_url("heartbeat connection failed")
        raise TransportError(
            "connection", f"Heartbeat connection error: {error}"
        ) from error
    except requests.exceptions.RequestException as error:
        raise TransportError(
            "request", f"Heartbeat request error: {error}"
        ) from error

    try:
        body = response.json()
    except ValueError:
        body = None

    return HttpResponse(response.status_code, body if isinstance(body, dict) else None)


def heartbeat_tick(post=post_heartbeat):
    """
    One heartbeat attempt using the current discovered URL.
    Skips when MES is unavailable. Does not touch the production queue.
    """
    base_url = current_mes_url()
    if not base_url:
        return False

    # Rediscovered URLs must still pass identity; configured MES_URL is trusted.
    if not MES_URL:
        if not validate_cached_identity():
            return False
        base_url = current_mes_url()
        if not base_url:
            return False

    try:
        response = post(base_url)
    except TransportError as error:
        write_log(f"MES HEARTBEAT TRANSPORT - {error}", "WARNING")
        return False
    except Exception as error:
        write_log(f"MES HEARTBEAT ERROR - {error!r}", "ERROR")
        return False

    if response.status >= 400:
        write_log(
            f"MES HEARTBEAT REJECTED - HTTP {response.status}",
            "WARNING",
        )
        return False

    return True


def heartbeat_worker(
    stop_event=None,
    interval_s=None,
    post=post_heartbeat,
):
    """Daemon loop: heartbeat every interval while MES is known."""
    stop = stop_event if stop_event is not None else _heartbeat_stop
    interval = HEARTBEAT_INTERVAL_S if interval_s is None else interval_s
    while not stop.wait(interval):
        try:
            heartbeat_tick(post=post)
        except Exception as error:
            write_log(f"MES HEARTBEAT WORKER ERROR - {error!r}", "ERROR")


def start_heartbeat(post=post_heartbeat, interval_s=None):
    """Start the independent heartbeat daemon. Idempotent."""
    global _heartbeat_thread
    if _heartbeat_thread is not None and _heartbeat_thread.is_alive():
        return _heartbeat_thread
    _heartbeat_stop.clear()
    thread = Thread(
        target=heartbeat_worker,
        name="mes-heartbeat",
        kwargs={"post": post, "interval_s": interval_s},
        daemon=True,
    )
    thread.start()
    _heartbeat_thread = thread
    atexit.register(stop_heartbeat)
    return thread


def stop_heartbeat():
    """Signal the heartbeat worker to exit and wait briefly."""
    global _heartbeat_thread
    _heartbeat_stop.set()
    thread = _heartbeat_thread
    if thread is not None and thread.is_alive() and thread is not current_thread():
        thread.join(timeout=2)
    _heartbeat_thread = None


# --------------------------
# RUNTIME
# --------------------------

class Runtime:

    def __init__(self, queue, relay, recorder, worker, clock_probe, heartbeat=None):
        self.queue = queue
        self.relay = relay
        self.recorder = recorder
        self.worker = worker
        self.clock_probe = clock_probe
        self.heartbeat = heartbeat


def start_runtime(
    queue,
    post=post_production_count,
    start_discovery=True,
    start_heartbeat_task=True,
    heartbeat_post=post_heartbeat,
):
    """Wire queue, sender, discovery, heartbeat and GPIO. The queue must be initialized."""

    if CONFIG_ERROR:
        raise ConfigError(CONFIG_ERROR)

    clock_probe = ClockSyncProbe()
    level, message = describe_clock_sync(clock_probe.refresh())
    write_log(message, level)

    recorder = PressRecorder(queue, DEVICE_CODE, clock_probe=clock_probe)

    worker = DeliveryWorker(
        queue,
        post,
        current_mes_url,
        log=delivery_log,
        recorder=recorder,
        clock_probe=clock_probe,
    )

    resumed = queue.reset_schedule()
    counts = queue.counts()
    write_log(
        f"QUEUE READY - {QUEUE_DB}: {counts['pending']} pending "
        f"(resuming {resumed}), {counts['rejected']} rejected, "
        f"{counts['acked']} acked"
    )
    if counts["rejected"]:
        write_log(
            f"QUEUE - {counts['rejected']} rejected event(s) kept for review: "
            f"python3 pi_offline_queue.py rejected {QUEUE_DB}",
            "WARNING",
        )

    worker.start()

    if start_discovery:
        Thread(
            target=mes_discovery_worker,
            name="mes-discovery",
            daemon=True
        ).start()

    heartbeat = None
    if start_heartbeat_task:
        heartbeat = start_heartbeat(post=heartbeat_post)

    # --------------------------
    # RELAY EVENTS
    # --------------------------
    # Demo assumption: Relay ON means one finished product.
    # The event is committed to the queue before anything else happens.

    def relay_on():
        handle_press(recorder, worker.wake, delivery_log, 1)
        write_log("Relay is ON")

    def relay_off():
        write_log("Relay is OFF")

    relay = Button(RELAY_PIN, pull_up=True, bounce_time=0.1)
    relay.when_pressed = relay_on
    relay.when_released = relay_off

    if relay.is_pressed:
        write_log("Initial relay state: ON")
    else:
        write_log("Initial relay state: OFF")

    return Runtime(queue, relay, recorder, worker, clock_probe, heartbeat=heartbeat)


def main():

    setup_logging()

    if CONFIG_ERROR:
        write_log(f"CONFIG ERROR - {CONFIG_ERROR}", "CRITICAL")
        write_log(
            "STOPPING - fix the environment file (readable by this user, "
            "KEY=VALUE lines) and restart.",
            "CRITICAL",
        )
        sys.exit(4)

    if not DEVICE_TOKEN:
        write_log(
            "CONFIG ERROR - DEVICE_TOKEN is missing or empty. Set a "
            f"provisioned device token in {ENV_FILE} or the environment.",
            "CRITICAL",
        )
        write_log(
            "STOPPING - every Pi requires its own DEVICE_TOKEN; refusing to "
            "start without credentials.",
            "CRITICAL",
        )
        sys.exit(4)

    queue = OfflineQueue(QUEUE_DB)

    try:
        for warning in queue.initialize():
            write_log(f"QUEUE WARNING - {warning}", "WARNING")

    except QueueCorruptError as error:
        write_log(f"QUEUE CORRUPT - {error}", "CRITICAL")
        write_log("STOPPING - counts cannot be recorded safely", "CRITICAL")
        sys.exit(3)

    except QueueStorageError as error:
        write_log(f"QUEUE STORAGE ERROR - {error}", "CRITICAL")
        write_log("STOPPING - counts cannot be recorded safely", "CRITICAL")
        sys.exit(2)

    # gpiozero holds pin callbacks through weak references: if nothing keeps
    # the Button in runtime alive, it is garbage-collected and presses are lost.
    runtime = start_runtime(queue)

    write_log("Monitoring relay and MES API...")

    try:
        # Keep program running
        pause()
    finally:
        stop_heartbeat()


if __name__ == "__main__":
    main()
