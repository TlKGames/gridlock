"""Two real Chromium clients against a disposable built Gridlock server. Run after npm run build."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import socket
import shutil
import subprocess
import tempfile
import time
import threading
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]


def attach(browser, index, url, room, args, trace):
    page = browser.new_page(viewport={"width": args.width, "height": args.width * 9 // 16})
    page.on("crash", lambda *_: print("CRASH", index, time.time(), flush=True))
    page.on("pageerror", lambda e: print("PAGEERROR", index, str(e)[:200], flush=True))
    page.on("dialog", lambda d: (print("DIALOG", index, d.message), d.dismiss()))
    cdp = page.context.new_cdp_session(page)
    # Record the renderer exit even when the page can no longer answer evaluate().
    def crashed(event):
        with (args.out / "crashes.jsonl").open("a") as log:
            print(json.dumps(dict(client=index, time=time.time(), **event)), file=log)
    targets = browser.new_browser_cdp_session()
    targets.on("Target.targetCrashed", crashed)
    targets.send("Target.setDiscoverTargets", {"discover": True})
    cdp.send("Network.enable")

    def received(event):
        data = event["response"]["payloadData"]
        if data.startswith('{"t":"s",'):
            trace.append([json.loads(data)["st"], event["timestamp"] * 1000])

    cdp.on("Network.webSocketFrameReceived", received)
    page.add_init_script("localStorage.setItem('gridlock.quality','medium')")
    if args.canvas:
        page.add_init_script(path=HERE / "canvas.js")
    if args.checkpoints:
        page.add_init_script("""(() => {
            const counts = window.pointerCounts = {moves:0, changes:0, errors:0}
            document.addEventListener("pointermove", () => counts.moves++, true)
            document.addEventListener("pointerlockchange", () => counts.changes++)
            document.addEventListener("pointerlockerror", () => counts.errors++)
        })()""")
    page.goto(f"{url}/?play=Tester{index}{room}")
    page.wait_for_function("window.__game?.you && document.getElementById('loading').hidden", timeout=180000)
    code = page.evaluate("location.hash")
    if not code or (room and code != room):
        raise RuntimeError("Clients in different rooms")
    adapter = page.evaluate((HERE / "client.js").read_text())
    print("READY", index, code, adapter, time.time(), flush=True)
    return page, code


def monitor(out, stop):
    """Collect Linux host and process counters independently of each page's main thread."""
    if not Path("/proc/meminfo").is_file():
        return
    with (out / "memory.jsonl").open("w") as log:
        while not stop.is_set():
            rss = {}
            for path in Path("/proc").glob("[0-9]*/status"):
                try:
                    fields = dict(row.split(":", 1) for row in path.read_text().splitlines() if ":" in row)
                    if "VmRSS" in fields:
                        rss[path.parent.name] = int(fields["VmRSS"].split()[0])
                except OSError:
                    continue  # A child may exit while the sample is read.
            def counter(name, key):
                rows = Path(name).read_text().splitlines()
                return next((int(r.split()[1]) for r in rows if r.split()[0] == key), None)
            print(json.dumps([round(time.time()*1000), counter("/proc/meminfo", "MemAvailable:"),
                              counter("/proc/vmstat", "oom_kill"), rss]), file=log, flush=True)
            stop.wait(.5)


def trace_browser(session, dest):
    """Keep only slow Chromium slices and thread names. Exclude URLs and message data."""
    events = []
    done = threading.Event()

    def collect(batch):
        for event in batch["value"]:
            if event["ph"] == "M" and event["name"] in ("thread_name", "process_name"):
                events.append([event["pid"], event["tid"], 0, 0, event["args"]["name"]])
            elif event["ph"] == "X" and event.get("dur", 0) >= 10000:
                events.append([event["pid"], event["tid"], event["ts"]/1000, event["dur"]/1000, event["name"]])

    session.on("Tracing.dataCollected", collect)
    session.on("Tracing.tracingComplete", lambda _: done.set())
    session.send("Tracing.start", {
        "categories": "-*,toplevel,devtools.timeline,blink,cc,gpu,v8,renderer.scheduler",
        "options": "record-continuously",
    })

    def finish(page):
        session.send("Tracing.end")
        deadline = time.monotonic() + 45
        while not done.is_set() and time.monotonic() < deadline:
            page.wait_for_timeout(100)
        if not done.is_set():
            raise RuntimeError("Incomplete Chromium trace")
        dest.write_text(json.dumps(events))

    return finish


