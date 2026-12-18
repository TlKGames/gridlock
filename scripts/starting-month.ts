// Headless check of a new game's starting month (the create screen's Starting month): the room's
// calendar starts in that month, so the season, the weather's odds and (midwinter) snow on the ground
// are that month's from the first minute, on its 1st; it's saved with the room; a room opened with no
// month (or the usual one) starts as games always have, and a create request with none (or junk)
// starts in the real-world month, on the 1st. And the host's Days per month: a 14- and a 30-day
// game roll their months over on their own day, the season and weather with them; the players are
// told; it's saved with the game, and an older save keeps the universe's. `npx tsx scripts/starting-month.ts`
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';

// Each group constructs several complete Bayhaven worlds. Run the groups in fresh processes
// so the test also fits the default Node heap on a developer laptop.
const group = process.argv[2];
if (!group) {
  for (const name of ['seasons', 'creation', 'saved', 'live']) {
    const run = spawnSync(process.execPath, ['--import', 'tsx', process.argv[1], name], { stdio: 'inherit' });
    if (run.status !== 0) process.exit(run.status ?? 1);
  }
  process.exit(0);
}
const { Room } = await import('../src/server/room');
const { Lobby } = await import('../src/server/lobby');
const { loadRoom, saveRoom, slotText } = await import('./saveStore');
const { hi } = await import('./players');
const { calendarDayOf, calendarFor, calendarSpec, dateOf, realMonth, seasonOf, setDaysPerMonth } = await import('../src/shared/calendar');
const { climateOdds } = await import('../src/server/game/systems/weather');
const { WEATHER_KINDS } = await import('../src/shared/world/weather');
const { PROTOCOL_VERSION } = await import('../src/shared/protocol');
const { RULES, UNIVERSE } = await import('../src/shared/packs');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
type World = InstanceType<typeof Room>['world'];
const monthOf = (w: World) => dateOf(w.calendarDay, w.gameMinutes).month;
const name = (m: number) => calendarSpec().months[m - 1];

