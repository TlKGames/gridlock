// No cut-off text on the front screens (docs/PLAN.md "Front-menu once-over"). Opens the front end in
// this machine's own Chrome (or Edge), headless, at a desktop, a small laptop and a phone size,
// makes a character with the longest name allowed, and walks every screen the menus reach (not
// into a game, nothing deleted). On each screen, and through every value an option row can take,
// it lists any row label, value, heading, card title, news line or text box placeholder that doesn't
// fit (ellipsized or clipped), the menu running into the news card, the credit or the character
// card, and the title menu needing a scroll (with an invite link's row on top too). Joining or starting a game is stubbed out, so a public game going doesn't end the walk.
// `npx tsx scripts/front-labels.ts [url]`, default http://localhost:5244/?mute (a running server:
// `npm run play`, or a worktree's own on its port).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROADMAP } from '../src/client/roadmap';

const url = process.argv[2] ?? 'http://localhost:5244/?mute';
const SIZES = [
  { name: 'desktop', width: 1280, height: 800, mobile: false },
  { name: 'wide laptop', width: 1366, height: 768, mobile: false },
  { name: 'laptop', width: 1024, height: 700, mobile: false },
  { name: 'small', width: 800, height: 600, mobile: false },
  { name: 'landscape', width: 844, height: 390, mobile: true },
  { name: 'phone', width: 390, height: 844, mobile: true },
  { name: 'short portrait', width: 320, height: 568, mobile: true },
  { name: 'short landscape', width: 568, height: 320, mobile: true },
  { name: 'compact landscape', width: 740, height: 360, mobile: true },
];
const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const exe = process.env.CHROME ?? BROWSERS.find((b) => existsSync(b));
if (!exe) { console.log('no Chrome or Edge found (set CHROME=path)'); process.exit(1); }

const PORT = 9334;
const profile = mkdtempSync(join(tmpdir(), 'gridlock-labels-'));
const chrome = spawn(exe, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--headless=new',
  '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => { chrome.kill(); setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500); });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A walk that's gone this long (ms) without reaching a new screen is stuck. */
const STUCK = 30_000;
let page = '';
for (let i = 0; i < 50 && !page; i++) {
  await sleep(200);
  try { page = ((await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[]).find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? ''; } catch { /* starting */ }
}
if (!page) { console.log('the browser did not start'); process.exit(1); }
const ws = new WebSocket(page);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const waiting = new Map<number, (v: any) => void>();
const events: ((m: { method: string }) => void)[] = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(String(e.data));
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)!(m.result ?? m.error); waiting.delete(m.id); } else for (const f of events) f(m);
});
const send = (method: string, params: object = {}) => new Promise<any>((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr: string) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
};
await send('Page.enable');
// This check measures the menus independently of the live 3D background.
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  Object.defineProperty(window, '__front', { configurable: true, set(front) {
    front.backdrop.start = async () => front.backdrop.opening.reveal('steady');
    Object.defineProperty(window, '__front', { value: front });
  }});
