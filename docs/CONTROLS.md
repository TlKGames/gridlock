# Controls

Keyboard/mouse and controller each have two layouts (`src/client/game/layouts.ts`):

- **Default**: laid out the way big open-world action games lay out their controls. It is fixed
  and can't be rebound.
- **Custom**: the player's own. It starts as the classic GRIDLOCK set (the `keys`/`button` fields in
  `controls.ts` and `gamepad.ts`), and only the player changes it.

Choosing Default never touches Custom. Switching back finds Custom exactly as it was. Custom can
also copy Default in (to tweak from there) or reset to the classic set. Both of those need a hold.

The keyboard and the controller each pick their own layout. The choice is stored in
`gridlock.layout.v1`. Custom keys stay in `gridlock.controls.v11` and Custom buttons in
`gridlock.pad.v2`, where they always were.

**First run:** a browser with anything of ours in it (characters, rebinds, settings, the changelog
read) is a returning player and starts on **Custom**, so nobody's controls change under them. A new
player starts on **Default**.

When an action is added later, a saved Custom map gets its classic keys, minus any key the player
has already given to something that could clash.

The layout is switched in Settings › Controls and in the in-game Esc › Controls pane.

## Keyboard and mouse

Default only differs from the classic set where the classic set was off-convention. Movement,
Space/Shift, F/E, R, Tab, M, T and the mouse are already where players expect them.