try {
  // A room opened with no month (the checks): as every game has started (the universe's month, a
  // fair sky, bare streets). A player's new game always has one: see the lobby's below.
  const start = calendarSpec().start.month;
  if (group === 'seasons') {
    const usual = new Room('MUSU', RULES.citySeed);
    usual.stop();
    check(monthOf(usual.world) === start && usual.world.calendarShift === 0, `a room with no month: starts in ${name(start)}, as before`);
    check(usual.world.weather.to === 0 && usual.world.snow.ground === 0, 'and with the usual fair start and no snow');
    // The usual month chosen: the same start.
    const same = new Room('MSAM', RULES.citySeed, undefined, start);
    same.stop();
    check(same.world.calendarShift === 0 && same.world.weather.to === 0, `${name(start)} chosen: exactly the usual start`);

    // January: winter, its weather, snow lying.
    const jan = new Room('MJAN', RULES.citySeed, undefined, 1);
    jan.stop();
    const d = dateOf(jan.world.calendarDay, jan.world.gameMinutes);
    check(d.month === 1 && d.day === 1 && d.season === 'winter', `January chosen: ${d.day} ${name(d.month)}, ${d.season}`);
    check(jan.world.gameDay === usual.world.gameDay && jan.world.gameMinutes === usual.world.gameMinutes, 'the week and the clock are the usual ones (only the calendar moves)');
    const kind = WEATHER_KINDS[jan.world.weather.to];
    check((climateOdds(jan.world)[kind] ?? 0) > 0, `the sky starts with January's weather (${kind})`);
    check(jan.world.snow.ground > 0 && jan.world.snow.depth.every((x) => x > 0), 'snow already lies on the streets and off them');
    const { setSnow, snowWire } = await import('../src/server/game/systems/roadSnow');
    const { REGIONS } = await import('../src/shared/regions');
    const { startCalendarWeather, startInMonth } = await import('../src/server/game/systems/startingMonth');
    const { snowLiesIn } = await import('../src/shared/world/weather');
    const w = usual.world;
    for (const region of Object.keys(REGIONS) as (keyof typeof REGIONS)[]) {
      w.settings.region = region;
      for (let m = 1; m <= 12; m++) {
        startInMonth(w, m);
        setSnow(w, 0);
        startCalendarWeather(w);
        const expected = REGIONS[region].cold && snowLiesIn(m, dateOf(w.calendarDay, 0, w.calendar).season);
        assert.equal(w.snow.ground > 0, expected, region + ' ground month ' + m);
        assert.ok(w.snow.depth.every(x => (x > 0) === expected), region + ' streets month ' + m);
      }
    }
    console.log('ok   regional snow cover on streets and ground across all months');
    setSnow(jan.world, 5);
    await jan.persist();
    check(loadRoom('MJAN')?.calendarShift === jan.world.calendarShift, 'the month is saved with the room');
    const reopened = new Room('MJAN', RULES.citySeed, undefined, 7);
    reopened.stop();
    check(monthOf(reopened.world) === 1, 'reopened, it keeps its own month (a month sent then is ignored)');

    assert.equal(reopened.world.snow.ground, 30);
    assert.equal(snowWire(reopened.world, {} as import('../src/server/game/entities').Player)?.[0], 30);
    assert.ok(reopened.world.snow.field.live && reopened.world.snow.depth.every(x => x === 0));
    console.log('ok   saved 15 inches of ground snow restored on first snapshot without refilling the streets');

    // Midsummer: no snow, summer's weather.
    const jul = new Room('MJUL', RULES.citySeed, undefined, 7);
    jul.stop();
    check(monthOf(jul.world) === 7 && dateOf(jul.world.calendarDay).season === 'summer' && jul.world.snow.ground === 0, 'July chosen: summer, no snow');
    // March: snow in its odds, but spring: no cover laid (only a winter month starts under snow).
    const mar = new Room('MMAR', RULES.citySeed, undefined, 3);
    mar.stop();
    check(monthOf(mar.world) === 3 && mar.world.snow.ground === 0, 'March chosen: spring, no snow lying yet');

  }

  // Through the lobby: a create request's month reaches the new room; junk is ignored.
  class FakeWs extends EventEmitter {
    OPEN = 1; readyState = 1; bufferedAmount = 0; got: { t: string; room?: string; reason?: string }[] = [];
    send(data: string) { this.got.push(JSON.parse(data)); }
    ping() {}
    close() {}
    terminate() { this.readyState = 3; }
  }
  // Calendar scenarios deliberately open several worlds from one peer in seconds. Admission
  // limits are checked separately by audit-core/audit-lobby; do not throttle the fifth scenario.
  const lobby = new Lobby({ limits: { maxRooms: 8, maxStartingRooms: 2, opensPerMinute: 100, opensPerPeerPerMinute: 100 } });
  const rooms = (lobby as unknown as { rooms: Map<string, { room: InstanceType<typeof Room> }> }).rooms;
  const expectWelcome = (ws: FakeWs, code: string) => {
    const rejection = ws.got.find((m) => m.t === 'reject');
    assert.equal(rejection, undefined, `Lobby rejected ${code}: ${rejection?.reason ?? 'unknown reason'}`);
    assert.ok(ws.got.some((m) => m.t === 'welcome' && m.room === code), `No welcome for ${code}`);
    assert.ok(rooms.has(code), `No loaded world for ${code}`);
  };
  const create = async (who: string, code: string, month: unknown, days?: unknown, got?: FakeWs['got'], keep?: FakeWs, settings?: object) => {
    const ws = keep ?? new FakeWs();
    lobby.attach(ws as never);
    ws.emit('message', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, universe: UNIVERSE.id, ...hi(who), room: code, create: true, month, days, settings }));
    await new Promise((r) => setTimeout(r, 50));
    expectWelcome(ws, code);
    const room = rooms.get(code)?.room;
    room?.stop();
    got?.push(...ws.got);
    // Release this city's connection and room once its handshake has been captured.
    if (!keep) { ws.emit('close'); rooms.delete(code); }
    return room;
  };
  if (group === 'creation') {
    const gulf = await create('Gulf', 'MGUL', 1, 14, undefined, undefined, { region: 'gulf' });
    assert.ok(gulf && gulf.world.settings.region === 'gulf');
    assert.equal(gulf.world.snow.ground, 0);
    assert.ok(gulf.world.snow.depth.every(x => x === 0));
    console.log('ok   Classic Gulf Coast uses the host climate before January weather starts');
    const firstHost = new FakeWs();
    const dec = await create('Frost', 'MDEC', 12, undefined, undefined, firstHost);
    const dd = dec && dateOf(dec.world.calendarDay, dec.world.gameMinutes);
    check(!!dd && dd.month === 12 && dd.day === 1, `a create request for December starts the game on ${dd?.day} ${name(dd?.month ?? 0)}`);
    // No month picked: the real-world month, on its 1st, with that month's season (and, a winter month
    // with snow in its odds, snow lying).
    const now = realMonth();
    const none = await create('Today', 'MNOW', undefined);
    const nd = none && dateOf(none.world.calendarDay, none.world.gameMinutes);
    check(!!nd && nd.month === now && nd.day === 1 && nd.season === seasonOf(now), `no month picked: the real month, ${nd?.day} ${name(nd?.month ?? 0)} (${nd?.season})`);
    // (A lobby's room has ticked a moment: the clock's moved, the day hasn't.)
    check(!!none && none.world.gameDay === 0, 'and the week is the usual one (only the calendar moves)');
    if (none) {
      const odds = climateOdds(none.world), sky = WEATHER_KINDS[none.world.weather.to];
      check((odds[sky] ?? 0) > 0 || (now === start && none.world.weather.to === 0), `the sky starts with ${name(now)}'s weather (${sky})`);
      const snowy = now !== start && seasonOf(now) === 'winter' && ((odds.snow ?? 0) > 0 || (odds.blizzard ?? 0) > 0);
      check(snowy === none.world.snow.ground > 0, `snow lying only in a snowy winter month (${none.world.snow.ground > 0 ? 'snow' : 'bare streets'})`);
    }
    const junk = await create('Odd', 'MJNK', 13);
    check(!!junk && monthOf(junk.world) === now && dateOf(junk.world.calendarDay).day === 1, `a month that isn't one starts in the real month (${name(now)}) too`);
    // Joining someone's game with a month: theirs stands.
    const ws = new FakeWs();
    lobby.attach(ws as never);
    ws.emit('message', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, universe: UNIVERSE.id, ...hi('Visitor'), room: 'MDEC', create: false, month: 6 }));
    await new Promise((r) => setTimeout(r, 50));
    expectWelcome(ws, 'MDEC');
    check(monthOf(dec!.world) === 12, 'joining a game never changes its month');
    ws.emit('close'); firstHost.emit('close'); rooms.delete('MDEC');
    // A layout rebuild retains the saved date, not the real-world month. Missing games fail closed.
    const savedDay = calendarDayOf(2027, 5, 17, calendarFor(0));
    saveRoom('MOLD', { version: 19 /* last incompatible city layout */, universe: UNIVERSE.id,
      seed: RULES.citySeed, gameMinutes: 875, gameDay: 37, calendarShift: savedDay - 37,
      settings: { daysPerMonth: 0 } as never, owners: [], profiles: {} });
    for (const code of ['MOLD', 'MNEW']) {
      const back = new FakeWs();
      lobby.attach(back as never);
      back.emit('message', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, universe: UNIVERSE.id, ...hi(`Back${code}`), room: code, resume: true }));
      await new Promise((r) => setTimeout(r, 50));
      if (code === 'MNEW') {
        check(back.got.some(m => m.t === 'reject') && !rooms.has(code), 'Continue with no save refuses to create a replacement world');
      } else {
        expectWelcome(back, code);
        const room = rooms.get(code)!.room; room.stop();
        check(room.world.calendarDay === savedDay && room.world.calendar.daysPerMonth === 0,
          'Continue after a save-version change preserves May 17 and the actual calendar');
        check(room.world.gameMinutes >= 875 && room.world.gameMinutes < 876, 'the saved afternoon clock is preserved too');
      }
      back.emit('close'); rooms.delete(code);
    }
  }
  if (group === 'saved') {
    // Days per month, the host's pick (shared/calendar.ts DAYS_PER_MONTH): a 14-day game started in
    // November. Its 14th is still November, the 15th is 1 December: winter, and the holiday month.
    const got: FakeWs['got'] = [];
    const landscape={elevation:100,coast:25,river:0};
    const g14 = await create('Fortnight', 'MDFN', 11, 14, got, undefined, {landscape,daysPerMonth:14});
    assert.deepEqual(g14?.world.city.landscape,landscape);
    assert.deepEqual((got.find(m=>m.t==='welcome') as {landscape?:unknown})?.landscape,landscape);
    if (g14) {
      const w = g14.world, on = (k: number) => dateOf(w.calendarDay + k, 0, w.calendar);
      const first = on(0), d14 = on(14 - 1), d15 = on(14);
      check(w.calendar.daysPerMonth === 14 && first.month === 11 && first.day === 1, `a 14-day game starts on ${first.day} ${name(first.month)}`);
      check(d14.month === 11 && d14.day === 14 && d15.month === 12 && d15.day === 1 && d15.season === 'winter', `its 14th is ${d14.day} ${name(d14.month)}, its 15th ${d15.day} ${name(d15.month)} (${d15.season})`);
      w.gameDay += 14;
      const usualDec = new Room('MDWK', RULES.citySeed, undefined, 12);
      usualDec.stop();
      check(JSON.stringify(climateOdds(w)) === JSON.stringify(climateOdds(usualDec.world)), 'and the weather turns to December\'s with it');
      const welcome = got.find((m) => m.t === 'welcome') as { dpm?: number } | undefined;
      check(welcome?.dpm === 14, `the players are told it's a 14-day game (${welcome?.dpm}), so their date and seasons match`);
      // The page's calendar, set from that: the same date.
      setDaysPerMonth(welcome?.dpm);
      check(dateOf(w.calendarDay).month === 12 && dateOf(w.calendarDay).day === 1, 'the page\'s calendar reads the same date');
      setDaysPerMonth(undefined);
      await g14.persist();
      check(loadRoom('MDFN')?.settings?.daysPerMonth === 14, 'the month\'s length is saved with the game');
      const legacy = JSON.parse(slotText('MDFN', 'current')!);
      delete legacy.settings.daysPerMonth;
      legacy.daysPerMonth = 14;
      saveRoom('MDFN', legacy);
      const back = new Room('MDFN', RULES.citySeed, undefined, 3, 30);
      back.stop();
      assert.deepEqual(back.world.city.landscape,landscape);
      check(back.world.calendar.daysPerMonth === 14 && dateOf(back.world.calendarDay, 0, back.world.calendar).month === 12, 'reopened, it keeps its own (a length sent then is ignored)');
      // A game saved before month lengths were recorded used seven days.
      const save = JSON.parse(slotText('MDFN', 'current')!);
      delete save.daysPerMonth;
      delete save.settings.daysPerMonth;
      delete save.settings.landscape;
      saveRoom('MDFN', save);
      const old = new Room('MDFN', RULES.citySeed);
      old.stop();
      assert.deepEqual(old.world.city.landscape,{elevation:65,river:100,coast:100});
      check(old.world.calendar.daysPerMonth === 7, 'a room saved before month settings keeps its seven-day calendar');
    } else check(false, 'a 14-day game');
    // A 30-day game: the 30th is still the month it started in, the 31st the next.
    const g30 = await create('Monthly', 'MDTH', 6, 30);
    if (g30) {
      const w = g30.world, d30 = dateOf(w.calendarDay + 29, 0, w.calendar), d31 = dateOf(w.calendarDay + 30, 0, w.calendar);
      check(d30.month === 6 && d30.day === 30 && d31.month === 7 && d31.day === 1 && d31.season === 'summer', `a 30-day game: ${d30.day} ${name(d30.month)}, then ${d31.day} ${name(d31.month)}`);
    } else check(false, 'a 30-day game');
  }
  if (group === 'live') {
    const host = new FakeWs(), guest = new FakeWs();
    const actual = await create('Host', 'MCAL', 1, undefined, undefined, host, { daysPerMonth: 0 });
    if (!actual) throw Error('Missing room');
    const world = actual.world;
    world.gameDay += 30;
    lobby.attach(guest as never);
    guest.emit('message', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, universe: UNIVERSE.id, ...hi('Visitor MCAL'), room: 'MCAL' }));
    await new Promise((r) => setTimeout(r, 50));
    expectWelcome(guest, 'MCAL');
    actual.stop(); // (the lobby's join starts it ticking again)
    const savedMinutes = world.gameMinutes, beforeDay = world.gameDay;
    const welcome = guest.got.find(m => m.t === 'welcome') as { cd?: number; dpm?: number } | undefined;
    check(welcome?.cd === world.calendarDay && welcome?.dpm === world.calendar.daysPerMonth,
      'a joining player gets the current room date and calendar with the welcome, before loading the city');
    guest.emit('message', JSON.stringify({ t: 'settings', settings: { daysPerMonth: 7 } }));
    check(dateOf(world.calendarDay, 0, world.calendar).day === 31, 'a guest cannot shorten January');
    host.emit('message', JSON.stringify({ t: 'settings', settings: { daysPerMonth: 14 } }));
    const changed = dateOf(world.calendarDay, 0, world.calendar);
    check(changed.month === 1 && changed.day === 14 && world.gameDay === beforeDay && world.gameMinutes === savedMinutes,
      'host switches a live room and clamps January 31 to January 14 without moving the underlying game day or time');
    const latest = guest.got.filter(m => m.t === 'settings').at(-1) as { cd?: number; settings?: { daysPerMonth?: number } } | undefined;
    check(latest?.settings?.daysPerMonth === 14 && latest.cd === world.calendarDay, 'other players receive the new calendar and matching day together');
    host.emit('message', JSON.stringify({ t: 'settings', settings: { daysPerMonth: 9 } }));
    await actual.persist();
    check(loadRoom('MCAL')?.settings?.daysPerMonth === 9 && dateOf(world.calendarDay, 0, world.calendar).day === 9,
      'a custom nine-day length is applied to the live room and saved');
    host.emit('message', JSON.stringify({ t: 'settings', settings: { daysPerMonth: 0 } }));
    await actual.persist();
    const reopenedActual = new Room('MCAL', RULES.citySeed, undefined, 6, 7);
    reopenedActual.stop();
    check(reopenedActual.world.calendar.daysPerMonth === 0 && dateOf(reopenedActual.world.calendarDay, 0, reopenedActual.world.calendar).day === 9,
      'a saved actual calendar survives a reopen with a different requested length');
    guest.emit('close'); host.emit('close'); rooms.delete('MCAL');
    // Junk: the universe's length.
    const odd = await create('Odd days', 'MDXX', 6, 32);
    check(odd?.world.calendar.daysPerMonth === calendarSpec().daysPerMonth, 'a length that isn\'t offered: the universe\'s');
  }
} finally { /* nothing on disk */ }

console.log(failures ? `${failures} check(s) failed` : 'all starting month checks passed');
process.exit(failures ? 1 : 0);
