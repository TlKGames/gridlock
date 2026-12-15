// The game's menu (the menu action, or Start), in the bar games' box (hud/menuModal.ts). It opens on
// a list: Resume, Map, Character, Online, Settings, Leave game. Character shows your money, cars,
// places and record; Online the room code, invites and the game rules (hud/menuOnline.ts); Settings
// a tab per page of settings (hud/menuSettings.ts), the bumpers or a click changing tab. Back goes
// up a level; Leave game asks first. The game keeps running behind it.
import { FELONIES } from '../../shared/packs';
import type { Sound } from '../audio/sound';
import type { Input } from '../game/input';
import type { QualityGovernor } from '../game/quality';
import { PAGES, type SettingsHost, type SettingsPage } from '../game/settingsRegistry';
import { controlsPart } from './controlsScreen';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';
import { monthLengthRows, onlineRows, type OnlineDeps } from './menuOnline';
import { markerRows, settingsRows } from './menuSettings';
import type { PerformancePanel } from './performancePanel';

export interface MenuDeps extends OnlineDeps {
  menu: MenuModal; sound: Sound; quality: QualityGovernor; performance: PerformancePanel; input: Input; leave: () => void;
  /** What you've been busted for (the record), and everything you've done (stats). */
  record: () => Record<string, number>; stats: () => Record<string, number>;
  /** Opens the city map (the menu closes first). */
  map: () => void;
  /** What the Character page shows. */
  character: () => { name: string; cash: number; bank: number; cars: number; places: number };
}

/** Counts by crime, in CRIMES pack order, leaving out the ones at none (`none`: what an empty list says). */
function tallyHtml(counts: Record<string, number>, none: string): string {
  const rows = FELONIES.filter((f) => counts[f.kind]).map((f) => `<kbd>${counts[f.kind]}</kbd><span>${f.label}</span>`);
  return rows.length ? `<div class="keys">${rows.join('')}</div>` : `<div class="field">${none}</div>`;
}

const escape = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

function characterHtml(d: MenuDeps): string {
  const c = d.character();
  const stat = (k: string, v: string, cls = '') => `<div><small>${k}</small><b class="${cls}">${v}</b></div>`;
  return `<div class="mm-who"><h3>${escape(c.name)}</h3><div class="mm-stats">${stat('Cash', money(c.cash), 'cash')}${stat('Bank', money(c.bank))}${stat('Cars', String(c.cars))}${stat('Places', String(c.places))}</div></div>
    <div class="mm-group">Record</div>${tallyHtml(d.record(), 'Clean: never busted for anything')}
    <div class="mm-group">Stats</div>${tallyHtml(d.stats(), 'Nothing yet')}`;
}

type Page = 'home' | 'character' | 'online' | 'monthLength' | 'settings' | 'markers' | 'performance';
/** The home list's rows, in order (where back lands). */
const HOME: Page[] = ['home', 'home', 'character', 'online', 'settings', 'performance'];

export function openMenu(d: MenuDeps): void {
  const { menu, input } = d;
  const host: SettingsHost = { sound: d.sound, quality: d.quality, performance: d.performance };
  const controls = controlsPart(menu, input);
  let page: Page = 'home';
  let tab: SettingsPage = 'gameplay';
  const go = (p: Page, at = 0) => { controls.stop(); page = p; menu.open(render, at); };
  const home = (from: Page) => go('home', Math.max(0, HOME.indexOf(from)));
  const online = onlineRows(d, () => go('monthLength', d.settings()?.daysPerMonth ?? 0));
  const backToLength = () => go('online', Math.max(0, online().filter(r => !r.disabled && (r.value || r.onClick)).findIndex(r => r.name === 'Days per month')));
  const markersAt = () => settingsRows('hud', { menu, host, controls, markers: () => {} }).findIndex((r) => r.name === 'Compass markers') + 1;

  const homeRows = (): MenuRow[] => [
    { name: 'Resume', onClick: () => menu.close() },
    { name: 'Map', onClick: () => { menu.close(); d.map(); } },
    { name: 'Character', onClick: () => go('character') },
    { name: 'Online', onClick: () => go('online') },
    { name: 'Settings', onClick: () => go('settings', 1) },
    ...(d.performance.enabled ? [{ name: 'Performance details', onClick: () => go('performance') }] : []),
    { name: 'Leave game', gap: true, onClick: () => menu.ask('Leave this game?', 'Leave', d.leave, 'Stay') },
  ];

  function render(): MenuContent {
    switch (page) {
      case 'home': return { title: 'Menu', closeText: '✕', rows: homeRows() };
      case 'performance': return {
        title: 'Performance details', closeText: 'Back', back: () => home('performance'),
        html: `<pre class="performance-details">${escape(d.performance.details)}</pre>`, rows: [],
      };
      case 'character': return { title: 'Character', closeText: 'Back', back: () => home('character'), html: characterHtml(d), rows: [] };
      case 'online': return { title: 'Online', closeText: 'Back', back: () => home('online'), rows: online() };
      case 'monthLength': return { title: 'Days per month', closeText: 'Back', back: backToLength, rows: monthLengthRows(d, backToLength) };
      case 'markers': return { title: 'Compass markers', closeText: 'Back', back: () => go('settings', markersAt()), rows: markerRows(menu) };
      case 'settings': return {
        title: 'Settings', subtitle: tab === 'controls' ? controls.notice() : '', closeText: 'Back', back: () => home('settings'),
        tabs: PAGES.map(([p, label]) => ({ label, active: p === tab, onClick: () => { controls.stop(); tab = p; menu.refresh(); } })),
        rows: settingsRows(tab, { menu, host, controls, markers: () => go('markers', 0) }),
      };
    }
  }
  menu.open(render);
  menu.onClose = controls.stop;
}