` });

// Runs in the page: the walk. `__front` is the front end's dev hook (client/lobby.ts).
const WALK = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // The front end can still be starting (a dev server's slower to serve it).
  for (let i = 0; i < 200 && !window.__front; i++) await wait(50);
  const { menu, f } = window.__front;
  // Never off into a game (a public one listed, or one of theirs).
  f.join = () => {}; f.create = () => {};
  for (let i = 0; i < 200 && !f.character() && menu.screen?.title !== 'New character'; i++) await wait(50);
  // A character with a name as long as names go (the builder opens on a first visit).
  if (menu.screen.title === 'New character') {
    menu.rows.find((r) => r.label === 'Name').input.change('Maximilian Thorn');
    menu.rows.find((r) => r.label === 'Walk style').act();
    const styles = new Set();
    for (let i = 0; i < 9; i++) {
      styles.add(menu.rows[0].value());
      for (let j = 0; j < 2; j++) {
        menu.step(1, 1);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      menu.step(0, 1);
    }
    if (styles.size !== 9 || menu.rows[1].value() !== 'Walk') throw Error('Incomplete walk preview');
    menu.step(0, -1);
    menu.pop();
    menu.rows.find((r) => r.label === 'Create character').act();
    for (let i = 0; i < 200 && (!f.character() || menu.screen.title); i++) await wait(50);
    await wait(500);
    if (f.character()?.look.gait !== 'limp') throw Error('Gait missing from created character');
  }
  document.querySelector('.fr-dialog button[type=button].fr-button')?.click();
  if (!f.character() || menu.screen.title || menu.paused) throw Error('Expected active title with a character');
  await document.fonts.ready;
  const style = document.createElement('style');
  style.textContent = '#front * { animation: none !important; transition: none !important; }';
  document.head.append(style);
  const out = [];
  const SEL = '#front .fr-row, #front .fr-label span, #front .fr-label small, #front .fr-value span, #front .fr-head, #front .fr-group, #front .fr-card h3, #front .fr-who b, #front .fr-news b, #front .fr-news li';
  // Labels may wrap onto a second line, no further.
  const lines = (e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight));
  // A news line runs past the bottom of its card.
  const clipped = (e) => { const c = e.closest('.fr-news'); return !!c && e.getBoundingClientRect().bottom > c.getBoundingClientRect().bottom + 1; };
  const cut = () => [...document.querySelectorAll(SEL)].filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1
      || (e.matches('.fr-label span, .fr-label small') && lines(e) > 2) || (e.matches('li') && clipped(e))))
    .map((e) => JSON.stringify(e.matches('.fr-row') ? e.querySelector('.fr-label span')?.textContent + ' (row)' : e.textContent));
  // An empty text box's placeholder wider than the box.
  const pen = document.createElement('canvas').getContext('2d');
  const boxes = () => [...document.querySelectorAll('#front .fr-box')].filter((b) => {
    if (!b.offsetParent || b.value || !b.placeholder) return false;
    const s = getComputedStyle(b);
    pen.font = s.font; pen.letterSpacing = s.letterSpacing;
    return pen.measureText(b.placeholder).width > b.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1;
  }).map((b) => JSON.stringify(b.placeholder) + ' (placeholder)');
  // The menu running into a card beside or under it.
  const box = (e) => e && e.offsetParent ? e.getBoundingClientRect() : null;
  const meets = (a, b) => a && b && a.width && b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const overlaps = () => {
    const col = box(document.querySelector('#front .fr-col'));
    const credit = document.querySelector('#front .fr-credit');
    const issues = [];
    if (col && col.height < 100) issues.push('less than one menu row and heading visible');
    if (box(credit)) {
      const first = credit.querySelector('.first'), label = credit.querySelector('em');
      if (!credit.clientWidth || parseFloat(getComputedStyle(first).fontSize) < 16 ||
          parseFloat(getComputedStyle(label).fontSize) < 11) issues.push('title credit is too small');
      if (meets(col, box(first))) issues.push('the name covers the menu');
    }
    return issues.concat([['the news card', '#front .fr-news'], ['the character', '#front .fr-who']]
      .filter(([, q]) => meets(col, box(document.querySelector(q)))).map(([what]) => 'the menu runs into ' + what));
  };
  // The title screen's menu needing a scroll to reach its last rows (it shows no hint that it does).
  const scrolls = () => {
    const c = document.querySelector('#front .fr-col');
    return document.body.classList.contains('fr-title') && c && c.scrollHeight > c.clientHeight + 1
      ? ['the title menu scrolls, ' + (c.scrollHeight - c.clientHeight) + ' px of rows out of view'] : [];
  };
  // Each cut-off text once, with where it was first seen.
  const had = new Set();
  const note = (where) => { for (const t of [...cut(), ...boxes(), ...overlaps(), ...scrolls()]) if (!had.has(t)) { had.add(t); out.push(t + '  (' + where + ')'); } };
  // The title screen with an invite link's row on top too (its longest).
  f.invite = 'WXYZ';
  menu.refresh();
  await wait(450);
  note('Main, with an invite');
  const character = f.character;
  f.character = () => ({ ...character.call(f), last: { room: 'TEST' },
    games: [{ code: 'TEST', name: 'W'.repeat(24), mode: 'free', at: Date.now() }] });
  menu.refresh();
  if (!menu.rows.some(r => r.label === 'Continue') || menu.rows[0].label !== 'Join WXYZ')
    throw Error('Expected both invite and Continue');
  note('Main, invite and Continue');
  const key = key => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  const focused = index => {
    const col = box(menu.col), row = box(menu.els[index]);
    if (menu.top.sel !== index || !row || row.top < col.top - 1 || row.bottom > col.bottom + 1)
      throw Error('Title focus missed row ' + index);
  };
  key('End'); focused(menu.rows.length - 1);
  note('Main, last row focused');
  key('Home'); focused(0);
  // Feed the normal frame loop a synthetic stick, then restore polling.
  const poll = menu.pad.poll;
  let stick = 1;
  try {
    menu.pad.poll = () => { menu.pad.connected = true; menu.pad.ly = stick; };
    await new Promise(requestAnimationFrame); focused(1);
    note('Main, Continue focused');
    stick = -1;
    await new Promise(requestAnimationFrame); focused(0);
  } finally { menu.pad.poll = poll; }
  f.character = character;
  f.invite = '';
  menu.refresh();
  // Rows that would leave the front end (or open another tab), delete or keep something: not chosen.
  const SKIP = /^(Get an account back|Continue|Source code|Start game|Join|Delete|Create character|Save changes|Keep editing|Discard|Random name|Randomize)/;
  const seen = new Set();
  const expected = new Map(${JSON.stringify(ROADMAP.map(i => [i.title, 1 + i.progress.length]))});
  let visits = 0, otherVisits = 0;
  const visit = async (path) => {
    visits++;
    // The active roadmap shrinks as features move to What's New. Check each card
    // and its linked updates separately from the rest of the menu.
    const parts = path.split(' › ');
    if (parts[1] !== 'Roadmap' || parts.length < 3) otherVisits++;
    else {
      const card = parts[2];
      if (!expected.has(card)) throw Error('Unexpected roadmap card: ' + card);
      expected.set(card, expected.get(card) - 1);
    }
    window.__walkAt = path;
    await wait(35);
    note(path);
    const depth = menu.stack.length;
    for (let i = 0; i < menu.rows.length; i++) {
      const r = menu.rows[i];
      if (r.step && r.value && !r.off) {
        // Every value it can take (up to eight), then back where it was.
        const original = r.value();
        for (let k = 0; k < 8; k++) {
          menu.step(i, 1);
          note(path + ' › ' + r.label + ' = ' + r.value());
          if (r.value() === original) break;
        }
        for (let k = 0; k < 8 && r.value() !== original; k++) menu.step(i, -1);
      }
    }
    // Each archive heading was measured above. Expanding all of them redraws the entire archive each time.
    if (menu.screen.title === 'Every update') return;
    if (depth > 4 || ['Keyboard and mouse', 'Controller'].includes(menu.screen.title)) return;
    for (let i = 0; i < menu.rows.length; i++) {
      const r = menu.rows[i];
      const key = (menu.screen.title || 'Main') + '/' + r.label;
      if (r.label === f.character()?.name || !r.act || r.off || r.hold || r.input || SKIP.test(r.label) || seen.has(key) || r.back) continue;
      seen.add(key);
      menu.top.sel = i;
      r.act();
      // The title's What's new and Roadmap open a moment later if their code isn't in yet.
      if (depth === 1) for (let k = 0; k < 40 && menu.stack.length === depth; k++) await wait(50);
      if (menu.stack.length > depth) {
        await visit(path + ' › ' + (menu.screen.title || r.label));
        while (menu.stack.length > depth) menu.pop();
        await wait(10);
      } else if (menu.stack.length < depth) return; // it chose and went back (a character)
    }
  };
  await visit('Main');
  window.__visits = visits;
  for (const [card, remaining] of expected) {
    if (remaining !== 0) throw Error('Incomplete roadmap walk: ' + card + ' (' + remaining + ' missing)');
  }
  if (otherVisits < 28) throw Error('Incomplete non-roadmap walk: ' + otherVisits);
  return out;
})()`;

