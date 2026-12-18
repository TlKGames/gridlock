// Replay New Game and Online actions with a local clipboard and no lobby.
import assert from 'node:assert/strict';
import { gamesScreen } from '../src/client/front/screens/games';
import type { Front, NewGame } from '../src/client/front/context';
import { onlineRows } from '../src/client/hud/menuOnline';
import { cleanSettings, type RoomSettings } from '../src/shared/roomSettings';
import { LANDMARKS } from '../src/shared/landscape';

let copied = '';
Object.assign(globalThis, { location: new URL('https://example.invalid'), fetch: async () => new Response(null, {status: 503}) });
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { async writeText(value: string) { copied = value; } } } });

const views = ['Top-down view', 'First-person view', 'Third-person view'];
for (const last of views) {
  let settings!: RoomSettings;
  const screen = gamesScreen({
    character: () => null, menu: { resub() {} },
    create: (g: NewGame) => { settings = g.settings!; },
  } as unknown as Front);
  const row = (label: string) => screen.rows().find(r => r.label === label)!;
  row('Layout').step!(1);
  row('City seed').input!.change!('0');
  for (const view of views.filter(v => v !== last)) row(view).step!(1);
  row(last).step!(1);
  assert.equal(row(last).value!(), 'On');
  row('Start game').act!();
  assert.deepEqual(settings, cleanSettings(settings));
  assert.equal([settings.viewTop, settings.viewFirst, settings.viewChase].filter(Boolean).length, 1);

  settings = cleanSettings({ region: 'southwest' }, settings);
  const online = onlineRows({
    code: 'ABCD', settings: () => settings, privacy: () => ({ host: true, public: false }),
    calendarDay: () => 0, setPublic() {}, setSetting(patch) { Object.assign(settings, patch); },
  }, () => {});
  const rule = (name: string) => online().find(r => r.name === name)!;
  assert(rule(last).disabled);
  const locked = rule(last).value;
  assert(locked?.kind === 'toggle');
  locked.set(false);
  assert.equal([settings.viewTop, settings.viewFirst, settings.viewChase].filter(Boolean).length, 1);
  const other = rule(views.find(view => view !== last)!).value;
  assert(other?.kind === 'toggle');
  other.set(true);
  assert(!rule(last).disabled);

  const region = rule('US region').value;
  assert(region?.kind === 'select' && region.text === 'Southwest');
  rule('City seed').onClick!();
  assert.equal(copied, '0');
  const recipe = rule('Map recipe');
  const generation = settings.landscape.generation!;
  assert.equal(recipe.fixed, 'Mid-Atlantic · v' + generation.version);
  recipe.onClick!();
  for (const part of ['City seed 0', 'Mid-Atlantic', 'Generator v' + generation.version, 'Elevation 65%',
    'Coastal curves 100%', 'River bends 100%', ...generation.omit!.map(k => LANDMARKS[k])]) assert(copied.includes(part), part);
}
console.log('Menu rules passed for all three last-camera choices and seed 0 with a changed climate');
