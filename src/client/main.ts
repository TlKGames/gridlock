// Boot: installs the universe's packs and browser assets, and only then loads the front end and
// game, whose modules read the packs when they load. Remember the last played universe/calendar;
// an explicit ?u=id still overrides it. This visual bookmark never changes a server save.
import { installUniverse } from '../shared/packs';
import { loadUniverse } from '../universes';
import { setDaysPerMonth } from '../shared/calendar';
import { titleUniverse, titleWorld } from './front/lastWorld';
import { loadClientAssets } from '../universes/client';
import { setAssets } from './assets';
import { loadAt } from './front/loadBar';

void (async () => {
  loadAt(0.06);
  const id = titleUniverse(location.search);
  const [u, assets] = await Promise.all([loadUniverse(id), loadClientAssets(id)]);
  loadAt(0.2);
  installUniverse(u);
  setAssets(assets);
  const preview = titleWorld();
  setDaysPerMonth(preview.dpm);
  document.documentElement.dataset.splashSeason = preview.season;
  document.documentElement.dataset.splashWorld = id;
  document.documentElement.style.setProperty('--splash-world-name', JSON.stringify(u.name));
  await import('./lobby');
})().catch((error: unknown) => {
  console.error('The front end could not start', error);
  const loading = document.getElementById('loading')!;
  loading.textContent = 'Gridlock could not start. Reload the page to try again.';
  loading.hidden = false;
});
