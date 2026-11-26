"""relaylog.py configuration, GPIO wiring, HTTP call and discovery (stubbed).

Each case runs relaylog in a fresh subprocess because configuration is read at
import time. Run: python -B -m unittest discover -s tests/pi -v
"""

import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest

TESTS_DIR = os.path.abspath(os.path.dirname(__file__))
ROOT = os.path.abspath(os.path.join(TESTS_DIR, "..", ".."))
DEFAULT_ENV_FILE = "/etc/ikigai-mes/relaylog.env"
# Former hardcoded demo token — must never appear in logs after removal.
FORMER_DEMO_TOKEN = "pi-demo-token-change-me"

PRELUDE = textwrap.dedent(
    f"""
    import json, os, sys, time, signal
    # Windows hosts lack signal.pause (Pi/Linux only); stub before importing relaylog.
    if not hasattr(signal, "pause"):
        signal.pause = lambda: None
    sys.path.insert(0, {ROOT!r})
    sys.path.insert(0, {TESTS_DIR!r})
    import relaylog_stubs
    relaylog_stubs.install(real_gpiozero=os.environ.get("STUB_REAL_GPIOZERO") == "1")
    import relaylog
    def emit(**values):
        print("RESULT " + json.dumps(values), flush=True)
    """
)

CONFIG_SNAPSHOT = textwrap.dedent(
    """
    emit(
        config_error=relaylog.CONFIG_ERROR,
        device_code=relaylog.DEVICE_CODE,
        mes_instance=relaylog.MES_INSTANCE,
        mes_url=relaylog.MES_URL,
        token=relaylog.DEVICE_TOKEN,
    )
    """
)


def is_root():
    return hasattr(os, "geteuid") and os.geteuid() == 0


class RelaylogTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="relaylog-cfg-")
        self.env = {
            key: value
            for key, value in os.environ.items()
            if key not in {
                "DEVICE_TOKEN", "DEVICE_CODE", "MES_URL", "MES_INSTANCE",
                "MES_ENV_FILE", "MES_QUEUE_DB", "MES_LOG_FILE",
            }
            and not key.startswith("STUB_")
        }
        self.queue_db = os.path.join(self.tmp, "queue", "pending_events.db")
        self.log_file = os.path.join(self.tmp, "relay_log.txt")
        self.env["MES_QUEUE_DB"] = self.queue_db
        self.env["MES_LOG_FILE"] = self.log_file

    def tearDown(self):
        for root, dirs, files in os.walk(self.tmp):
            for name in dirs + files:
                try:
                    os.chmod(os.path.join(root, name), 0o700)
                except OSError:
                    pass
        shutil.rmtree(self.tmp, ignore_errors=True)

    def env_file(self, content, name="relaylog.env"):
        path = os.path.join(self.tmp, name)
        with open(path, "wb") as file:
            file.write(content if isinstance(content, bytes) else content.encode())
        self.env["MES_ENV_FILE"] = path
        return path

    def run_relaylog(self, code, **extra_env):
        env = dict(self.env, **extra_env)
        proc = subprocess.run(
            [sys.executable, "-B", "-c", PRELUDE + textwrap.dedent(code)],
            cwd=ROOT,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        result = None
        for line in proc.stdout.splitlines():
            if line.startswith("RESULT "):
                result = json.loads(line[len("RESULT "):])
        return proc, result

    def config(self, **extra_env):
        proc, result = self.run_relaylog(CONFIG_SNAPSHOT, **extra_env)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        return result

    def read_log(self):
        if not os.path.exists(self.log_file):
            return ""
        with open(self.log_file, encoding="utf-8") as file:
            return file.read()


class EnvFileTests(RelaylogTestCase):
    def test_valid_file_with_comment_lines(self):
        self.env_file(
            "# Pi counter settings\n"
            "\n"
            "DEVICE_CODE=PI-LINE-02\n"
            "# token from the MES admin\n"
            'DEVICE_TOKEN="tok-123"\n'
            "MES_INSTANCE=mes-abc\n"
        )
        config = self.config()
        self.assertIsNone(config["config_error"])
        self.assertEqual(config["device_code"], "PI-LINE-02")
        self.assertEqual(config["mes_instance"], "mes-abc")
        self.assertEqual(config["token"], "tok-123")

    def test_environment_overrides_file(self):
        self.env_file("DEVICE_TOKEN=from-file\nDEVICE_CODE=PI-FILE\n")
        config = self.config(DEVICE_TOKEN="from-env")
        self.assertEqual(config["token"], "from-env")
        self.assertEqual(config["device_code"], "PI-FILE")

    def test_hash_inside_value_is_allowed(self):
        self.env_file("DEVICE_TOKEN=abc#def\n")
        config = self.config()
        self.assertIsNone(config["config_error"])
        self.assertEqual(config["token"], "abc#def")

    @unittest.skipIf(os.path.exists(DEFAULT_ENV_FILE), "default env file present on this host")
    def test_absent_default_file_leaves_token_empty(self):
        config = self.config()
        self.assertIsNone(config["config_error"])
        self.assertEqual(config["device_code"], "PI-LINE-01")
        self.assertEqual(config["token"], "")

    def assert_refused(self, config, *fragments):
        self.assertIsNotNone(config["config_error"])
        for fragment in fragments:
            self.assertIn(fragment, config["config_error"])
        self.assertEqual(config["token"], "")

    def test_missing_explicit_file_does_not_invent_credentials(self):
        self.env["MES_ENV_FILE"] = os.path.join(self.tmp, "typo.env")
        self.assert_refused(self.config(), "does not exist")

    def test_unreadable_file_path_does_not_invent_credentials(self):
        path = os.path.join(self.tmp, "is-a-directory.env")
        os.makedirs(path)
        self.env["MES_ENV_FILE"] = path
        self.assert_refused(self.config(), "Cannot read environment file")

    @unittest.skipUnless(os.name == "posix" and not is_root(), "needs a non-root POSIX user")
    def test_permission_denied_does_not_invent_credentials(self):
        path = self.env_file("DEVICE_TOKEN=secret-in-file\n")
        os.chmod(path, 0o000)
        config = self.config()
        self.assert_refused(config, "Cannot read environment file", "Permission denied")
        self.assertNotIn("secret-in-file", json.dumps(config))

    def test_inline_comment_is_refused_without_revealing_values(self):
        self.env_file(
            "DEVICE_TOKEN=supersecret-xyz\n"
            "MES_INSTANCE=mes-abc     # when more than one MES\n"
        )
        config = self.config()
        self.assert_refused(config, "line 2 (MES_INSTANCE)", "inline comments")
        self.assertNotIn("supersecret-xyz", config["config_error"])
        self.assertNotIn("mes-abc", config["config_error"])

    def test_line_without_equals_is_refused(self):
        self.env_file("DEVICE_TOKEN supersecret-xyz\n")
        config = self.config()
        self.assert_refused(config, "line 1", "KEY=VALUE")
        self.assertNotIn("supersecret-xyz", config["config_error"])

    def test_invalid_utf8_is_refused(self):
        self.env_file(b"DEVICE_TOKEN=\xff\xfe\n")
        self.assert_refused(self.config(), "not valid UTF-8")


class StartupRefusalTests(RelaylogTestCase):
    def test_main_exits_before_queue_or_gpio_and_never_logs_token(self):
        self.env_file(
            "DEVICE_TOKEN=supersecret-xyz\n"
            "MES_URL=http://192.168.1.10:3000   # manual override\n"
        )
        proc, _ = self.run_relaylog("relaylog.main()", STUB_GPIO_FORBIDDEN="1")
        output = proc.stdout + proc.stderr + self.read_log()
        self.assertEqual(proc.returncode, 4, output)
        self.assertIn("CONFIG ERROR", output)
        self.assertIn("fix the environment file", output)
        self.assertNotIn("supersecret-xyz", output)
        self.assertNotIn(FORMER_DEMO_TOKEN, output)
        self.assertNotIn("GPIO must not be touched", output)
        self.assertFalse(os.path.exists(self.queue_db))
        self.assertIn("CRITICAL", self.read_log())

    def assert_token_startup_refused(self, proc, *forbidden_secrets):
        output = proc.stdout + proc.stderr + self.read_log()
        self.assertEqual(proc.returncode, 4, output)
        self.assertIn("CONFIG ERROR", output)
        self.assertIn("DEVICE_TOKEN", output)
        self.assertIn("STOPPING", output)
        self.assertNotIn("GPIO must not be touched", output)
        self.assertFalse(os.path.exists(self.queue_db))
        self.assertIn("CRITICAL", self.read_log())
        self.assertNotIn(FORMER_DEMO_TOKEN, output)
        for secret in forbidden_secrets:
            self.assertNotIn(secret, output)

    @unittest.skipIf(os.path.exists(DEFAULT_ENV_FILE), "default env file present on this host")
    def test_main_exits_when_device_token_missing_no_env_file(self):
        proc, _ = self.run_relaylog("relaylog.main()", STUB_GPIO_FORBIDDEN="1")
        self.assert_token_startup_refused(proc)

    def test_main_exits_when_device_token_missing_from_env_file(self):
        self.env_file("DEVICE_CODE=PI-LINE-01\nMES_URL=http://mes.test:3000\n")
        proc, _ = self.run_relaylog("relaylog.main()", STUB_GPIO_FORBIDDEN="1")
        self.assert_token_startup_refused(proc)

    def test_main_exits_when_device_token_empty(self):
        self.env_file("DEVICE_CODE=PI-LINE-01\nDEVICE_TOKEN=\n")
        proc, _ = self.run_relaylog("relaylog.main()", STUB_GPIO_FORBIDDEN="1")
        self.assert_token_startup_refused(proc)

    def test_main_exits_when_device_token_whitespace_only(self):
        self.env_file('DEVICE_TOKEN="   "\n')
        proc, _ = self.run_relaylog("relaylog.main()", STUB_GPIO_FORBIDDEN="1")
        self.assert_token_startup_refused(proc)

    def test_start_runtime_refuses_on_config_error(self):
        self.env["MES_ENV_FILE"] = os.path.join(self.tmp, "missing.env")
        proc, result = self.run_relaylog(
            """
            try:
                relaylog.start_runtime(None, start_discovery=False)
                emit(raised=None)
            except relaylog.ConfigError as error:
                emit(raised=type(error).__name__)
            """,
            STUB_GPIO_FORBIDDEN="1",
        )
        self.assertEqual(result, {"raised": "ConfigError"}, proc.stderr)


class RuntimeBehaviourTests(RelaylogTestCase):
    def test_gpio_wiring_press_flow_and_payload_unchanged(self):
        self.env_file("DEVICE_CODE=PI-LINE-01\nDEVICE_TOKEN=tok-123\n")
        proc, result = self.run_relaylog(
            """
            from pi_offline_queue import OfflineQueue
            from pi_mes_delivery import HttpResponse
            relaylog.setup_logging()
            queue = OfflineQueue(os.environ["MES_QUEUE_DB"])
            queue.initialize()
            sent = []
            def post(url, payload):
                sent.append([url, payload])
                return HttpResponse(200, {"success": True})
            relaylog.MES_URL = "http://mes.test:3000"
            runtime = relaylog.start_runtime(queue, post=post, start_discovery=False)
            button = runtime.relay
            relaylog_stubs.press(relaylog.RELAY_PIN)
            relaylog_stubs.release(relaylog.RELAY_PIN)
            deadline = time.time() + 10
            while not sent and time.time() < deadline:
                time.sleep(0.05)
            time.sleep(0.2)
            status = queue.get(sent[0][1]["eventId"]).status if sent else None
            runtime.worker.stop()
            emit(pin=button.pin, pull_up=button.pull_up, bounce=button.bounce_time,
                 sent=sent, status=status)
            """
        )
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertEqual((result["pin"], result["pull_up"], result["bounce"]), (17, True, 0.1))
        self.assertEqual(len(result["sent"]), 1)
        url, payload = result["sent"][0]
        self.assertEqual(url, "http://mes.test:3000")
        self.assertEqual(sorted(payload), ["deviceCode", "eventId", "quantity", "timestamp"])
        self.assertEqual(payload["deviceCode"], "PI-LINE-01")
        self.assertEqual(payload["quantity"], 1)
        self.assertTrue(payload["eventId"].startswith("PI-LINE-01-"))
        self.assertTrue(payload["timestamp"].endswith("+08:00"))
        self.assertEqual(result["status"], "acked")
        log = self.read_log()
        self.assertIn("CLOCK", log)
        self.assertIn("EVENT SAVED", log)
        self.assertIn("Relay is ON", log)
        self.assertIn("Relay is OFF", log)
        self.assertNotIn("tok-123", log)

    def test_http_request_unchanged(self):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        proc, result = self.run_relaylog(
            """
            payload = {"deviceCode": "PI-LINE-01", "eventId": "e1", "quantity": 1,
                       "timestamp": "2026-09-27T08:00:00+08:00"}
            response = relaylog.post_production_count("http://mes.test:3000", payload)
            method, url, kwargs = relaylog_stubs.calls[-1]
            emit(method=method, url=url, kwargs=kwargs,
                 status=response.status, body=response.body)
            """
        )
        self.assertIsNotNone(result, proc.stderr)
        self.assertEqual(result["method"], "POST")
        self.assertEqual(result["url"], "http://mes.test:3000/api/devices/production-count")
        self.assertEqual(result["kwargs"]["json"]["eventId"], "e1")
        self.assertEqual(result["kwargs"]["headers"], {
            "Content-Type": "application/json",
            "Authorization": "Bearer tok-123",
        })
        self.assertEqual(result["kwargs"]["timeout"], 5)
        self.assertEqual(result["status"], 200)


MAIN_LIFETIME = """
    import gc, sqlite3
    from pathlib import Path

    if os.environ.get("DISCARD_RUNTIME") == "1":
        start_runtime = relaylog.start_runtime
        relaylog.start_runtime = lambda queue: start_runtime(queue) and None

    def queued():
        uri = Path(os.environ["MES_QUEUE_DB"]).resolve().as_uri() + "?mode=ro"
        conn = sqlite3.connect(uri, uri=True)
        try:
            return dict(conn.execute(
                "SELECT status, COUNT(*) FROM events GROUP BY status").fetchall())
        finally:
            conn.close()

    def press_once():
        if os.environ.get("STUB_REAL_GPIOZERO") == "1":
            from gpiozero import Device
            pin = Device.pin_factory.pin(relaylog.RELAY_PIN)
            time.sleep(0.3)
            pin.drive_low()
            time.sleep(0.3)
            pin.drive_high()
        else:
            relaylog_stubs.press(relaylog.RELAY_PIN)
            relaylog_stubs.release(relaylog.RELAY_PIN)

    def probe_instead_of_pause():
        gc.collect()
        press_once()
        deadline = time.time() + 5
        while not sum(queued().values()) and time.time() < deadline:
            time.sleep(0.05)
        time.sleep(0.5)
        emit(queued=queued())

    relaylog.pause = probe_instead_of_pause
    relaylog.main()
    """


class MainLifetimeTests(RelaylogTestCase):
    """main() must keep the Button alive; gpiozero only holds it weakly."""

    def run_main(self, real_gpiozero=False, discard=False):
        self.env_file("DEVICE_TOKEN=tok-123\nMES_URL=http://mes.test:3000\n")
        extra = {"DISCARD_RUNTIME": "1" if discard else "0"}
        if real_gpiozero:
            extra.update(STUB_REAL_GPIOZERO="1", GPIOZERO_PIN_FACTORY="mock")
        proc, result = self.run_relaylog(MAIN_LIFETIME, **extra)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        return sum(result["queued"].values()), self.read_log()

    def assert_press_saved_once(self, real_gpiozero):
        total, log = self.run_main(real_gpiozero=real_gpiozero)
        self.assertEqual(total, 1, log)
        self.assertEqual(log.count("EVENT SAVED"), 1, log)
        self.assertIn("Relay is ON", log)
        self.assertIn("Monitoring relay and MES API", log)
        self.assertNotIn("tok-123", log)

    def assert_discarded_runtime_loses_press(self, real_gpiozero):
        total, log = self.run_main(real_gpiozero=real_gpiozero, discard=True)
        self.assertEqual(total, 0, log)
        self.assertIn("Initial relay state: OFF", log)
        self.assertNotIn("EVENT SAVED", log)

    def test_main_keeps_button_alive_after_gc(self):
        self.assert_press_saved_once(real_gpiozero=False)

    def test_harness_detects_discarded_runtime(self):
        self.assert_discarded_runtime_loses_press(real_gpiozero=False)

    @unittest.skipUnless(importlib.util.find_spec("gpiozero"), "gpiozero not installed")
    def test_main_keeps_button_alive_after_gc_with_gpiozero_mock_pins(self):
        self.assert_press_saved_once(real_gpiozero=True)

    @unittest.skipUnless(importlib.util.find_spec("gpiozero"), "gpiozero not installed")
    def test_gpiozero_mock_pins_detect_discarded_runtime(self):
        self.assert_discarded_runtime_loses_press(real_gpiozero=True)


class DiscoveryTests(RelaylogTestCase):
    def discover(self, services, identity=None, nets=("192.168.1.50/24",), unreadable=False, **env):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        extra = {"STUB_MDNS": json.dumps(services)}
        if identity is not None:
            extra["STUB_IDENTITY"] = json.dumps(identity)
        extra.update(env)
        if unreadable:
            assign = "relaylog.local_ipv4_networks = lambda: None"
        else:
            assign = (
                "relaylog.local_ipv4_networks = lambda: ["
                "relaylog.ipaddress.ip_network(item, strict=False) "
                f"for item in {json.dumps(list(nets))}]"
            )
        code = f"""
            relaylog.sleep = lambda seconds: None
            {assign}
            url = relaylog.discover_mes()
            emit(url=url, calls=relaylog_stubs.calls,
                 lifecycle=list(relaylog_stubs.lifecycle))
            """
        proc, result = self.run_relaylog(code, **extra)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        return result

    def service(self, instance, addresses, port=3000, **properties):
        props = {"product": "ikigai-mes", "instance": instance}
        props.update(properties)
        return {"properties": props, "addresses": addresses, "port": port}

    def test_single_service_prefers_private_ipv4_and_verifies_identity(self):
        result = self.discover(
            {"a._ikigai-mes._tcp.local.": self.service(
                "mes-1", ["fe80::1", "172.17.0.2", "192.168.1.50"], empty=None)},
            identity={"product": "ikigai-mes", "instance": "mes-1"},
        )
        self.assertEqual(result["url"], "http://192.168.1.50:3000")
        self.assertEqual(result["calls"][-1][1], "http://192.168.1.50:3000/api/devices/identify")
        self.assertEqual(result["lifecycle"], ["browser_create", "cancel", "close"])

    def test_discovery_cancels_browser_before_close_on_exception(self):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        code = """
            relaylog.local_ipv4_networks = lambda: [
                relaylog.ipaddress.ip_network("192.168.1.0/24", strict=False)
            ]
            def boom(seconds):
                raise RuntimeError("browse failed")
            relaylog.sleep = boom
            raised = None
            try:
                relaylog.discover_mes()
            except RuntimeError as error:
                raised = type(error).__name__
            emit(raised=raised, lifecycle=list(relaylog_stubs.lifecycle))
            """
        proc, result = self.run_relaylog(
            code,
            STUB_MDNS=json.dumps({
                "a._ikigai-mes._tcp.local.": {
                    "properties": {"product": "ikigai-mes", "instance": "mes-1"},
                    "addresses": ["192.168.1.50"],
                    "port": 3000,
                }
            }),
        )
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertEqual(result["raised"], "RuntimeError")
        self.assertEqual(result["lifecycle"], ["browser_create", "cancel", "close"])

    def test_discovery_closes_zeroconf_even_if_cancel_raises(self):
        result = self.discover(
            {"a._ikigai-mes._tcp.local.": self.service("mes-1", ["192.168.1.50"])},
            identity={"product": "ikigai-mes", "instance": "mes-1"},
            STUB_BROWSER_CANCEL_ERROR="cancel failed",
        )
        # cancel() raised inside finally, but Zeroconf still closed and discovery continued.
        self.assertEqual(result["url"], "http://192.168.1.50:3000")
        self.assertEqual(result["lifecycle"], ["browser_create", "cancel", "close"])

    def test_instance_filter_selects_matching_service(self):
        result = self.discover(
            {
                "a._ikigai-mes._tcp.local.": self.service("mes-1", ["192.168.1.50"]),
                "b._ikigai-mes._tcp.local.": self.service("mes-2", ["10.0.0.7"], port=3100),
            },
            identity={"product": "ikigai-mes", "instance": "mes-2"},
            nets=("10.0.0.7/24",),
            MES_INSTANCE="mes-2",
        )
        self.assertEqual(result["url"], "http://10.0.0.7:3100")

    def test_ambiguous_or_missing_services_are_not_guessed(self):
        two = {
            "a._ikigai-mes._tcp.local.": self.service("mes-1", ["192.168.1.50"]),
            "b._ikigai-mes._tcp.local.": self.service("mes-2", ["192.168.1.51"]),
        }
        self.assertIsNone(self.discover(two)["url"])
        self.assertIsNone(self.discover({})["url"])
        other = {"x._ikigai-mes._tcp.local.": self.service("mes-1", ["192.168.1.50"], product="other")}
        self.assertIsNone(self.discover(other)["url"])

    def test_identity_mismatch_is_rejected(self):
        services = {"a._ikigai-mes._tcp.local.": self.service("mes-1", ["192.168.1.50"])}
        self.assertIsNone(self.discover(services, identity={"product": "something-else"})["url"])
        self.assertIsNone(self.discover(
            services, identity={"product": "ikigai-mes", "instance": "mes-9"},
            MES_INSTANCE="mes-1")["url"])

    def test_address_must_fall_in_the_real_interface_subnet(self):
        mixed = {"a._ikigai-mes._tcp.local.": self.service(
            "mes-1", ["172.28.16.1", "192.168.254.104", "192.168.0.100"])}
        selected = self.discover(
            mixed,
            identity={"product": "ikigai-mes", "instance": "mes-1"},
            nets=("192.168.0.102/24",),
        )
        self.assertEqual(selected["url"], "http://192.168.0.100:3000")

        wide = {"a._ikigai-mes._tcp.local.": self.service(
            "mes-1", ["10.2.0.1", "10.1.9.8"])}
        on_16 = self.discover(
            wide,
            identity={"product": "ikigai-mes", "instance": "mes-1"},
            nets=("10.1.2.5/16",),
        )
        self.assertEqual(on_16["url"], "http://10.1.9.8:3000")

        outside = self.discover(
            mixed,
            identity={"product": "ikigai-mes", "instance": "mes-1"},
            nets=("10.8.0.4/24",),
        )
        self.assertIsNone(outside["url"])
        self.assertIsNone(self.discover(mixed, unreadable=True)["url"])

    def _post_cached(self, payload_ts, **env):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        code = f"""
            from pi_offline_queue import OfflineQueue
            queue = OfflineQueue(os.environ["MES_QUEUE_DB"])
            queue.initialize()
            queue.add_event(
                "evt-1", "PI-LINE-01", 1, {payload_ts!r}, True)
            relaylog.mes_url = "http://192.168.0.100:3000"
            error = None
            try:
                response = relaylog.post_production_count(
                    relaylog.mes_url,
                    {{"deviceCode": "PI-LINE-01", "eventId": "evt-1",
                      "quantity": 1, "timestamp": {payload_ts!r}}},
                )
                status = response.status
            except relaylog.TransportError as exc:
                response = None
                status = None
                error = str(exc)
            event = queue.get("evt-1")
            queue.close()
            emit(cached=relaylog.mes_url, status=status, error=error,
                 event_id=event.event_id, occurred=event.occurred_at,
                 queue_status=event.status)
            """
        proc, result = self.run_relaylog(code, **env)
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        return result

    def test_timeout_or_failed_identity_clears_cached_url_without_mes_url(self):
        stamp = "2026-10-12T08:15:00+08:00"
        timed_out = self._post_cached(stamp, STUB_POST_ERROR="timeout")
        self.assertIsNone(timed_out["cached"])
        self.assertEqual(timed_out["event_id"], "evt-1")
        self.assertEqual(timed_out["occurred"], stamp)
        self.assertEqual(timed_out["queue_status"], "pending")

        held = self._post_cached(
            stamp, STUB_POST_ERROR="timeout", MES_URL="http://fixed.example:3000")
        self.assertEqual(held["cached"], "http://192.168.0.100:3000")
        self.assertEqual(held["event_id"], "evt-1")
        self.assertEqual(held["occurred"], stamp)

        self.env_file("DEVICE_TOKEN=tok-123\n")
        proc, rejected = self.run_relaylog(
            """
            relaylog.mes_url = "http://192.168.0.100:3000"
            ok = relaylog.validate_cached_identity()
            emit(ok=ok, cached=relaylog.mes_url)
            """,
            STUB_IDENTITY=json.dumps({"product": "other", "instance": "mes-1"}),
        )
        self.assertIsNotNone(rejected, proc.stdout + proc.stderr)
        self.assertIs(rejected["ok"], False)
        self.assertIsNone(rejected["cached"])

        proc, http_fail = self.run_relaylog(
            """
            relaylog.mes_url = "http://192.168.0.100:3000"
            ok = relaylog.validate_cached_identity()
            emit(ok=ok, cached=relaylog.mes_url)
            """,
            STUB_IDENTITY_STATUS="500",
        )
        self.assertIsNotNone(http_fail, proc.stdout + proc.stderr)
        self.assertIsNone(http_fail["cached"])

        proc, pinned = self.run_relaylog(
            """
            relaylog.mes_url = "http://192.168.0.100:3000"
            ok = relaylog.validate_cached_identity()
            emit(ok=ok, cached=relaylog.mes_url)
            """,
            MES_URL="http://fixed.example:3000",
            STUB_IDENTITY=json.dumps({"product": "other"}),
        )
        self.assertIsNotNone(pinned, proc.stdout + proc.stderr)
        self.assertIs(pinned["ok"], True)
        self.assertEqual(pinned["cached"], "http://192.168.0.100:3000")

    def test_production_count_http_errors_keep_the_cached_url(self):
        stamp = "2026-10-12T08:15:00+08:00"
        for status in ("409", "500"):
            result = self._post_cached(stamp, STUB_POST_STATUS=status)
            self.assertEqual(result["cached"], "http://192.168.0.100:3000", status)
            self.assertEqual(result["status"], int(status))
            self.assertEqual(result["event_id"], "evt-1")
            self.assertEqual(result["occurred"], stamp)
            self.assertEqual(result["queue_status"], "pending")

    def test_local_network_change_clears_cached_url(self):
        self.env_file("DEVICE_TOKEN=tok-123\n")
        proc, result = self.run_relaylog(
            """
            nets = ["192.168.254.110/24"]
            relaylog.local_ipv4_networks = lambda: [
                relaylog.ipaddress.ip_network(item, strict=False) for item in nets]
            relaylog.mes_url = "http://192.168.254.104:3000"
            relaylog.note_local_networks()
            nets[:] = ["192.168.0.102/24"]
            relaylog.note_local_networks()
            after_change = relaylog.mes_url
            relaylog.mes_url = "http://192.168.0.100:3000"
            relaylog.note_local_networks()
            emit(after_change=after_change, after_same=relaylog.mes_url)
            """
        )
        self.assertIsNotNone(result, proc.stdout + proc.stderr)
        self.assertIsNone(result["after_change"])
        self.assertEqual(result["after_same"], "http://192.168.0.100:3000")


if __name__ == "__main__":
    unittest.main()
