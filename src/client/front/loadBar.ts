// Title work can finish after a join starts. Only the latest load owns the artwork's bar.
let current = 0;
let at = 0;

function show(f: number): void {
  at = Math.min(1, f);
  document.getElementById('fr-opening')?.style.setProperty('--load', at.toFixed(3));
}

function milestones(owner: number) {
  return (f: number): void => {
    if (owner === current && f > at) show(f);
  };
}

/** The title's milestones, including delayed city frames. */
export const loadAt = milestones(current);

export function loadToward(toward: number, share = 0.04): void {
  if (toward > at) loadAt(at + (toward - at) * share);
}

/** Each join gets its own milestones, even on retry. */
export function loadStart(f = 0): (progress: number) => void {
  const advance = milestones(++current);
  show(f);
  return advance;
}
