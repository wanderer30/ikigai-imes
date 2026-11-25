"""Stand-ins for gpiozero, requests and zeroconf so relaylog.py can be imported
and exercised without GPIO hardware or a network.

Configured through environment variables (tests run relaylog in a subprocess):
  STUB_GPIO_FORBIDDEN=1   constructing a Button raises (GPIO must not be touched)
  STUB_MDNS=<json>        {"name": {"properties": {...}, "addresses": [...], "port": 3000}}
  STUB_IDENTITY=<json>    body returned by GET /api/devices/identify

install(real_gpiozero=True) keeps the installed gpiozero (use its mock pin
factory) and stubs only requests and zeroconf.
"""

import json
import os
import sys
import types
import weakref


# Like gpiozero's pin factory, the stub reaches a Button only through a weak
# reference, so a Button nobody keeps stops receiving presses once collected.
_buttons_by_pin = {}


class FakeButton:
    def __init__(self, pin, pull_up=None, bounce_time=None):
        if os.environ.get("STUB_GPIO_FORBIDDEN"):
            raise AssertionError("GPIO must not be touched")
        self.pin = pin
        self.pull_up = pull_up
        self.bounce_time = bounce_time
        self.when_pressed = None
        self.when_released = None
        self.is_pressed = False
        _buttons_by_pin[pin] = weakref.ref(self)


def live_button(pin):
    ref = _buttons_by_pin.get(pin)
    return ref() if ref else None


def _drive(pin, pressed):
    button = live_button(pin)
    if button is None:
        return False
    button.is_pressed = pressed
    callback = button.when_pressed if pressed else button.when_released
    if callback:
        callback()
    return True


def press(pin):
    """Close the contact on pin. False if no live Button is watching it."""
    return _drive(pin, True)


def release(pin):
    """Open the contact on pin. False if no live Button is watching it."""
    return _drive(pin, False)


def _services():
    return json.loads(os.environ.get("STUB_MDNS", "{}"))


class FakeInfo:
    def __init__(self, spec):
        self.properties = {
            key.encode(): (None if value is None else str(value).encode())
            for key, value in spec.get("properties", {}).items()
        }
        self._addresses = spec.get("addresses", [])
        self.port = spec.get("port", 3000)

    def parsed_addresses(self):
        return list(self._addresses)


lifecycle = []


class FakeZeroconf:
    def get_service_info(self, service_type, name):
        spec = _services().get(name)
        return FakeInfo(spec) if spec else None

    def close(self):
        lifecycle.append("close")


class FakeServiceBrowser:
    def __init__(self, zeroconf, service_type, listener):
        lifecycle.append("browser_create")
        for name in _services():
            listener.add_service(zeroconf, service_type, name)

    def cancel(self):
        lifecycle.append("cancel")
        if os.environ.get("STUB_BROWSER_CANCEL_ERROR"):
            raise RuntimeError(os.environ["STUB_BROWSER_CANCEL_ERROR"])


class FakeServiceListener:
    pass


class FakeResponse:
    def __init__(self, status_code, body):
        self.status_code = status_code
        self._body = body

    def json(self):
        if self._body is None:
            raise ValueError("no JSON body")
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RequestException(f"HTTP {self.status_code}")


class RequestException(Exception):
    pass


class RequestsConnectionError(RequestException):
    pass


class RequestsTimeout(RequestException):
    pass


calls = []


def fake_get(url, timeout=None):
    calls.append(("GET", url, {"timeout": timeout}))
    if os.environ.get("STUB_GET_ERROR") == "timeout":
        raise RequestsTimeout("timed out")
    body = json.loads(
        os.environ.get("STUB_IDENTITY", '{"product": "ikigai-mes", "instance": "mes-1"}')
    )
    status = int(os.environ.get("STUB_IDENTITY_STATUS", "200"))
    return FakeResponse(status, body)


def fake_post(url, json=None, headers=None, timeout=None):
    calls.append(("POST", url, {"json": json, "headers": headers, "timeout": timeout}))
    if os.environ.get("STUB_POST_ERROR") == "timeout":
        raise RequestsTimeout("timed out")
    status = int(os.environ.get("STUB_POST_STATUS", "200"))
    if status == 200:
        return FakeResponse(200, {"success": True, "slot": "08:00 - 09:00"})
    return FakeResponse(status, {"success": False})


def install(real_gpiozero=False):
    if not real_gpiozero:
        gpiozero = types.ModuleType("gpiozero")
        gpiozero.Button = FakeButton
        sys.modules["gpiozero"] = gpiozero

    zeroconf = types.ModuleType("zeroconf")
    zeroconf.Zeroconf = FakeZeroconf
    zeroconf.ServiceBrowser = FakeServiceBrowser
    zeroconf.ServiceListener = FakeServiceListener

    requests = types.ModuleType("requests")
    exceptions = types.ModuleType("requests.exceptions")
    exceptions.RequestException = RequestException
    exceptions.ConnectionError = RequestsConnectionError
    exceptions.Timeout = RequestsTimeout
    requests.exceptions = exceptions
    requests.RequestException = RequestException
    requests.get = fake_get
    requests.post = fake_post

    sys.modules["zeroconf"] = zeroconf
    sys.modules["requests"] = requests
    sys.modules["requests.exceptions"] = exceptions
