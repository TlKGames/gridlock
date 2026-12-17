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
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--baseline", action="store_true", help="repeat the #730 cold starts at 720p Low and 1080p Medium")
mode.add_argument("--matrix", action="store_true", help="one fresh start per resolution and preset")
parser.add_argument("--hardware", action="store_true", help="use a visible accelerated Chromium window")
mode.add_argument("--opening", action="store_true", help="check first radar on cold starts and rejoins with and without screencasting")
mode.add_argument("--startup", action="store_true", help="three cold/rejoin pairs per preset with first-input timing")
subset = parser.add_mutually_exclusive_group()
subset.add_argument("--preset", choices=["low", "medium", "high"], help="limit --startup to one preset")
subset.add_argument("--trial", type=int, choices=range(1, 10), help="repeat a single numbered --startup pair")
args = parser.parse_args()
if (args.preset or args.trial) and not args.startup:
    parser.error("--preset and --trial require --startup")


def check_renderer(page, trial, quality):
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
    return start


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
    page.add_init_script(f"if (location.protocol === 'http:') localStorage.setItem('gridlock.quality', '{quality}')")
    if args.matrix or args.baseline or args.hardware:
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
    if args.matrix or args.baseline or args.hardware:
        start = check_renderer(page, trial, quality)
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


def opening_pair(browser, url, trial, width, quality, recording):
    """Read pixels at loading dismissal, before another animation frame can fix a blank radar."""
    page = browser.new_page(viewport={"width": width, "height": width * 9 // 16})
    page.add_init_script(f"if (location.protocol === 'http:') localStorage.setItem('gridlock.quality', '{quality}')")
    page.add_init_script("""(() => {
        const observer = new MutationObserver(() => {
            const radar = document.querySelector('#hud:not([hidden]) .hud-map canvas');
            if (!radar || !document.querySelector('#loading[hidden]')) return;
            observer.disconnect();
            const data = radar.getContext('2d').getImageData(0, 0, radar.width, radar.height).data;
            const pixels = new Uint32Array(data.buffer);
            window.firstRadar = { colors: new Set(pixels).size, center: data[4 * (110 * radar.width + 110) + 3] };
        });
        observer.observe(document, {attributes: true, subtree: true, attributeFilter: ['hidden']});
    })()""")
    if args.startup:
        page.on("pageerror", lambda error: print("PAGEERROR", trial, str(error)[:300], flush=True))
        page.on("crash", lambda: print("CRASH", trial, flush=True))
        page.add_init_script("""(() => {
            const trace = window.joinTrace = { snapshots: 0, ready: 0, welcomes: 0 };
            const send = WebSocket.prototype.send;
            const sockets = new WeakSet();
            window.addEventListener('keydown', e => {
                if (['KeyW', 'KeyS'].includes(e.code) && !e.repeat && trace.keyMs === undefined) {
                    trace.keyMs = performance.now();
                    trace.key = e.code;
                    trace.position = __game.you.body.slice(0, 2);
                }
            }, true);
            WebSocket.prototype.send = function(data) {
                if (!sockets.has(this)) {
                    sockets.add(this);
                    this.addEventListener('message', e => {
                        if (typeof e.data !== 'string') return;
                        if (e.data.startsWith('{"t":"s"')) {
                            trace.snapshots++;
                            trace.last = JSON.parse(e.data).st;
                        } else if (e.data.startsWith('{"t":"welcome"')) {
                            trace.welcomes++;
                            trace.welcomeMs = performance.now();
                        }
                    });
                    this.addEventListener('close', () => trace.closed = true);
                }
                const result = send.call(this, data);
                if (typeof data === 'string') {
                    if (data.startsWith('{"t":"ready"')) trace.ready++;
                    if (data.startsWith('{"t":"in"')) {
                        trace.firstInputMs ??= performance.now();
                        if (trace.keyMs && JSON.parse(data).i.some(i => i[1] || i[2]))
                            trace.packetMs ??= performance.now();
                    }
                }
                return result;
            };
        })()""")
    frames = 0
    if recording:
        session = page.context.new_cdp_session(page)

        def capture(event):
            nonlocal frames
            frames += 1
            session.send("Page.screencastFrameAck", {"sessionId": event["sessionId"]})

        session.on("Page.screencastFrame", capture)
        session.send("Page.startScreencast", {"format": "jpeg", "quality": 75})
    name = f"Radar{trial}"
    room = ""
    for visit in ("cold", "returning"):
        before = frames
        page.goto(f"{url}/?play={name}{room}")
        page.wait_for_function("window.firstRadar && window.__game?.you", timeout=180000)
        start = check_renderer(page, trial, quality)
        if args.startup:
            page.keyboard.down("w")
            try:
                page.wait_for_function("""() => joinTrace.packetMs && Math.hypot(
                    __game.you.body[0]-joinTrace.position[0], __game.you.body[1]-joinTrace.position[1]) > .15""",
                                       timeout=20000)
            except Exception:
                print("MOVEMENT", trial, visit, start, page.evaluate(
                    "() => [joinTrace, __game.you.body, __game.you.mode, __game.input.enabled]"), flush=True)
                raise
            finally:
                page.keyboard.up("w")
            for _ in range(3):
                previous = page.evaluate("joinTrace.last")
                page.wait_for_timeout(5000)
                assert page.evaluate("joinTrace.last") > previous, "lost live snapshots"
            trace = page.evaluate("""() => {
                const at = name => performance.getEntriesByName('join-' + name)[0].startTime;
                return {...joinTrace, playableMs: at('playable'), uploadMs: at('upload-end') - at('upload-start'),
                    drawMs: at('draw-end') - at('draw-start'), keyToPacketMs: joinTrace.packetMs - joinTrace.keyMs};
            }""")
            print("STARTUP", trial, quality, visit, json.dumps(trace), flush=True)
            assert trace["ready"] == trace["welcomes"] == 1 and not trace.get("closed"), trace
            assert trace["firstInputMs"] <= trace["playableMs"] <= trace["keyMs"] <= trace["packetMs"], trace
        sample, code = page.evaluate("() => [firstRadar, location.hash]")
        print(width, quality, recording, visit, sample, frames - before, flush=True)
        assert code and (not room or room == code)
        assert sample["colors"] > 32 and sample["center"] == 255, "Empty first radar"
        if recording:
            assert frames > before, "Missing screencast frames"
        room = code
        if visit == "cold":
            page.goto("about:blank")
    if recording:
        session.send("Page.stopScreencast")
    page.close()


with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = dict(os.environ, GRIDLOCK_PORT=str(port), GRIDLOCK_STORE="memory", GRIDLOCK_DATA=data)
    if args.startup:
        env["GRIDLOCK_STARTUP_TRACE"] = "1"
    server = subprocess.Popen(
        ["node", "--require", "./scripts/visual-replay/local-only.cjs", "--import", "tsx", "src/server/main.ts"],
        cwd=Path(__file__).resolve().parents[1],
        env=env)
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
        if args.startup:
            cases = [(w, q, False) for w, q in ((1280, "low"), (1920, "medium"), (1920, "high"))
                     for _ in range(3)]
        elif args.opening:
            cases = [(w, q, record) for record in (False, True)
                     for w, q in ((1280, "low"), (1920, "medium"))]
        elif args.baseline:
            cases = [(1280, "low", False), (1920, "medium", False)]
        elif args.matrix:
            cases = [(w, q, False) for w in (1280, 1920) for q in ("low", "medium", "high")]
        else:
            cases = [(1280, "low", False)] * 3
        for trial, (width, quality, recording) in enumerate(cases, 1):
            if args.startup and ((args.preset and quality != args.preset) or (args.trial and trial != args.trial)):
                continue
            b = pw.chromium.launch(executable_path=os.getenv("CHROME"),
                                   headless=not args.hardware,
                                   args=[] if args.hardware else ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disable-gpu-watchdog"])
            try:
                if args.opening or args.startup:
                    opening_pair(b, base, trial, width, quality, recording)
                else:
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
