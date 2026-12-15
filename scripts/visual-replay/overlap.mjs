// A shared second needs multiple visible moving frames on both pages.
// Never infer rendering from browser lifetimes or fill gaps between callbacks.
function active(session) {
  const counts = new Map()
  for (const pass of Object.values(session.passes)) {
    for (const frame of pass.frames) {
      if (
        frame.visibilityInterrupted ||
        !Number.isFinite(frame.startedAt) ||
        !(frame.interval > 0 && frame.interval < 1000 && frame.calls > 0)
      )
        continue
      const second = Math.floor(frame.startedAt / 1000)
      counts.set(second, (counts.get(second) ?? 0) + 1)
    }
  }
  return new Set([...counts].filter(([, n]) => n >= 2).map(([second]) => second))
}

export function overlap(left, right) {
  const a = active(left),
    b = active(right)
  const shared = [...a].filter((second) => b.has(second)).sort((x, y) => x - y)
  let longest = 0,
    current = 0,
    last
  for (const second of shared) {
    current = second === last + 1 ? current + 1 : 1
    longest = Math.max(current, longest)
    last = second
  }
  return {
    leftSeconds: a.size,
    rightSeconds: b.size,
    sharedSeconds: shared.length,
    longestSharedStreak: longest,
  }
}
