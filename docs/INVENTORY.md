# Inventory

The default carry grid is 5×4. The loader repacks the four legacy pockets into that grid.
Drag a loose container into a larger grid and use its labeled section below the backpack.
Loaded bags can be packed, worn and removed intact. A bag cannot go inside itself or a descendant.
A path can contain up to three bags, including the worn pack. Moving a bag moves its contents, and the weight includes each item once.
Gifts, sales and pickups require room for the entire pack within that limit.
Older overpacked saves move excess bags to free space when possible. If there is no room, unpack the inner bags before moving the outer pack.
Drops require dry ground. A dropped gun keeps its remaining round count, even when empty.

- **Main hand** accepts a fishing rod. Drag one there or double-click it. Configure the equipped rod in Reel Deal on the phone. Double-click it again to put it away.
- **Guns live in the grid.** Every gun is a grid item with a size (pistol 2×1, rifle 5×2). Only guns in
  an equip slot can be used: **Primary**, **Secondary** (long guns), **Holster** (pistols), **Melee**,
  **Throwable**. Number keys 1-5 pick those slots; Z / X cycle them; fists are always there. Ammo stays
  loaded in each gun (no ammo boxes). One of each kind of gun: picking up or buying another adds its
  ammo to the one you have, including one inside a loose bag. A transfer of a whole bag containing a duplicate gun is refused so its contents stay together.
- **Capacity is space, not weight.** Pockets are a small fixed grid (RULES.pockets). A **rig** and a
  **backpack** are wearable items (packs ItemSpec.container) with grids of their own, bought or found.
  Weight is still shown, but it no longer limits anything.
- **Walking over things still picks them up** (auto-placed in the first space they fit, rotated if they
  must); a gun goes to an empty matching slot first, a rig or backpack is worn if that slot is free.
- **I** opens it (Tab stays the scores); on a controller, the **touchpad**. The phone's Bag icon opens it
  too, for touch.

## Rules carried over

- Bought (over a counter or paid for in a trade) is kept on death; found is left on the body, marked on
  the map. A found rig or backpack that still holds bought things stays on you.
- Busted: found guns (not melee) and found contraband are taken. Anything bought is never taken, by a
  death or a bust: the player owns it (the user's rule).
- The character's gear is saved in the browser with the rest of its progress (lobby/characterStore.ts
  saveProgress), so a rejoin or a server restart brings it all back.
- Each owned property or home you live in has a separate stash (RULES.stashGrid). At a shared entrance, choose the apartment above the inventory grid or cycle with LB or L1. Only the selected grid is shown.

## Screen

Equipment on the left, pockets / rig / backpack in the middle, the stash (or nobody) on the right.
Drag to move (R rotates on hover or during a drag), double-click to use or equip, right-click for the rest (use,
equip, split, drop, give or offer to a player beside you), Ctrl-click to send it across to the stash.
Controller: D-pad moves the cursor, A picks up / puts down, X uses, Y rotates, B closes.

## Item models and packing

Give each new inventory item a model in meters, viewed along the Z axis. The counter, bag and ground pickup share this model. Run `node scripts/test-all.mjs item-models` to check all installed item packs. A dropped item lies on its broad side. Tiny objects are enlarged to a minimum span of 14 cm on the ground for visibility.

The inventory uses rectangular bounds that include the tilt of each part. Ordinary gear uses 16 cm per cell. Rods pack into five sections and cues into three. Weapons use a separate packing scale. The same calculation runs on the client and server. Legacy cell sizes are used to recover full saves when the new footprint cannot fit. A recovered item uses its new size on the next move.

## Code

- `src/shared/gearGrid.ts`: sizes and grid geometry, shared so the client can preview a drop.
- `src/server/game/items/gear.ts`: a player's gear (slots + grids), placing, moving, saving.
- `src/server/game/items/gearGuns.ts`: guns in gear, and the ped's usable weapons built from the slots.
- `src/client/hud/inventory/`: the screen.
