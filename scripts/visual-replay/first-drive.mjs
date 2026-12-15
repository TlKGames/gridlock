import assert from 'node:assert/strict'

// Use the same schedule on both builds. Reverse the order at the other resolution
// so the first exposure isn't always noon on Low.
export function schedule(sessions) {
  return [...sessions.filter(s => s.width === 1280), ...sessions.filter(s => s.width === 1920).reverse()]
    .map(s => ({ ...s, hours: s.width === 1280 ? [12, 22] : [22, 12] }))
}

export function driveGuard(source, hours, trace = false) {
  function change(from, to) {
    assert.equal(source.split(from).length, 2, 'Unexpected drive harness: ' + from)
    source = source.replace(from, () => to)
  }
  change('for (const hour of [12, 22])', 'for (const hour of ' + JSON.stringify(hours) + ')')
  change("  window.__forceTime = ${hour * 60};", '  window.__forceTime = ' + hours[0] * 60 + ';')
  // The first recorded driver frame otherwise disappears between setup and camera switches.
  change("        await sample(route[0], false);\n        for (const v",
    "        const entry = await sample(route[0]);\n        for (const v")
  change('out[key] = { switched, frames };', "out[key] = { switched, frames, ...(v === 'top' ? {entry} : {}) };")
  change('initialQuality, presetMs, setupMs, passes: out', `initialQuality, presetMs, setupMs,
    snapshotObservedMs: presetStart,
    titleRevealMs: performance.getEntriesByName('front:reveal')[0]?.startTime ?? null,
    passes: out`)
  if (!trace) return source
  change('const runs = audit ? 3 : 1;', 'const runs = 1;')

  // A separate fresh profile. Never install per-draw hooks in the timing matrix.
  change('    const pending = [];', `    const draw = r.renderBufferDirect, programs = new Map();
    let links = [], observed = new Map();
    r.renderBufferDirect = function(camera, scene, geometry, material, object, group) {
      const before = shaders;
      const result = draw.call(this, camera, scene, geometry, material, object, group);
      const program = r.properties.get(material).currentProgram;
      if (program) {
        if (!programs.has(program.id)) programs.set(program.id, program.cacheKey);
        if (!observed.has(program.id)) observed.set(program.id, material.id);
        if (before !== shaders) links.push({program:program.id, material:material.id,
          type:material.type, name:material.name, object:object.type, instanced:!!object.isInstancedMesh,
          calls:shaders-before});
      }
      return result;
    };
    const pending = [];`)
  change('      groundMs = shaders = shaderMs = 0;', `      groundMs = shaders = shaderMs = 0;
      observed.clear(); links = [];`)
  change('      if (query) pending.push({ query, frame });', `      const step = route.indexOf(m);
      if (step <= 1 || step === 37 || (step >= 71 && step <= 75) || (step >= 113 && step <= 117))
        frame.programMaterials = Array.from(observed);
      frame.links = links;
      if (query) pending.push({ query, frame });`)
  change('    passes: out', `    diagnosticOnly:true, programs:Object.fromEntries(programs), passes: out`)
  return source
}

// Keep the actual first-entry cost visible beside navigation and setup, even
// if a change merely shifted the delay into loading.
export function entryReport(session) {
  const entry = Object.values(session.passes)[0]?.entry
  assert(entry?.interval > 0 && Number.isInteger(entry.shaders), 'Missing first driver frame')
  const start = session.snapshotObservedMs + session.setupMs
  assert(Number.isFinite(start), 'Missing startup timing')
  return { start, interval: entry.interval, shaderCalls: entry.shaders, throughEntry: start + entry.interval,
    gpu: entry.gpu ?? null, interrupted: !!entry.visibilityInterrupted }
}

// The uploaded RTX 3080 run stalled at first-person steps 61–67 at noon.
// Validate all three passes and retain the actual samples, including shoulders.
export function highWindow(session, population) {
  assert(session.width === 1920 && session.height === 1080 && session.unmasked && session.software === false,
    'Expected 1080p hardware run')
  return [1, 2, 3].map(round => {
    const frames = session.passes['high-' + round + '-12-first']?.frames
    assert(frames?.length === 120, 'Missing High first-person pass')
    const window = frames.slice(55, 72).map((f, i) => {
      const step = i + 56
      assert(f.density === population[step] && f.interval > 0 && f.calls > 0, 'Wrong High replay sample')
      return { step, ...f }
    })
    const target = window.filter(f => f.step >= 61 && f.step <= 67)
    const complete = window.every(f => f.gpu > 0 && !f.visibilityInterrupted)
    return { round, complete, max: Math.max(...target.map(f => f.interval)),
      stalls: target.filter(f => f.interval > 100).length, window }
  })
}
