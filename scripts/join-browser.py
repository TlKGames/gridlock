"""Run after npm run build with Python Playwright and Chromium. CHROME overrides the executable."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright


def cold_start(browser, url, trial):
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    stamps, events = [], []
    started = time.monotonic()

    def record(event):
        events.append(event)
        print(trial, round(time.monotonic() - started, 2), event, flush=True)

    def received(data):
        msg = json.loads(data)
        if msg["t"] == "s":
            stamps.append(msg["st"])
        elif msg["t"] in ("welcome", "reject"):
            record(msg["t"])

    def connected(ws):
        ws.on("framereceived", received)
        ws.on("framesent", lambda data: record("ready") if json.loads(data)["t"] == "ready" else None)
        ws.on("close", lambda: record("closed"))

    page.on("websocket", connected)
    page.on("crash", lambda: record("crash"))
    page.on("dialog", lambda dialog: (record(dialog.message), dialog.dismiss()))
    page.add_init_script("localStorage.setItem('gridlock.quality', 'low')")
    page.goto(f"{url}/?play=Cold{trial}")
    page.wait_for_function("window.__game?.you && document.getElementById('loading').hidden", timeout=115000)
    start = page.evaluate("__game.you.body.slice(0, 2)")
    page.keyboard.down("w")
    try:
        page.wait_for_function(
            "(a) => Math.hypot(__game.you.body[0]-a[0], __game.you.body[1]-a[1]) > .15",
            arg=start, timeout=20000)
    finally:
        page.keyboard.up("w")
    record("moved")
    for _ in range(3):
        before = stamps[-1]
        page.wait_for_timeout(5000)
        assert stamps[-1] > before and "closed" not in events, "lost live snapshots"
    assert events.count("ready") == 1 and events.count("welcome") == 1, events
    record(f"held 15s, {len(stamps)} snapshots")


with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    server = subprocess.Popen(
        ["node", "--require", "./scripts/visual-replay/local-only.cjs", "--import", "tsx", "src/server/main.ts"],
        cwd=Path(__file__).resolve().parents[1],
        env=dict(os.environ, GRIDLOCK_PORT=str(port), GRIDLOCK_STORE="memory", GRIDLOCK_DATA=data))
    try:
        for _ in range(120):
            if server.poll() is not None:
                raise RuntimeError("Server exited during startup")
            try:
                with urlopen(base + "/api/health", timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                time.sleep(.25)
        else:
            raise RuntimeError("Server failed to start")
        failures = []
        for trial in range(1, 4):
            b = pw.chromium.launch(executable_path=os.getenv("CHROME"),
                                   args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-gpu-watchdog"])
            try:
                cold_start(b, base, trial)
            except Exception as error:
                failures.append((trial, str(error)))
                print("FAIL", failures[-1], flush=True)
            finally:
                b.close()
        if failures:
            raise SystemExit(f"Failed starts: {failures}")
    finally:
        server.terminate()
        try:
            server.wait(timeout=15)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait()
