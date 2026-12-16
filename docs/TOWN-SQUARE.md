# Town square and courthouse

Moved verbatim out of docs/PLAN.md section O on 2026-12-06; PLAN.md keeps a short summary in its place.
"See O" and "further down" mean PLAN.md section O.

- **Town square and courthouse** (asked 2026-12-04). One or more town squares and a
  courthouse, with everything that goes with them.
  - **The square.** One or more per city: a green with paths, a statue or war memorial, a
    fountain or bandstand, benches, old trees, a clock, and lamp posts. Civic buildings face it:
    the courthouse, city hall, a post office, an old bank, the local paper, a diner. A market on
    some days.
  - **The courthouse.** Steps and columns, a lobby with security, courtrooms (bench, witness
    stand, jury box, gallery), judges' chambers, a clerk's office and holding cells. Bail
    bondsmen and lawyers' offices across the street.
  - **Live.** Staff are census residents with PROFESSIONS on shifts (judges, clerks, bailiffs,
    court security, city hall staff, postal workers), and townsfolk use the square through the
    day (habits).
  - **Ties.** A bust can bring a court date: plead, pay bail or skip it. This links to Jail Time
    and the county jail.
  Nouns (buildings, monuments, offices) in the pack; the verbs (court dates, bail) in the engine.
  **Status (2026-12-16)** · Slices 1–3 shipped in #292, #302, #304 and #314. Slice 4 started with
  [ordinary fines and the clerk window](FINES-675-AUDIT.md) in #675. [Hearings and bench warrants](COURT-676-AUDIT.md) arrived
  in #676. [Early release and parole](PAROLE-677-AUDIT.md) follow in #677. Overdue fine warrants remain separate.
  Slices (planned 2026-12-04):
  1. **The square.** (Done 2026-12-04, #292: world/squares.ts picks the block in its district,
     world/squareLayout.ts lays it out, art/square_pieces.py the memorial, statue, bandstand and
     clock; Founders Square, Old Quarter, and Lantern Square; `scripts/square.ts`.) A whole block claimed for it, the way campuses are (world/campus.ts
     `pickCampuses`): one or two per city in its central zones, on a grid crossing, never a
     campus's run. A deterministic layout like world/parkLayout.ts: a green with cross and diagonal
     paths, a memorial or statue at the middle, a fountain or bandstand, a clock post, benches,
     lamps, trash cans and old trees, all solid where they should be. The lots across its four streets
     are marked as facing it. Pack: `Universe.squares` (names, which monuments, how many). Models
     built in Blender (art/), not code-built boxes. SAVE_VERSION bump (persist.ts now keeps
     players' things across one). `scripts/square.ts`: one per city where it fits, paths clear,
     benches seatable, nothing blocking the streets; citystats unchanged elsewhere.
  2. **Civic buildings on the square.** (Done 2026-12-04, #302: ServiceSpec/PropertySpec `onSquare`
     ('large' takes the biggest free lot facing a square, 'small' the smallest), `front: 'portico'`
     (world/portico.ts sets the building back; art/civic_pieces.py, render/civicView.ts); verbs
     court, city_hall, post_office, newspaper, bail_bonds, lawyer; bayhaven/civicPlans.ts;
     `scripts/courthouse.ts`. Posts in the plans are plain archetypes until slice 3 gives them
     PlanJobs.) A placement hint `ServiceSpec.onSquare`: placegen picks
     lots facing a square first. New late services: courthouse, city hall, post office, the local
     paper; the bank and a diner prefer the square when a lot's free. Bail bondsman and a lawyer's
     office across the street. Hand-made interiors (InteriorPlan): the courthouse with a lobby
     with a screening arch and a guard, a courtroom (bench, witness stand, jury box, gallery
     benches, counsel tables), judges' chambers, the clerk's office, and holding cells (plan
     `cells`, locked like the jail's); city hall with counters and the mayor's office; the post
     office with a counter, PO boxes and a sorting room. The front: steps and columns
     (world/frontage.ts). `scripts/courthouse.ts`.
  3. **Its people.** (Done 2026-12-04, #304, market days #314: professions.ts court/city hall/post/paper/bonds/
     lawyer trades incl. the parole officer, archetypes judge/bailiff/court_officer/court_clerk/
     postal/bondsman, PlanJob posts in civicPlans.ts, counter trades; outings.ts draws townsfolk
     to the nearest square from 1.5 km. Market days: SquareSpec.market (days of the game week,
     day 0 Monday; open/close hours), stalls pitched along the walks across (world/stalls.ts,
     squareLayout.ts), world/market.ts the schedule, server systems/market.ts puts them up (solid,
     'market' placed layer) and hires a market_trader per stall through roster.addPost, dropped at
     closing; the client gets the game day in the snapshot (`gd`) and shows render/marketView.ts
     (art/market_pieces.py, three looks). Since #583 a player on foot can use a staffed table.
     Green sells fruit, red sells flowers and pots, and blue sells bread and cheese. The server
     checks the hours, distance, trader and stock before using the regular inventory checkout. `scripts/market.ts`.) PROFESSIONS (pack): judge, court clerk, bailiff, court security officer,
     city hall clerk, postal worker, reporter, bail bondsman, lawyer. Posts through PlanJob
     (serviceRoster.ts): judges and courtroom staff by day, a guard at the doors round the clock,
     the post office's counter on shop hours; census jobs at those places draw these trades.
     Townsfolk spend time on the square (benches, the fountain, lunch) through census
     outings/haunts, more in fine weather; a market of stalls on market days (a game-day
     schedule), stalls and their holders from the census.
  4. **Court dates** ([#676 implementation and checks](COURT-676-AUDIT.md), following bail in #408 and ordinary fines in #675). The following describes the original design. A bust books a court date: a game day and hour at the
     nearest courthouse, the charge, and a bail figure from the charge and record. At the precinct
     desk: pay bail and walk out until the date, or stay remanded until it. On the day, in the
     courtroom: plead guilty (the lighter sentence) or not guilty (a trial: the weight of the
     record and witnesses decides; acquitted, or a heavier sentence). Skip it: a bench warrant
     (stars that don't wear off until you're caught; the bail is forfeit; the next sentence is
     longer). The date and bail are kept in the character's fate file (server/fate.ts) and on
     their card ("Court: Tue 10:00"). A Jail Time sentence is served in the county jail
     (jail.ts). Decided with the user (2026-12-04): court dates apply only to Jail Time
     characters; every other bust ends in a fine the player has to pay; and there's parole, with
     early release for good behavior that gets less likely the more often the character has been
     jailed. So:
     - **Court dates for Jail Time characters only**, as above.
     - **Fines for every other bust, and they must be paid.** The fine comes out on the spot as
       today. What the player can't cover becomes an owed fine, paid at the courthouse clerk's
       window. The owed amount shows on the card and HUD. Bought gear is never taken for it.
       Overdue fine warrants remain planned separately from missed hearings. Police recognize
       the player on sight and the next bust adds the arrears.
     - **Release on good behavior (Jail Time).** Time inside with no fights, contraband or escape
       attempts can earn early release. The more times the character has been inside (their
       record), the less likely it is and the less time it takes off.
     - **Parole.** Early release comes with parole for the rest of the term: check-ins on a
       schedule with a parole officer (a census PROFESSION based at the courthouse). An arrest or a
       missed check-in sends them back to serve the rest. Kept in the fate file and shown on the
       card.
  Order: 1, 2, 3, 4. Each slice pushed with its changelog entry and checks.
