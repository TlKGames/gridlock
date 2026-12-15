"""Run after npm run build with Python Playwright and Chromium. CHROME overrides the executable."""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--matrix", action="store_true", help="one fresh start per resolution and preset")
parser.add_argument("--hardware", action="store_true", help="use a visible accelerated Chromium window")
args = parser.parse_args()


def cold_start(browser, url, trial, width, quality):
    page = browser.new_page(viewport={"width": width, "height": width * 9 // 16})
    print(trial, width, quality, flush=True)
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
    page.add_init_script(f"localStorage.setItem('gridlock.quality', '{quality}')")
    if args.matrix or args.hardware:
        page.on("console", lambda msg: print(trial, msg.text, flush=True)
                if msg.text.startswith("join-probe ") else None)
        page.add_init_script("""(() => {
            let key;
            window.addEventListener('keydown', e => {
                if (e.code === 'KeyW' && !e.repeat) key = performance.now();
            }, true);
            const send = WebSocket.prototype.send;
            WebSocket.prototype.send = function(data) {
                const at = performance.now();
                const result = send.call(this, data);
                if (key !== undefined && typeof data === 'string' && data.startsWith('{"t":"in"')
                    && JSON.parse(data).i.some(i => i[1] || i[2])) {
                    console.log('join-probe keydownAtMs', Math.round(key), 'keyToPacketMs', Math.round(at - key));
                    key = undefined;
                }
                return result;
            };
        })()""")
    page.goto(f"{url}/?play=Cold{trial}")
    page.wait_for_function("window.__game?.you && document.getElementById('loading').hidden", timeout=115000)
    if args.matrix or args.hardware:
        renderer, actual, start = page.evaluate("""() => {
            const gl = __game.stage.renderer.getContext();
            const info = gl.getExtension('WEBGL_debug_renderer_info');
            return [info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
                    __game.stage.quality, __game.you.body.slice(0, 2)];
        }""")
        print(trial, renderer, actual, flush=True)
        assert actual == quality, (actual, quality)
        if args.hardware:
            assert renderer and not any(x in renderer.lower() for x in
                ("swiftshader", "llvmpipe", "softpipe", "software", "basic render")), "No verified hardware renderer"
    else:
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
        cases = ([(w, q) for w in (1280, 1920) for q in ("low", "medium", "high")]
                 if args.matrix else [(1280, "low")] * 3)
        for trial, (width, quality) in enumerate(cases, 1):
            b = pw.chromium.launch(executable_path=os.getenv("CHROME"),
                                   headless=not args.hardware,
                                   args=[] if args.hardware else ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-gpu-watchdog"])
            try:
                cold_start(b, base, trial, width, quality)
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
