# How the GRIDLOCK team works

Several Claude sessions work on GRIDLOCK at once, each in its own role. This page is the shared
rulebook. Read it with CLAUDE.md, docs/SPRINT.md (who's on what, the integrator's batch and the
queue), docs/PLAN.md (the backlog; done items are in docs/PLAN-DONE.md), docs/PLAYTEST.md (how to play and test the game) and docs/ART.md (the art style guide).

## The flow now (the user's call, 2026-12-05: this overrides the steps below)

The user found the QA, tester and performance rounds too slow ("this is taking way too long") and
dropped them. Workers do the work:

1. The coordinator assigns an item to a worker or the artist.
2. The builder builds it on its branch and checks its own work: tsc, `npm run test:changed` plus
   any script its change touches, a muted look in the browser, and its own perf harness run if the
   change could cost frames or ticks.
3. The builder merges origin/staging into its branch once, checks it again, and sends "READY TO
   MERGE: <branch> <sha>" straight to the integrator, with a one-line copy to the coordinator. It
   doesn't keep re-merging staging while it waits (2026-12-06).
4. The integrator does the final merge, gives out the changelog id and any PROTOCOL_VERSION or
   SAVE_VERSION number, deletes the branch and reports the sha. It may test several READY branches
   together as one batch before they land.
5. CI green on staging is the gate. Branches: staging → `testing` → main (the user's call, 2026-12-05).
   The integrator fast-forwards `testing` to staging's tip after every staging update (the user's call,
   2026-12-05). `main` (what Railway deploys) follows every green staging push until the user says
   otherwise (the user, 2026-12-06). The integrator can't push main: it watches each staging push's CI
   and sends the coordinator "GREEN <sha>", and the coordinator pushes that sha to main. Older notes
   below that say "to main" mean this.

**GREEN and GREEN*.** "GREEN <sha>" means CI passed on that staging commit. Known CI flakes:
scripts/bums.ts and indoors, and since 2026-12-06 kids ("out front of it"), medics (an ambulance
stuck in traffic), rinks (no kid drawn) and revive (the medic kneel) fail now and then in CI but pass
on their own. A run whose only
failure is one of these, and which passes locally on that sha, counts as green: the integrator sends
"GREEN* <sha>" and names the flake. heavy-tow and tow-yards are skipped in the test manifest
(since 2026-12-04), so CI doesn't run them; npc-tow is back in every run since fixes/towing-checks.

The tester, QA/QC and performance sessions stand by and take no part unless the user asks for
them. The "Change sizes" and "The life of a feature" sections below are history.

## Handover (2026-12-06, end of day)
Every session has stopped; nothing is in flight. A new developer or session starts at docs/STATUS.md
"Start here", then docs/SPRINT.md "STATE" (open branches, flaky checks, the queue). The roles
below describe how the team ran; one developer can do the whole flow alone: check out the item's branch,
build it, run typecheck, the build and `npm run test:changed`, merge staging once, add the changelog
entry (next id; bump PROTOCOL_VERSION or SAVE_VERSION if needed), merge to staging, fast-forward
`testing`, and push main once GitHub's CI is green.

## One feature, then stop (the user, 2026-12-06)
The day's freeze was lifted late on 2026-12-06 for five builders on this computer (Workers A-E),
and Worker F and Artist 3 on the other computer are working again. Then the user ruled that when a
builder finishes its feature it stops: it sends READY and waits for the user's word before taking
anything else. The integrator keeps merging, and main keeps following each green build. Who is on
what, and who has stopped, is on docs/SPRINT.md "Now".

**Bayhaven only (the user, 2026-12-06).** New work and tests target Bayhaven; other universes only
have to compile. A failing check that only covers another universe goes to the coordinator and
doesn't block a merge.

## Save progress to git (the user, 2026-12-06)
Any session can be cut off without warning. Builders commit and push work-in-progress to their
branch after each meaningful step, with a handoff file on the branch at
docs/wip/<branch-with-dashes>.md (goal, done, next, gotchas, commands and tests to run). The handoff
is deleted in the READY commit, so it never reaches staging. A fresh session told "continue <branch>"
picks up from that file and git log.

