# Player time and property integrity

The second audit pass starts from main `939a6a2`. This patch requires no save-version or wire-format change and does not wipe worlds. It prevents future losses; it cannot reconstruct items or claims already discarded by an older server.

## Input time

`processPlayers` grants each player one timestep of simulation credit per server tick. It can retain at most eight unspent timesteps and spend at most four per tick when delayed inputs catch up. A new connection starts with only the current tick's credit. Coasting/stale-input simulation spends the same credit, and death or custody clears it. Sending more messages does not grant more movement or weapon time.

`LocalRoom.onMessage`, shared by both local and worker-hosted rooms, rejects replayed, backwards, fractional, unsafe, and malformed input sequences before forwarding inputs to the room. Gaps are allowed; client timestamps do not grant time. Headless tests that directly enqueue simulation inputs still bypass the network adapter, but not the simulation-time budget.

## Settlement

When a found container is discarded, settlement recurses into its contents to rescue purchased items. A retained purchased container is returned intact once; its contents are not also copied into loose items. Existing deposit boxes retain their prior contents. Settlement copies profile notes rather than mutating the input save.

Outstanding full-bail refunds enter the same settlement and durable handover path as other refundable balances when a world is deleted or reset. Already-returned bail is absent from the pending list, and bondsman fees never create a refundable record. Deletion retries and browser receipt confirmation use the existing exactly-once handover mechanism.

## Transfers and insurance

Duplicate-gun transfers preflight all attachments together before changing ammo, ownership, or inventory. Paid-trade capacity checks use the final purchased status, since purchased and found parts do not stack together. Rejected trades do not charge the buyer. Successful transfers preserve the existing ammo-merge behavior.

Runtime insurance claims and the save loader no longer discard records after the twentieth claim. The loader still validates vehicle indices and finite fees/timestamps. No new save fields are required.

## Checks

`npm run test:audit:integrity` runs the four new regression scripts. It is also part of `npm run test:audit`, which the CI build job, `npm test`, and `npm run test:changed` already run.

- `audit-inputs`: raw ingress sequence validation, continuous flooding, delayed catch-up, stale-input accounting, death reset, and actual movement/weapon simulation.
- `audit-settlement`: found and bought containers, deposit preservation, source-save immutability, full-bail deletion, receipt retry, and an actual save-version reset/rejoin.
- `audit-trades`: full pockets, multiple attachments, purchased-versus-found stacking, gifts, successful trades, and repeated acceptance.
- `audit-insurance`: 45 replacement claims through server/browser save-load, invalid input rejection, claiming a later record, exactly-once replacement, and reconnect.

The existing network-timing checks remain useful for ensuring the input budget does not turn normal jitter into repeated prediction corrections.
