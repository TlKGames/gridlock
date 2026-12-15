// The front end's first screen (docs/FRONTEND.md): an invite link's game at the top, then Continue
// (when the character has a game to go back to), Games, Multiplayer, Characters, Account, Settings, What's new, Roadmap. Until there's a
// character, only Characters.
import { MODES } from '../../../shared/packs';
import { ago, card, type Front } from '../context';
import { gamesOf } from '../../lobby/characterStore';
import type { Screen } from '../menu';
import { accountScreen } from './account';
import { charactersScreen } from './characters';
import { gamesScreen } from './games';
import { multiplayerScreen } from './multiplayer';
import { roadmapSub } from '../../roadmap';
import { settingsScreen } from './settings';
import { news, unseen } from '../news';

/** What's new and the Roadmap come with the patch notes (front/news.ts), just after the menu: once
 *  they're in, choosing one opens it at once, as every other row does. */
type WhatsNew = typeof import('./whatsNew');
type Roadmap = typeof import('./roadmap');
let whatsNew: WhatsNew | null = null, roadmap: Roadmap | null = null;
export function loadInfoScreens(): Promise<unknown> {
  return Promise.all([import('./whatsNew').then((m) => (whatsNew = m)), import('./roadmap').then((m) => (roadmap = m))]);
}
const opened = <M>(have: M | null, load: () => Promise<M>, open: (m: M) => void) => {
  if (have) open(have); else void load().then(open);
};

export function mainScreen(f: Front): Screen {
  // The character you're playing as stands bottom right (front/portrait.ts), their name to its left
  // as an opening credit (front.css body.fr-title .fr-credit).
  const off = () => document.body.classList.remove('fr-title');
  return {
    title: '',
    enter: () => document.body.classList.toggle('fr-title', !!f.character()),
    cover: off,
    leave: off,
    rows() {
      const c = f.character();
      const later = 'Make a character first';
      const fresh = unseen();
      const games = c ? gamesOf(c) : [];
      // The game they were last in (their last spot's), under the name its host gave it.
      const last = c?.last?.room, lastGame = games.find((x) => x.code === last), lastName = lastGame?.name || `Game ${last}`;
      const mode = MODES.find((m) => m.id === lastGame?.mode)?.name;
      return [
        // A friend's invite link comes first (and has the focus): Enter takes you to their game.
        ...(f.invite && c ? [{
          label: `Join ${f.invite}`, sub: 'The game your invite link is for',
          act: () => f.join(f.invite),
          detail: () => card(`Game ${f.invite}`, ['You followed an invite to this game.', `You'll go in as ${c.name}.`]),
        }] : []),
        ...(c && last ? [{
          label: 'Continue', sub: mode ? `${lastName} · ${mode}` : lastName,
          act: () => f.join(last, true),
          detail: () => card('Continue', [`Back into ${lastName} (code ${last}), where ${c.name} left off${lastGame ? `, ${ago(lastGame.at)}` : ''}.`, lastGame?.private ? 'If everyone has left, the game opens again with you in it, private as you left it.' : 'If everyone has left, the game opens again with you in it, public in Multiplayer.']),
        }] : []),
        {
          label: 'Games', sub: !c ? later : games.length ? `${games.length} of yours, or start a new one` : 'Start a game of your own', off: !c,
          act: () => f.menu.push(gamesScreen(f)),
          detail: () => card('Games', ['The games you\'ve played in: who\'s there now. Pick one to go back in.', 'Or start one of your own: its name, mode, who can join and how many.']),
        },
        {
          label: 'Multiplayer', sub: c ? 'Public games, or join with a code' : later, off: !c,
          act: () => f.menu.push(multiplayerScreen(f)),
          detail: () => card('Multiplayer', ['Every public game going right now, and who is in it.', 'Got a code from a friend? Join with it here.']),
        },
        {
          // Everyone dead for good or inside (shared/hardcore.ts): the roster, with their cards.
          label: 'Characters', sub: c ? `Playing as ${c.name}` : f.characters().length ? 'Nobody free to play: make someone new' : 'Make your first character',
          act: () => (c || f.characters().length ? f.menu.push(charactersScreen(f)) : f.newCharacter()),
          detail: () => card('Characters', ['Up to five characters, each with their own cash, cars, record and respect.']),
        },
        {
          label: 'Account', sub: 'Your login and recovery code',
          act: () => f.menu.push(accountScreen(f)),
          detail: () => card('Account', ['Your characters are kept on the server, in this browser\'s account.', 'Its recovery code gets them back on another browser. Lose the code and the account can\'t be recovered.']),
        },
        {
          label: 'Settings', sub: 'Audio, graphics and controls',
          act: () => f.menu.push(settingsScreen(f)),
          detail: () => card('Settings', ['Volume, graphics quality, and your keys and controller buttons.', 'The menu in a game changes the same settings.']),
        },
        {
          // The notes arrive just after the menu (front/news.ts); the screen comes with them.
          label: 'What\'s new', sub: fresh ? `${fresh} new update${fresh === 1 ? '' : 's'}` : news()[0]?.title ?? '',
          act: () => opened(whatsNew, () => import('./whatsNew'), (m) => f.menu.push(m.whatsNewScreen(f.menu))),
          detail: () => card('What\'s new', news().slice(0, 3).map((e) => `${e.title} · ${e.pinned ? 'pinned' : e.date}`)),
        },
        {
          label: 'Roadmap', sub: roadmapSub(),
          act: () => opened(roadmap, () => import('./roadmap'), (m) => f.menu.push(m.roadmapScreen(f.menu))),
          detail: () => card('Roadmap', ['What\'s being worked on now, and what\'s planned for the game.']),
        },
      ];
    },
  };
}