def run(pw, args, url):
    browsers, pages, traces = [], [], [[], []]
    room = ""
    errors = []
    stop = threading.Event()
    sampler = threading.Thread(target=monitor, args=(args.out, stop), daemon=True)
    sampler.start()
    try:
        for i in range(2):
            browser = pw.chromium.launch(executable_path=os.getenv("CHROME"), headless=not args.visible,
                args=["--enable-precise-memory-info"] + ([] if args.visible else
                    ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-watchdog"]))
            browsers.append(browser)
            page, room = attach(browser, i, url, room, args, traces[i])
            pages.append(page)
            if args.trace and i == 0:
                finish = trace_browser(browser.new_browser_cdp_session(), args.out / "slow.json")
        start = int(time.time()*1000) + 15000
        meta = dict(start=start, period=args.period * 1000, modes=args.modes, width=args.width,
                    sha=subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip())
        meta["bundles"] = {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                           for p in (ROOT / "dist/assets").glob("*.js") if p.name.startswith(("cityScene-", "game-"))}
        meta["route"] = args.route
        meta["checkpoints"] = args.checkpoints
        meta["mapClient"] = args.map_client
        meta["controlKey"] = args.control_key
        for page in pages:
            page.evaluate("meta => {Object.assign(probe,meta)}", meta)
        temp = args.out / "meta.tmp"
        temp.write_text(json.dumps(meta))
        temp.replace(args.out / "meta.json")
        print("START", start, flush=True)
        roles = [b.new_browser_cdp_session() for b in browsers]
        processes = [s.send("SystemInfo.getProcessInfo")["processInfo"] for s in roles]
        (args.out / "processes.json").write_text(json.dumps(processes))
        until = start/1000 + args.period * len(args.modes)
        if args.checkpoints:
            sessions = [page.context.new_cdp_session(page) for page in pages]
            for session in sessions:
                session.send("Performance.enable")
            # Branch 25 opened the host map at 44 s and closed it at 74 s.
            for step in range(6):
                at = start/1000 + step*30 + 14
                pages[0].wait_for_timeout(max(0, at-time.time()) * 1000)
                if step in (1, 2):
                    pages[args.map_client].keyboard.press("m")
                    if args.control_key:
                        pages[1 - args.map_client].keyboard.press("F8")
                for i, page in enumerate(pages):
                    opened = page.evaluate("window.__game.bigMap.isOpen")
                    print("CHECKPOINT", step, i, time.time(), opened, flush=True)
                    with (args.out / "metrics.jsonl").open("a") as out:
                        metrics = sessions[i].send("Performance.getMetrics")["metrics"]
                        print(json.dumps(dict(client=i, step=step, time=time.time(),
                              metrics={m["name"]:m["value"] for m in metrics},
                              pointer=page.evaluate("({...pointerCounts, locked:!!document.pointerLockElement})"),
                              nodes=sessions[i].send("Memory.getDOMCounters"),
                              heap=sessions[i].send("Runtime.getHeapUsage"))), file=out)
                    page.screenshot(path=args.out / f"stop-{step}-{i}.jpg", timeout=12000)
                    if opened != (i == args.map_client and step == 1):
                        raise RuntimeError("Unexpected map state")
        while time.time() < until:
            pages[0].wait_for_timeout(500)
        if args.trace:
            finish(pages[0])
    finally:
        for i, page in enumerate(pages):
            try:
                data = page.evaluate("probe")
                if args.canvas:
                    data["canvas"] = page.evaluate("slowCanvas")
                (args.out / f"client{i}.json").write_text(json.dumps(data))
            except Exception as e:
                errors.append(i)
                print("TRACE ERROR", i, e)
            (args.out / f"network{i}.json").write_text(json.dumps(traces[i]))
        stop.set()
        sampler.join(timeout=2)
        for browser in browsers:
            browser.close()
    if errors:
        raise RuntimeError(f"Missing page traces for clients {errors}")



def staged_server(folder):
    # Resolve dependencies from the working copy. The caller owns this temporary folder.
    for file in ("package.json", "tsconfig.json"):
        shutil.copy(ROOT / file, folder / file)
    for name in ("content", "dist"):
        (folder / name).symlink_to(ROOT / name, target_is_directory=True)
    shutil.copytree(ROOT / "src", folder / "src")
    server = folder / "src/server"
    shutil.copy(HERE / "route.mjs", server)
    room = server / "room.ts"
    original = room.read_text()
    marker = "    this.start();"
    if original.count(marker) != 1:
        raise RuntimeError("Check the room start hook before staging the route")
    room.write_text('import {stageRoute} from "./route.mjs";\n'
                    'import {setWeather as probeWeather} from "./game/systems/weather";\n' +
                    original.replace(marker, marker + "\n    stageRoute(this, probeWeather);"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--width", type=int, default=640)
    parser.add_argument("--canvas", action="store_true")
    parser.add_argument("--trace", action="store_true")
    parser.add_argument("--route", action="store_true")
    parser.add_argument("--control-key", action="store_true",
                        help="Send F8 to the other client when toggling the map to control for input")
    parser.add_argument("--map-client", type=int, choices=[0, 1], default=0,
                        help="Client opening the map at checkpoints (0 host, 1 observer)")
    parser.add_argument("--checkpoints", action="store_true",
                        help="Toggle the selected map and capture the first six Branch 25 checkpoints")
    parser.add_argument("--visible", action="store_true")
    parser.add_argument("--period", type=int, default=45)
    parser.add_argument("--modes", nargs="+", choices=["normal", "single", "pause-draw"],
                        default=["normal", "single", "pause-draw", "normal"])
    args = parser.parse_args()
    if args.checkpoints and (not args.route or args.period != 180 or args.modes != ["normal"]):
        parser.error("Use --checkpoints with --route --period 180 --modes normal")
    if args.period < 10 or args.width < 320:
        parser.error("Use at least ten seconds and 320 pixels")
    args.out = args.out.resolve()
    if not (ROOT / "dist/index.html").is_file():
        parser.error("Run npm run build first")
    args.out.mkdir(parents=True)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    with tempfile.TemporaryDirectory(dir=ROOT if args.route else None) as tmp, (args.out / "server.log").open("w") as log, sync_playwright() as pw:
        if args.route:
            staged_server(Path(tmp))
        server = subprocess.Popen(["node", "--require", HERE.parent / "local-only.cjs", "--require",
            HERE / "sends.cjs", "--import", "tsx", "src/server/main.ts"], cwd=tmp if args.route else ROOT, stdout=log, stderr=log,
            env=dict(os.environ, GRIDLOCK_PORT=str(port), GRIDLOCK_STORE="memory", GRIDLOCK_DATA=str(Path(tmp) / "data"), ROUTE_META=str(args.out / "meta.json")))
        try:
            for _ in range(120):
                if server.poll() is not None:
                    raise RuntimeError("Server stopped")
                try:
                    with urlopen(url + "/api/health", timeout=1):
                        break
                except OSError:
                    time.sleep(.25)
            else:
                raise RuntimeError("Startup timeout")
            run(pw, args, url)
        finally:
            server.terminate()
            try:
                server.wait(timeout=12)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


if __name__ == "__main__":
    main()
