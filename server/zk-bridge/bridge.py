"""Static OS attendance bridge: reads the ZKTeco face/fingerprint terminal on the shop LAN and
answers n8n over HTTP. Read-only: it never clears logs, deletes users or changes device settings.

  GET /health                     {"ok": true}
  GET /info                       device model, serial, time, counts
  GET /users                      [{"id": "8", "name": "bishoy", "card": false}]
  GET /punches?since=<epoch ms>   [{"id": "8", "ms": 1764504000000, "verify": 15, "punch": 0}]  (oldest first)
  GET /sync?since=<epoch ms>      {"users": [...], "punches": [...], "time": <device clock ms>}  (one connection; what n8n uses)

The device keeps local Cairo time with no zone, so times are turned into epoch ms here (Africa/Cairo,
summer time included). Settings come from the environment: ZK_IP, ZK_PORT (4370), BIND (127.0.0.1),
PORT (8370), ZK_KEY (optional: then every request needs the header X-Key).
"""
import json, os, threading, time
from datetime import timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from zoneinfo import ZoneInfo
from zk import ZK

CAIRO = ZoneInfo("Africa/Cairo")
IP = os.environ.get("ZK_IP", "192.168.1.201")
ZK_PORT = int(os.environ.get("ZK_PORT", "4370"))
KEY = os.environ.get("ZK_KEY", "")
LOCK = threading.Lock()  # the device answers one connection at a time


def with_device(fn):
    with LOCK:
        last = None
        for udp in (True, False):
            try:
                conn = ZK(IP, port=ZK_PORT, timeout=10, force_udp=udp, ommit_ping=True).connect()
            except Exception as e:  # noqa: BLE001
                last = e
                continue
            try:
                return fn(conn)
            finally:
                try:
                    conn.disconnect()
                except Exception:  # noqa: BLE001
                    pass
        raise RuntimeError(f"device {IP} not reachable: {last}")


def to_ms(ts):
    return int(ts.replace(tzinfo=CAIRO).astimezone(timezone.utc).timestamp() * 1000)


def info(conn):
    conn.read_sizes()
    return {"ip": IP, "model": conn.get_device_name(), "platform": conn.get_platform(), "serial": conn.get_serialnumber(),
            "firmware": conn.get_firmware_version(), "time": to_ms(conn.get_time()), "now": int(time.time() * 1000),
            "users": conn.users, "faces": conn.faces, "fingers": conn.fingers, "records": conn.records, "recordsCap": conn.rec_cap}


def users(conn):
    return [{"id": str(u.user_id), "name": (u.name or "").strip(), "card": bool(u.card)} for u in conn.get_users()]


def punches(conn, since):
    out = [{"id": str(a.user_id), "ms": to_ms(a.timestamp), "verify": a.status, "punch": a.punch} for a in conn.get_attendance()]
    return sorted((p for p in out if p["ms"] > since), key=lambda p: (p["ms"], p["id"]))


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # noqa: N802
        if KEY and self.headers.get("X-Key") != KEY:
            return self.send(401, {"error": "key"})
        url = urlparse(self.path)
        q = parse_qs(url.query)
        try:
            if url.path == "/health":
                return self.send(200, {"ok": True})
            if url.path == "/info":
                return self.send(200, with_device(info))
            if url.path == "/users":
                return self.send(200, with_device(users))
            if url.path == "/punches":
                since = int((q.get("since") or ["0"])[0] or 0)
                return self.send(200, with_device(lambda c: punches(c, since)))
            if url.path == "/sync":
                since = int((q.get("since") or ["0"])[0] or 0)
                return self.send(200, with_device(lambda c: {"users": users(c), "punches": punches(c, since), "time": to_ms(c.get_time())}))
            return self.send(404, {"error": "not found"})
        except Exception as e:  # noqa: BLE001
            return self.send(502, {"error": str(e)})

    def log_message(self, fmt, *args):
        if os.environ.get("ZK_LOG"):
            super().log_message(fmt, *args)


if __name__ == "__main__":
    bind, port = os.environ.get("BIND", "127.0.0.1"), int(os.environ.get("PORT", "8370"))
    print(f"zk-bridge on {bind}:{port}, device {IP}:{ZK_PORT}", flush=True)
    ThreadingHTTPServer((bind, port), Handler).serve_forever()
