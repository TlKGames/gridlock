// Uniform-grid spatial hash for moving entities, rebuilt every tick.
const CELL = 16;
const STRIP = 16; // Adjacent columns in one row share a lookup.
const DIM = 2048;
// A direct table for the first 4096 m square. Offshore cells, upper floors
// and larger cities use the sparse map with identical traversal order.
const COLUMNS = 16, ROWS = 256;
export const sameCell = (x: number, y: number, xx: number, yy: number) =>
  Math.floor(x / CELL) === Math.floor(xx / CELL) && Math.floor(y / CELL) === Math.floor(yy / CELL);

interface RowStrip<T> {
  key: number;
  slot: number;
  mask: number;
  cells: T[][];
}

export class SpatialHash<T extends { id: number }> {
  private grid: (RowStrip<T> | undefined)[] = new Array(COLUMNS * ROWS);
  private strips = new Map<number, RowStrip<T>>();
  private active: RowStrip<T>[] = [];
  private spare: RowStrip<T>[] = [];

  // Sparse strips include every upper floor and elevated transit line.
  // Snapshots also ask for empty lines every frame. Track their occupied
  // column range, independently of the dense street grid.
  private sparseMin = Infinity;
  private sparseMax = -Infinity;

  clear(): void {
    this.sparseMin = Infinity;
    this.sparseMax = -Infinity;
    // A room rebuilds twice per tick. Retain the map entries where the same
    // street is still occupied, and recycle a strip after one empty rebuild.
    let kept = 0;
    for (const strip of this.active) {
      if (!strip.mask) {
        if (strip.slot >= 0) this.grid[strip.slot] = undefined;
        else this.strips.delete(strip.key);
        this.spare.push(strip);
        continue;
      }
      this.active[kept++] = strip;
      for (let bits = strip.mask; bits; bits &= bits - 1) {
        const column = 31 - Math.clz32(bits & -bits);
        // Pop releases entity references without discarding small backing arrays.
        const cell = strip.cells[column];
        while (cell.length) cell.pop();
      }
      strip.mask = 0;
    }
    this.active.length = kept;
  }

  insert(e: T, x: number, y: number): void {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
    const block = Math.floor(i / STRIP), key = j * DIM + block;
    const slot = j >= 0 && j < ROWS && block >= 0 && block < COLUMNS ? j * COLUMNS + block : -1;
    if (slot < 0) {
      this.sparseMin = Math.min(this.sparseMin, block);
      this.sparseMax = Math.max(this.sparseMax, block);
    }
    let strip = slot >= 0 ? this.grid[slot] : this.strips.get(key);
    if (!strip) {
      strip = this.spare.pop() ?? { key, slot, mask: 0, cells: [] };
      strip.key = key;
      this.active.push(strip);
      strip.slot = slot;
      if (slot >= 0) this.grid[slot] = strip;
      else this.strips.set(key, strip);
    }
    const column = i & (STRIP - 1);
    strip.mask |= 1 << column;
    (strip.cells[column] ??= []).push(e);
  }

  /** Visits occupied cells in row and column order. Callers check the exact distance. */
  query(x: number, y: number, r: number, fn: (e: T) => void,
      position?: (e: T) => { x: number; y: number }, radius2 = Infinity): void {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL);
    const j0 = Math.floor((y - r) / CELL), j1 = Math.floor((y + r) / CELL);
    const first = Math.floor(i0 / STRIP), last = Math.floor(i1 / STRIP);
    if ((first >= COLUMNS || last < 0) && (first > this.sparseMax || last < this.sparseMin)) return;
    // Single-cell pedestrian contacts need no strip masks.
    if (!position && i0 === i1 && j0 === j1 && first >= 0 && first < COLUMNS && j0 >= 0 && j0 < ROWS) {
      const cell = this.grid[j0 * COLUMNS + first]?.cells[i0 & (STRIP - 1)];
      if (cell) for (let i = 0; i < cell.length; i++) fn(cell[i]);
      return;
    }
    const left = -1 << (i0 & (STRIP - 1)), right = (2 << (i1 & (STRIP - 1))) - 1;
    if (first >= 0 && last < COLUMNS && j0 >= 0 && j1 < ROWS && last - first <= 1) {
      // The 108 m oncoming check often straddles two strips. Join the
      // occupied bits for each row, still visiting the left strip first.
      const split = last !== first, mask = split ? left : left & right;
      const end = j1 * COLUMNS + first;
      for (let slot = j0 * COLUMNS + first; slot <= end; slot += COLUMNS) {
        const a = this.grid[slot], b = split ? this.grid[slot + 1] : undefined;
        let bits = a ? a.mask & mask : 0;
        if (b) bits |= (b.mask & right) << STRIP;
        while (bits) {
          const column = 31 - Math.clz32(bits & -bits);
          const cell = column < STRIP ? a!.cells[column] : b!.cells[column - STRIP];
          if (!position) {
            for (let i = 0; i < cell.length; i++) fn(cell[i]);
          } else {
            for (let i = 0; i < cell.length; i++) {
              const e = cell[i], pos = position(e);
              if ((pos.x - x) ** 2 + (pos.y - y) ** 2 <= radius2) fn(e);
            }
          }
          bits &= bits - 1;
        }
      }
      return;
    }
    for (let j = j0; j <= j1; j++) {
      const row = j >= 0 && j < ROWS ? j * COLUMNS : -1;
      for (let block = first; block <= last; block++) {
        const strip = row >= 0 && block >= 0 && block < COLUMNS
          ? this.grid[row + block] : this.strips.get(j * DIM + block);
        if (!strip) continue;
        let bits = strip.mask;
        if (block === first) bits &= left;
        if (block === last) bits &= right;
        while (bits) {
          const column = 31 - Math.clz32(bits & -bits);
          const cell = strip.cells[column];
          for (let i = 0; i < cell.length; i++) {
            const e = cell[i];
            if (position) {
              const b = position(e);
              if (!((b.x - x) ** 2 + (b.y - y) ** 2 <= radius2)) continue;
            }
            fn(e);
          }
          bits &= bits - 1;
        }
      }
    }
  }
}
