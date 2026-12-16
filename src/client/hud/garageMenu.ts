// The tuning garage's lists (hud/paintGarage.ts shows them): its headings for this car, and under
// one its parts, each with what it costs or that the car has it already (shared/garage.ts).
import type { CarMods, CarPart, GarageHeading, VehicleSpec } from '../../shared/packs';
import { fitted, has, menuFor, partsFor } from '../../shared/garage';

export interface Row {
  label: string;
  /** Right-hand side: a price, Fitted, Owned, or › for a list under it. */
  right: string;
  blurb?: string;
  heading?: GarageHeading;
  /** The color chips (a new coat). */
  colors?: boolean;
  part?: CarPart;
  fitted?: boolean;
  owned?: boolean;
  /** Can't afford it. */
  short?: boolean;
}

export const money = (n: number): string => '$' + n.toLocaleString('en-US');

/** The garage's headings this car has something under. */
export function topRows(spec: VehicleSpec, pit = false): Row[] {
  return menuFor(spec).filter((h) => !pit || !h.paint).map((h) => ({ label: h.name, right: '›', heading: h }));
}

/** A heading's rows: a new coat (Paint), then its parts. */
export function headingRows(spec: VehicleSpec, h: GarageHeading, mods: CarMods | undefined, cash: number, paintPrice: number): Row[] {
  const rows: Row[] = [];
  if (h.paint) rows.push({ label: 'Color', right: '›', colors: true, blurb: `A new coat, the bodywork knocked out too: ${money(paintPrice)}.` });
  for (const slot of h.slots) {
    const on = fitted(spec, mods, slot);
    for (const part of partsFor(spec, slot)) {
      const own = has(mods, part);
      rows.push({ label: part.name, part, blurb: part.blurb, fitted: part === on, owned: own, short: !own && cash < part.price,
        right: part === on ? 'Fitted' : own ? 'Owned' : money(part.price) });
    }
    // A nitrous kit that's on: its bottle refilled (the server fills it when it's asked to fit it again).
    const left = mods?.nitro ?? 0;
    if (on?.nitro && left < on.nitro.seconds - 0.01) {
      rows.push({ label: 'Refill the bottle', part: on, right: money(on.nitro.refill), short: cash < on.nitro.refill,
        blurb: `${Math.round((left / on.nitro.seconds) * 100)}% left in the bottle.` });
    }
  }
  return rows;
}