let total = 0;
for (const s of SIZES) {
  await send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: 1, mobile: s.mobile });
  if (s === SIZES[0]) {
    await send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
    const loaded = new Promise<void>((r) => events.push((m) => { if (m.method === 'Page.loadEventFired') r(); }));
    await send('Page.navigate', { url });
    if (await Promise.race([loaded.then(() => false), sleep(30_000).then(() => true)])) { console.log(`FAIL ${s.name}: ${url} didn't load (is the server up?)`); process.exit(1); }
    events.length = 0;
    await sleep(800);
  } else await sleep(250);
  let found: string[];
  // However many screens there are (the roadmap's items each have one), the walk only fails for time
  // when it stops getting anywhere: no new screen in STUCK.
  let walking = true;
  const stuck = async (): Promise<never> => {
    let at = '', since = Date.now();
    for (;;) {
      await sleep(2000);
      if (!walking) return new Promise<never>(() => {});
      const now = String(await evaluate('window.__walkAt'));
      if (now !== at) { at = now; since = Date.now(); } else if (Date.now() - since > STUCK) throw new Error(`stuck for ${STUCK / 1000} s`);
    }
  };
  try {
    found = await Promise.race([evaluate(WALK), stuck()]);
  } catch (e) {
    console.log(`FAIL ${s.name}: the walk broke at ${await evaluate('window.__walkAt')}: ${(e as Error).message}`);
    total++;
    continue;
  } finally {
    walking = false;
  }
  console.log(await evaluate('window.__visits'), 'screens visited');
  const uniq = [...new Set(found)];
  total += uniq.length;
  console.log(`${uniq.length ? 'FAIL' : 'ok  '} ${s.name} ${s.width}x${s.height}: ${uniq.length ? `${uniq.length} cut off` : 'everything fits'}`);
  for (const f of uniq) console.log('       ' + f);
}
ws.close();
process.exit(total ? 1 : 0);
