"""Pair send, DevTools and listener timestamps by simulation time, never by row number."""
import json
import sys
from pathlib import Path


def interval(d, server, network, a, t, b, u):
    if a not in server or b not in server or a not in network or b not in network:
        raise ValueError(f"Cannot pair {a} or {b}")

    def longest(events):
        return max((max(0, min(start + ms, u) - max(start, t))
                    for start, ms, *_ in events if start < u and start + ms > t), default=0)

    return dict(game=u-t, transport=network[b]-network[a], send=server[b]-server[a],
                before=a, after=b, longestFrameOverlap=longest(d["frames"]),
                longestTaskOverlap=longest(d.get("tasks", [])))


def analyze(d, server, network):
    stats = []
    for i, mode in enumerate(d["modes"]):
        begin = d["start"] + i*d["period"]
        end = begin + d["period"]
        frames = [f for f in d["frames"] if begin <= f[0] < end]
        samples = [(s,t) for s,t in d["samples"] if begin <= t < end]
        if not samples or not frames:
            raise ValueError(f"Missing observations for phase {i}")
        if len(samples) < 2:
            raise ValueError("At least two snapshots required per phase")
        gaps = []
        for (a, t), (b, u) in zip(samples, samples[1:]):
            if a not in server or b not in server or a not in network or b not in network:
                raise ValueError(f"Cannot pair {a} or {b}")
            gaps.append((u-t, server[b]-server[a], a, t, b, u))
        worst = max(gaps, key=lambda g: g[0])
        stats.append(dict(mode=mode, samples=len(samples), draws=sum(f[2] for f in frames),
                          hidden=sum(f[9] for f in frames), maxFrame=max(f[1] for f in frames),
                          maxStage=max(f[3] for f in frames), maxWait=max(f[5] for f in frames),
                          maxSend=max(g[1] for g in gaps), over1s=sum(g[0]>=1000 for g in gaps),
                          over5s=sum(g[0]>=5000 for g in gaps), worst=interval(d, server, network, *worst[2:]),
                          leading=samples[0][1]-begin, trailing=end-samples[-1][1]))
    return stats


def covers(data, slow):
    """Only the 320-square sleeve export. Include calls made while joining."""
    exports = [(start, ms) for name, start, ms, width, height, _ in data["canvas"]
               if name == "toBlob" and width == height == 320]
    for gap in slow:
        begin = data["start"] + gap["offset"]
        end = begin + gap["game"]
        gap["coverOverlap"] = max([0] + [min(end, t+ms) - max(begin, t) for t, ms in exports])
    return {"exportsAtLeast50ms": len(exports), "maxRecordedMs": max((ms for _,ms in exports), default=None)}


def main(folder):
    sends = [{}, {}]
    for line in (folder / "server.log").read_text().splitlines():
        if line.startswith("SEND "):
            _, i, stamp, now, buffered = line.split()
            sends[int(i)][int(stamp)] = int(now)
    for i in range(2):
        data = json.loads((folder / f"client{i}.json").read_text())
        network = dict(json.loads((folder / f"network{i}.json").read_text()))
        pairs = list(zip(data["samples"], data["samples"][1:]))
        end = data["start"] + len(data["modes"]) * data["period"]
        slow = [interval(data, sends[i], network, a, t, b, u) | {"offset": t-data["start"]}
                for (a,t),(b,u) in pairs if u-t >= 1000 and t < end]
        art = covers(data, slow) if "canvas" in data else None
        print(json.dumps(dict(client=i, adapter=data["adapter"], lost=data["lost"], slow=slow, art=art,
                              results=analyze(data,sends[i],network))))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
