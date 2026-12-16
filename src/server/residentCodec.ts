// Abbreviate the fixed resident, job and identity fields. Free-form maps,
// ownership keys and the distinction between null and absent stay intact.
const keys: Record<string, string> = {
  conditions: 'c', household: 'h', identity: 'i', profession: 'p', archetype: 'a', haunt: 't',
  outings: 'o', occupiedLot: 'l', commuteVin: 'v', surname: 's', role: 'r',
  age: 'g', job: 'j', deceased: 'd', moved: 'm', pickupVin: 'u',
};
const job = { lot: 'l', start: 's', duration: 'd', role: 'r', post: 'p', title: 't', travelMinutes: 'm', firm: 'f' };
const identity = { name: 'n', gender: 'g' };
type Dictionary = Record<string, string>;
const reverse = (dict: Dictionary): Dictionary =>
  Object.fromEntries(Object.entries(dict).map(([name, key]) => [key, name]));
const names = reverse(keys), jobNames = reverse(job), identityNames = reverse(identity);

function translate(row: object, dict: Dictionary): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(row)) {
    const dest = Object.hasOwn(dict, key) ? dict[key] : key;
    if (Object.hasOwn(out, dest)) throw new Error('Duplicate resident field');
    out[dest] = (row as Record<string, unknown>)[key];
  }
  return out;
}

/** A resident as saved. Not their walk under way (on load they're where their day has them) nor their
 *  outings (planned again from who they are, where they live and work: game/outings.ts setOutings):
 *  together about a third of a save, and redrawn all the time. */
export function encodeResident(row: object): string {
  const out = translate(row, keys);
  delete out.walk; delete out.o;
  for (const key of ['j', 'side']) if (out[key]) out[key] = translate(out[key] as object, job);
  if (out.i) out.i = translate(out.i as object, identity);
  return JSON.stringify(out);
}

export function expandResident(row: object): object {
  const out = translate(row, names);
  for (const key of ['job', 'side']) if (out[key]) out[key] = { ...translate(out[key] as object, jobNames) };
  if (out.identity) out.identity = { ...translate(out.identity as object, identityNames) };
  return { ...out };
}