## Checking out an item (the user, 2026-12-06)
"agents should checkout backlog items so that no other agents or computers don't pick up that
item". Before you write a line for an item, check it out; if someone already has it, don't touch
it. The checkout is the item's branch on origin: whoever creates it first owns the item, on any
computer.

1. Fetch and look: `git fetch origin` then `git ls-remote --heads origin <branch>`. If it prints a
   line, the item is taken: pick another or ask the coordinator.
2. Claim it by creating the branch on origin, create-only (this fails if anyone got there first):
   `git push --force-with-lease=refs/heads/<branch>: origin origin/staging:refs/heads/<branch>`
   (the empty value after the colon means "only if it doesn't exist yet").
3. If the push fails with "stale info" or "rejected", someone else has it. Stop, don't force it.
4. Work on that branch and push to it as you go. The integrator deletes it after merging, which
   frees the name.
5. Branch names come from the item: `feature/<item>`, `fixes/<item>`, `art/<item>` (the queue in
   docs/SPRINT.md shows the name). `git ls-remote --heads origin` lists everything checked out now.

The coordinator still hands items out and keeps docs/SPRINT.md current; the checkout is what stops
two agents, or two computers, starting the same thing.

## Roles

| Role | Does | Never does |
|---|---|---|
| **Coordinator** | Scrum master. Talks with the user (the product owner), runs the sprint board (docs/SPRINT.md), assigns work, routes hand-offs, turns every reported issue into a sprint or backlog item for the right agent, and keeps PLAN.md current. Pushes `main` on the integrator's "GREEN <sha>" | Builds features |
| **Workers A-E** | Build one roadmap item at a time on a feature branch, with the tests the change touches; each owns a group of items on docs/SPRINT.md | Merge to staging or main |
| **Artist** | Owns the look: Blender models, materials, textures, lighting, the style guide (docs/ART.md); builds a feature's art and reviews art the workers add | Gameplay code beyond what its art needs |
| **Artist 2** | Vehicles, garage parts and the props later features need (sleighs, the festive helicopter, the watch, rink pieces), to the style guide | Gameplay code beyond what its art needs |
| **Artist 3** (another computer, 2026-12-06) | Stopped; order done: the vehicle interiors overhaul (#467-#471), the rural buildings generated with the city builder (#475), window tint (#479). Before that, the rural and east-country models: trailer homes, barns, silos, junkyard, farmhouses, fences, corn, the prison buildings, the livestock auction. Brief: docs/ARTIST-3.md. Can't receive messages. Pushes its art directly to staging (trailer homes, farm buildings, fences, corn and the scarecrow came that way); the integrator reviews each push after the fact. Asks questions as GitHub issues titled "Artist 3: ..."; the coordinator relays answers through docs/ARTIST-3.md | Gameplay code beyond what its art needs; other artists' lanes |
| **Tester** | Plays a finished feature as a studio tester: the happy path, then tries to break it; files bugs with repro steps and, if it has one, a possible fix | Writes code of any kind |
| **QA/QC** | Reviews a feature for UX, UI, gameplay design, performance, art fit and code quality; reports each issue with where it is and, if it has one, a possible fix | Writes code of any kind, even a typo fix |
| **Performance** | Owns speed: measures (docs/PERF-BASELINE.md, with repeatable methods), diagnoses, sets budgets and guards them with cheap checks, builds dev-only perf tools, verifies fixes before and after, and reviews the performance side of other work. Findings go to the coordinator, who decides who fixes them and when | Fixes game code or art itself |
| **Integrator** | Merges this computer's branches into staging, fast-forwards `testing`, and sends the coordinator "GREEN <sha>" (or GREEN*) when a staging push's CI passes; numbers the changelog; cleans up branches. Reviews each of Artist 3's direct pushes to staging after the fact (budgets, the models.ts hook, tsc, the build) and puts any change request in docs/ARTIST-3.md. Also the team's lore and game expert: anyone can ask it about the story, cast, places, systems, where code lives and past decisions, and it keeps docs/GAME-GUIDE.md current | Builds features; does performance work; pushes `main` |
| **Coordinator 2** (team 2, second computer, 2026-12-06) | Project manager for team 2: talks with the user, checks out items (docs/TEAM.md "Checking out an item") and assigns them to Worker F, routes team 2's hand-offs | Writes code |
| **Integrator 2** (team 2, second computer, 2026-12-06) | Merges team 2's branches into staging, then fast-forwards `testing`; numbers the changelog; keeps team 2's rows on docs/SPRINT.md current; answers research questions about the code, lore and past decisions. Both integrators merge to staging, so each fetches right before merging and takes staging's latest changelog id + 1 (and PROTOCOL_VERSION / SAVE_VERSION + 1 if the branch bumps them) at merge time. Only Integrator 2 merges team 2's branches (Worker F's), once Coordinator 2 confirms the user has tested them; the other integrator leaves them alone | Builds features; touches `main` |
| **Worker F** (team 2, the other computer, 2026-12-06) | Builds one checked-out item at a time on its branch, with the checks the change touches; sends READY TO MERGE to Integrator 2. Ports 5256-5257. Done so far: trailer physics (#438-#440), default volume (#445), trailer wording (#450), rejoin starter kit (#456), starting month (#457) | Merges to staging or main |

## Change sizes

Every change goes through the process its size needs, no more (the user's rule: a small change
should take minutes, not hours). The coordinator sets the size when it assigns the work; a builder
who finds a change bigger or riskier than its size says so before going on.

- **Small:** text, wording, layout, CSS, a menu row, a few lines in one place, no server or save
  change. The builder makes it against its running dev server (Vite reloads in a second), runs tsc,
  takes one look, checks line endings and reports READY with the commit. The coordinator sends
  MERGE straight away. QA/QC and the tester see it in the next staging check, not as separate
  steps. No production build, no measurement runs, no extra scripts.
- **Straight to the integrator (the user's rule, 2026-12-05).** When a builder judges that a finished
  change doesn't need the tester or QA/QC (a color, wording, a label, a comment, a check script, a
  one-line fix whose effect it has seen itself), it sends "READY TO MERGE: <branch> <sha>" straight
  to the integrator (what changed, why it skips
  testing, what it checked). The builder still runs tsc, the checks its change touches and the
  line-ending check. The integrator reviews and merges as usual, tells the coordinator in its MERGED
  report, and may send it back for testing
  if it disagrees. Never for anything Medium or Large: saves, the server's rooms or economy,
  netcode or protocol, controls and input feel, new gameplay, or render cost.
- **Medium:** a normal feature or fix. The steps below, but QA/QC reads the code while the tester
  plays (in parallel, not one after the other), and only the builder runs the checks its change
  touches. QA/QC doesn't re-run tsc.
- **Large or risky:** saves and persistence, the server's rooms and economy, anything that could
  lose a player's things or progress, and render changes that need the performance guards. The full
  steps below, one after the other.

Checks are done once: the builder runs tsc and the scripts its change touches, the integrator runs
tsc at merge, and GitHub CI (typecheck, the production build and the check scripts the change
needs) runs on every push to staging and main. Nobody else repeats them. `npm run test:changed`
runs the checks a branch needs (those whose covered files changed since origin/staging).

## The life of a feature

1. **Assign.** The coordinator gives a worker one roadmap item, with the brief and any art needs.
   Art-heavy items go to the artist at the same time, on a branch of its own or the worker's.
2. **Build.** The worker cuts `feature/<item>` from origin/staging in its own worktree under
   T:\Dev (never C:), pushes the branch as it goes, and runs only the checks its change touches.
3. **Ready for test.** The worker reports to the coordinator: "READY FOR TEST: feature/<item>". The
   report lists what changed, how to reach it in the game (cheats, hooks, place), what it checked,
   and what it didn't.
4. **Test.** The tester plays it on the branch and reports PASS or a numbered bug list (steps,
   expected, actual, severity, and a possible fix if it has one). The coordinator sends the bugs
   back to the worker; the loop repeats.
5. **QA/QC.** On a pass, QA/QC reviews the branch and ends with "QA PASS" or "QA CHANGES" and a
   numbered list: what is wrong, where, and a possible fix if it has one. Only must-fixes go
   back to the branch, plus any bug the branch itself caused. Nice-to-haves, and older problems
   found along the way, go to the backlog (the user's rule).

The tester and QA/QC never write code: not fixes, not test scripts. Anything they find that
isn't part of the feature in hand goes to the coordinator, who puts it on the sprint board or
the backlog.
6. **Performance check.** A branch that touches render or art code (src/client/render, models,
   art/) gets a run of the performance agent's guards (scripts/perf-guard-draws.ts, and
   scripts/perf-guard.ts for server changes) before the coordinator sends MERGE. Over a limit
   means a fix or a decision from the coordinator, not a silent raise.
7. **Merge.** On QA PASS the integrator merges the branch into staging, gives its changelog entry
   the next id, runs tsc, pushes, fast-forwards the shared checkout and deletes the branch.
8. **Staging check.** After the merge, the tester plays the item's happy path on staging and QA/QC
   takes a short look at it there, so it's checked alongside everything else already merged. Each
   reports "STAGING OK" or bugs.
9. **To main.** Items go to main once they're cleared on staging; they don't wait for the end of the
   sprint (the user's rule). The integrator merges the newest staging commit at which every item is
   cleared, after tsc, a production build and the performance guards. An item still waiting for
   its staging check holds back only what landed after it.
10. **Done.** The coordinator tells the user what reached main and moves the worker to its next item.
   Workers don't sit idle while their feature is in test: they start the next item.

**Code review by the integrator (starts after the full code review in the backlog is done).**
Until then, the integrator works through the full code review whenever it has nothing else to do
(findings in docs/CODE-REVIEW.md, report only). A request that comes in meanwhile (a merge, a
release, a question) comes first: it gets to a stopping point, handles the request, then goes back
to the review (the user's rule).
From then on, before merging, the integrator reviews each branch's code against the team's
standards: best practices; no monolith files (about 300 lines); no duplicated code, methods,
classes or data; nouns and verbs (packs hold the nouns, the engine never names a pack's ids). It
reports "CODE OK" or "CODE CHANGES" with file:line to the coordinator, who sends changes back to
the branch's owner. Until then, QA/QC's review covers code quality.

All hand-offs go through the coordinator, which forwards them. Keep reports short, with the
first line saying what it is. The one exception is questions about the game: ask the integrator
directly (SendMessage to its session) about lore, characters, places, systems, where code lives or
what was decided. It answers short, with a file or doc section, and says whether something is the
user's decision (canon) or a session's invention (design). Check docs/GAME-GUIDE.md first.

## Branches and merging

- `staging` is where finished work lands. For now `main` follows every green staging push (see "The
  flow now" at the top): only the coordinator pushes main, on the integrator's "GREEN <sha>". Nobody
  else pushes to main. A milestone doesn't have to wait for the end of a sprint: once bug fixes or
  quality-of-life fixes are on staging, the coordinator can call one.
- **The first release (milestone 1) goes through a full release-candidate pass,** because staging
  is far ahead of main. After it, items go to main one by one through the staging check.
- **A milestone goes through a release-candidate pass.** The point is to catch features that
  work alone but break each other.
  1. The coordinator picks a staging commit and the integrator tags it `rc-<n>`. Merging into
     staging carries on meanwhile. Only the tagged commit goes to main.
  2. The tester plays the tagged build: a capped regression smoke test of about 20 minutes. It
     covers a new character, the first minutes of play, each feature merged since the last
     milestone (one happy path each), two players together, a save and rejoin, and a server
     restart.
  3. QA/QC reviews the same build as a whole: the changelog entries read right, menus and HUD
     agree with each other, and nothing new overlaps or clutters. Report only.
  4. The performance agent runs its guard checks on the tagged build against the budgets in
     docs/PERF-BASELINE.md.
  5. The integrator confirms tsc and a production build are clean.
  6. The bar: all four pass, the sprint's must-fixes are in, and there's no known bug that loses
     a player's things or progress. Anything found becomes a fix on staging and a new `rc-<n+1>`;
     the re-check covers only what changed. Then the integrator merges the tag into main and the
     coordinator tells the user.
- **CI is the full check.** GitHub CI (.github/workflows/checks.yml) runs typecheck and a
  production build on pushes to staging and main and on pull requests, skipping docs-only pushes,
  plus the check scripts whose covered files changed (scripts/tests/manifest.mjs), split across
  parallel jobs; each failure is annotated from its first run. Every check runs nightly on staging
  and on every `rc-*` tag. A new check script goes in the manifest with the files it covers; a
  parked one keeps its `skip` until it's fixed. Feature branches don't run it: the integrator's local tsc at merge covers them,
  and the integrator no longer runs the production build locally (CI's build counts as the
  "production build" in the steps above). After each merge to staging, the integrator watches that
  commit's CI run; if it goes red, it tells the coordinator at once, and the item that broke it is
  fixed before anything else merges. Nothing merges to main unless CI is green on that staging
  commit (or GREEN*: only a known flake failed, and it passes locally).
- Branch names: `feature/<item>` for workers, `art/<item>` for the artist.
- The shared checkout T:\Dev\gridlock is on staging and serves the dev game on :5229 (API :5228).
  Nobody edits files in it. The only git command anyone runs there is
  `git merge --ff-only origin/staging`, after something lands on staging.
- Before handing a branch over, merge origin/staging into it so the tester sees current code.
- **Line endings.** Some files are CRLF and some LF, and there's no rule yet. Never change a file's
  endings. Before every READY, `git diff --stat origin/staging...HEAD` must match the same command
  with `--ignore-cr-at-eol`; if a file shows far more lines without the flag, restore its endings.

## Worktrees, node_modules and caches

Every checkout has its own node_modules and its own Vite cache. Nothing is shared through a
link. (Shared node_modules junctions kept breaking: a delete or reinstall in one worktree
emptied the folder for everyone, and a shared Vite cache loaded three.js twice.)

- **New worktree:** `git worktree add T:\Dev\gl-<name> <branch>`, then in it
  `npm ci --prefer-offline --no-audit --no-fund`. It installs from the npm cache in about 20 s
  and uses about 95 MB. Never under C:.
- **Never** create a junction or symlink to another checkout's node_modules. Never run
  `npm install` or `npm ci` in T:\Dev\gridlock. If the shared checkout's packages break, tell
  the coordinator.
- **An old worktree that still has a junction:** stop its dev servers, then remove the link
  only, with `cmd //c "rmdir node_modules"` (Git Bash) or `cmd /c rmdir node_modules`
  (PowerShell). Never `rm -rf` or `Remove-Item -Recurse` it, which deletes the shared packages
  through the link. Then run the `npm ci` line above.
- **Removing a worktree:** `git worktree remove T:\Dev\gl-<name>` (add `--force` if it has
  untracked build output). Before removing one, check that its node_modules isn't a link
  (`fsutil reparsepoint query node_modules` must say "not a reparse point").
- **package.json or the lockfile changed on a branch:** run the `npm ci` line again in that
  worktree. When it lands on staging, the coordinator updates the shared checkout.
- **Vite** keeps its dependency cache in `<checkout>/.vite` (vite.config.ts). After a lockfile
  change, or if the browser shows a module from before your edit, stop the server, delete that
  checkout's `.vite`, restart, and open a fresh tab.
- **Use your own ports.** Each role's browser tabs then keep their own cache and storage.

## The changelog

src/client/changelog.ts gets one entry per shipped feature, in plain player language: what you can
now do or see, not how it's built. Workers write their entry at the top with `id: 0`. The integrator
gives it the real id (the top id on staging + 1) at merge time. Docs-only changes need no entry.
PROTOCOL_VERSION works the same way: a branch that bumps it takes staging's number + 1 at merge
time, and the integrator renumbers it if another branch got there first. Never renumber an entry that is already on main: What's new remembers only the highest id a
player has seen, so a shipped entry that changes id shows as new again, and new entries numbered
below it never show as new. An entry not yet on main may be reworded or merged into another.

## Testing: smart, not long

- Run only the checks the change touches: tsc, plus the scripts/*.ts tests that cover the files
  changed. Never the whole list. Never run several heavy scripts at once.
- Never run scripts/voice-calls.ts (it starts a GPU render job), and never loop over all scripts.
- Browser checks run muted (`?mute`); the browser pane plays on the user's speakers. One short look,
  then close test servers and tabs.
- Each role has its own ports so test servers never collide: Worker A 5244–5245, Worker B
  5246–5247, Artist 5250–5251, Tester 5240–5241, QA/QC 5242–5243, Performance 5254–5255, Worker F 5256–5257, Integrator 2 5258–5259. The
  integrator and coordinator use
  the shared :5229.
- See docs/PLAYTEST.md for how to play, the debug hooks and cheats, and known testing traps.

## Agent queues

Messages between sessions wait until the receiver finishes its current turn, so quick items often
finish before the next message lands, and replies cross. To stop that:

- **The queue is the source of truth.** Each agent's next items live in docs/SPRINT.md "Queues",
  top first. The coordinator keeps them current at every hand-off.
- **Re-read before idle.** Before reporting idle, run `git fetch -q && git show
  origin/staging:docs/SPRINT.md` and work the top item in your queue that isn't done.
- **Messages point at the queue.** A coordinator message names what changed in your queue. If a
  message and the queue disagree, the queue wins; ask if unsure.
- **READY means standing by.** Don't send a separate "idle" message after READY.
- **One batch of fixes.** For a Medium item, the coordinator waits for both QA and the tester and
  sends back one combined list, not each finding as it arrives.
- **No resends.** The coordinator doesn't resend a brief; if one seems lost, it checks the
  session's activity instead.

## Standing rules

- **American English** in everything a person reads: curb, tire, color, center, gray, license,
  -ize, triple, sidewalk, gas station, parking lot, truck, apartment.
- **A live world.** Anyone working anywhere is a census resident with a profession (dress and
  shift) from the pack, hired the same way as shop and service staff. They commute, show as
  "Name · Title", and are paid through payroll. No anonymous workers.
- **Nouns and verbs.** Packs (src/universes/*) hold the nouns: names, numbers, looks. The engine
  holds the verbs and never names a pack's ids.
- **Small files.** Roughly 300 lines at most; use the registry pattern for modes and kinds.
- **The feel** follows GTA2 by default. Borrowing a genre or mechanic is fine; copying a named
  game's look or content isn't.
- **Bought is owned.** Anything a player bought is never lost to death, arrest, rejoining or a
  reset. The One Life mode is the only exception.
- **No clutter.** No key-hint footers, taglines or reminder text in menus. Play screens are
  in-world, and menus are clean lists.
- **Sounds.** Only identifiable real recordings, mixed quiet. No synthesized ambience or whooshes.
- **Downloads and packages.** Only well-established packages. Any download (sounds, textures,
  models, datasheets) needs the user's own OK and must come from the maker's or host's own site.
- **Saves in early access.** No save migrations and no append-only contortions to keep old worlds:
  when a change breaks saved worlds, bump SAVE_VERSION and the worlds are wiped. Characters and
  bought gear always carry over. A reset refunds bought places and moves bought items to the safe
  deposit box.
- **Buildings are generated.** Anything with walls and a roof comes from the city builder and the
  interior system; Blender models are for props. Old building models stay behind a switch.
- **Open source.** Repo docs paraphrase the user and never quote them directly.
- **Never commit** radio.local.json, voice/, .claude/worktrees/, content/voice-models/,
  thirdparty/_incoming/, or files that belong to someone else's work. Never delete, move or rename
  files the user dropped in.
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
