// A phone, either way up: the front end's own layout (front/phone.css), with no 3D figure beside
// the menus (front/portrait.ts) — the character rides in a small card instead, and the phone draws
// one city, not a city and a figure. The query matches the one phone.css is written for.
export const PHONE = '(max-width: 760px), (max-height: 540px)';

const query = typeof matchMedia === 'function' ? matchMedia(PHONE) : null;

export function isPhone(): boolean { return !!query?.matches; }

/** Keeps body.fr-phone in step with the window, calling `changed` when it flips. */
export function watchPhone(changed: () => void): void {
  const apply = () => document.body.classList.toggle('fr-phone', isPhone());
  apply();
  query?.addEventListener('change', () => { apply(); changed(); });
}