| Group | Action | Default | Classic (Custom's start) |
|---|---|---|---|
| On foot | Move | W A S D / arrows | same |
| | Jump | Space | same |
| | Sprint | Left Shift | same |
| | Call your car / horse | H | same |
| | Pack or throw a snowball | G | same |
| Car | Accelerate / brake-reverse / steer | W S A D / arrows | same |
| | Handbrake | Space | same |
| | Horn / siren / music | H | same |
| | Gallop | Left Shift | same |
| | Hitch / unhitch | G | same |
| | Next radio station | Q, . | same (was R) |
| | Previous radio station | , | same (was Q) |
| Helicopter | Forward / back / turn | W S A D / arrows | same |
| | Climb / descend | Space / Left Shift | same |
| Tank | Turret left / right (the mouse also points it) | [ / ] | same (was , / .) |
| Weapons | Fire / swing | Left click | same |
| On foot | Crouch (hold or Accessibility toggle) | Left Ctrl, Right Ctrl | same |
| On foot | Shelter near cover (hold; Aim to peek) | C | same |
| | Aim (hold) | Right click | same |
| | Reload | R | same |
| | Previous / next weapon | Z / X | same |
| General | Action: get in/out, shops, property | **F**, E | E, F |
| | Chat | T, Enter | same |
| | City map | M | same |
| | Scores (hold) | Tab | same |
| | Phone | P | same |
| | Inventory | I | same |
| | View: top-down, first person, chase | \ | same |

In first person the mouse turns the head (the pointer is locked; click the game to lock it) and
W A S D move relative to where you look.

**Fixed in every layout:**

- 1–9, 0 pick a weapon.
- The mouse wheel switches weapon.
- The mouse points (always in a vehicle, and with Aim held on foot).
- In the top view the mouse moves the game's own reticle (no system pointer): it shows while the
  mouse moves and rests after about a second and a half still, and it names what's under it. A left
  click there inspects that person, car or building (the info card). On foot in the top view a gun
  only fires while you aim (the right mouse button, the left trigger or the right stick): there's
  no hip fire from above, on any fire button; with Aim held a left click fires.
- In first person and chase, left click always fires (or swings) and never inspects: from the hip, or
  aimed with the right mouse button held, which tightens the spread.
- The Action, tapped, talks or interacts on letting go (`game/actionHold.ts`). Held about half a
  second on foot, it shows the info card for whoever or whatever is under the crosshair (else
  whoever you're facing) instead, with a ring filling at the crosshair first; the card stays about
  three seconds after letting go. The same on the controller's Action button, in every view. Where a
  hold already means something (getting a downed player up, build mode, a menu, in a vehicle) the
  Action works on the press as before. Touch keeps its action chip.
- Esc pauses and closes whatever's open.
- Build mode ("Place" on a thing in your bag, game/build.ts): E or a left click puts it down, R turns
  it, Esc or a right click is done. On the controller: the Action button puts it down, X turns it, B
  is done. E beside a thing of yours picks it up.

Why these choices:

- **Radio on Q.** Radio cycling sits on the left hand, away from WASD fingers. Q is otherwise unused
  in a vehicle. R stays reload only, so Reload never changes station. Reload works in a vehicle too
  (a driver fires one-handed), so nothing in a car may share its key. The classic set had the radio
  on R; a Custom map saved like that loses R from the radio on load, and if that leaves it no key it
  takes Q and . (Previous ,, the turret [ and ], where those were still the old classic keys).
- **Brackets for the tank turret.** Comma and period were the classic turret keys, which left no
  pair for the radio. The mouse is the main turret control, and the brackets are a nudge.
- **F first for Action.** F is the "enter vehicle / interact" key the genre has trained people on.
  E stays as the second slot.

## Controller (standard mapping, Xbox names / PlayStation names)

The sticks and triggers are the same in every layout:

- On foot: left stick moves, right stick aims, RT fires (from the hip on its own, tighter with LT), LT held is Aim (as the right mouse button:
  the view closes in and the crosshair goes strong, from above, in first person and in the chase
  view; with the right stick let go you keep facing the same way as you walk).
- In a car: RT accelerates, LT brakes or reverses, the left stick steers and the right stick aims a
  drive-by.
- In a helicopter: RT flies forward, LT flies back, the left stick turns and the right stick aims the
  guns.
- In a tank: the right stick points the turret.

| Group | Action | Default | Classic (Custom's start) |
|---|---|---|---|
| On foot | Jump | **X / Square** | A |
| | Sprint (click to run) | L3 | same |
| | Call your car / horse | **A / Cross** | B |
| Car | Handbrake | **A / Cross** | A |
| | Horn | L3 | same |
| | Gallop | **X / Square** | B |
| | Hitch / unhitch | **Touchpad** (PlayStation only) | X |
| | Next radio station | **D-pad down** | D-pad up |
| | Previous radio station | unbound | D-pad down |
| Helicopter | Climb / descend | A / **X / Square** | A / B |
| Weapons | Fire / swing (as well as RT) | RB | same |
| | Reload | **B / Circle** | X |
| | Previous / next weapon | D-pad left / right | same |
| General | Action: get in/out, shops, property | Y / Triangle | same |
| | City map | View / Share | same |
| | Scores (hold) | D-pad down | same |
| | Pause menu | Menu / Options | same |
| | Phone | **D-pad up** | LB |
| | Inventory | **LB / L1** | Touchpad (PlayStation only) |
| | View: top-down, first person, chase | R3 | same |

Why these choices:

- **Sprint on L3, click to run.** Click the left stick and you run until you let the stick go (or
  click again), the way shooters do it, so your thumb stays free for the face buttons. Jump stays on
  X; in a car, A stays the handbrake and L3 is the horn.
- **Call your car on A.** A is free on foot with sprint on the stick.
- **Reload on B, everywhere.** It's the reload button the genre uses, and a driver or pilot fires
  one-handed, so B reloads in a vehicle too. Descending in a helicopter is X.
- **Radio on D-pad down in a vehicle.** The big driving games put it on the D-pad. D-pad down is
  scores on foot; in a vehicle it's the next station. Every other car button is taken, so the previous
  station is left for Custom. A Custom map copied from the old Default (the radio and descending on
  B) moves them to these buttons on load.
- **Phone on D-pad up.** This is the genre's phone button. D-pad left and right switch weapons.
- **Inventory on LB.** The classic layout used the touchpad, which an Xbox-style pad doesn't have, so
  inventory was unreachable there. LB works on every pad.
- **View on R3.** Changing the camera is a stick click in most third-person games.
- **Hitch on the touchpad.** Hitching is rare and done stopped, so it gave up the stick clicks. An Xbox-style pad has
  no touchpad: use Custom (classic X) to hitch there.

The only button shared between overlapping contexts is D-pad down. A vehicle takes it from Scores
on purpose (`game/input.ts`).

## Touch (phones and tablets)

No gamepad is drawn. A thumb on the screen makes a stick where it lands (client/game/touch.ts), and
a key, the mouse or a controller turns touch off until the next touch.

| | Top-down | First person | Chase view |
|---|---|---|---|
| Left thumb on foot | walk where it points; push past the edge to run | walk the camera's way | walk the camera's way |
| Right thumb on foot | drag to aim and fire, tap to fire once | drag to look | drag to look |
| Fire | right thumb | fire button (tap, hold, drag to look) | fire button |
| Left thumb driving | point where to go; behind the car on the move is a handbrake turn | steering stick: up gas, down brake then reverse, across steers on a curve | gas and brake only (up and down) |
| Right thumb driving | rest it for the handbrake; drag to aim and fire | rest it for the handbrake; drag to look | steers left and right; pull it down for the handbrake |

Taps: the radar opens the map, the weapon readout switches weapons, the action chip (bottom right)
gets in, out and through doors. The top row holds pause, the phone, chat and the camera button,
which cycles top-down, first person and the chase view. Driving: game/pointDrive.ts (top-down),
game/analogDrive.ts (behind the car).

## Every action has a button

Every rebindable keyboard action (`ACTIONS`) and controller action (`PAD_ACTIONS`) has a binding in
both Default layouts, except the previous radio station on the controller (above). Nothing that
could apply at the same time shares one, apart from the D-pad down share above
(`scripts/controls-clash.ts` checks). The classic controller set still has hitching and Reload both
on X; the two only meet when you're stopped beside a trailer or wagon.

Not on the controller, on purpose:

- **Chat** needs typing.
- **Aim** is the right stick, and the camera follows it.
- **Turret left / right** is the right stick.
- **Weapon number keys and mouse wheel** are covered by D-pad left / right.

Inspect is the Action held (above), so it works on the controller too; a left click in the top view
also inspects.

### Fullscreen, crouching and aim assist

Open **Settings → Graphics → Fullscreen** from the title or pause menu. In browsers that grant keyboard capture, tap **Esc** to open or close the game menu while staying fullscreen. Switch Fullscreen off in Graphics, or hold Esc to use the browser’s exit. If the setting reads **On · browser controls Esc**, the browser handles the Escape key.

Crouch toggles by default. Tap and release either Ctrl key before moving, then tap it again to stand. **Settings → Accessibility → Toggle crouch** switches between toggle and hold. In windowed play or without keyboard capture, Hold uses an available non-modifier binding, usually **J**. Ctrl+W can close a windowed tab.

**Settings → Controls → Aim assist** defaults to **Controller and touch**, which gives mouse and keyboard manual aim. Choose **Off** for manual aim on every device or **All inputs** to enable assistance for the mouse as well.
