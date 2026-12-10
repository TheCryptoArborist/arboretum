# Original Garden integration — owner review

This is the first integration of the verified Season 4 journey into the existing
Garden and Rewards interface. It preserves the original artwork, header, tab
navigation, guides and wallet submission guards. It does not activate public
gameplay or production inventory, change contracts, or replace the live website.

## What works

- Cold-load recovery discovers start, planting, watering and claim receipts from
  checkpoint-pinned, bounded, paginated public event history. No pasted digest,
  browser journal, wallet connection or signature is needed.
- Events are only discovery hints. Existing Season 4 validators verify the exact
  transaction bytes and digest, sender, Registry, Seed, commands, effects, events,
  payment accounting and historical planting fields before displaying success.
- Garden and Rewards share the same verified journey. Growth, watering time,
  cutoff, claim deadline and next action are explicit. Completed claims display
  **24 GP claimed / 0.007 SUI paid**, retaining the receipt instead of presenting
  the cleared Seed balance as lost progress.
- Pending reads, unindexed receipts, pagination failure, concurrent state changes
  and expired snapshots clear success metrics. Manual recovery remains available.
- A ready action links to the existing reviewed owner page. This candidate has
  no transaction submission path of its own.

## Scope and next boundary

The subsequent [player wallet connection review](PLAYER-REVIEW.md) adds a separate
account-aware local page. This owner page retains its original scope and checks.

The adapters intentionally retain the Season 4 owner's identity and exact test
Registry. The interface labels that owner independently of any connected wallet.
It is **not an ordinary-player or multi-Seed implementation**, a production price
configuration, or permission to open gameplay. Integrating approvals for a
separate ordinary-player wallet requires the next reviewed boundary; simply
removing the fixed-owner checks would be incorrect.

The original live Season 4 plant/water/claim sequence succeeded. Peter did not
observe the pre-claim browser refresh, so that historical acceptance item remains
unobserved. The new candidate passes a browser reload test with the actual
recorded pre-claim 24-GP state, and live reload recovery of the completed claim.
Those are separate evidence claims.

## Build and check

Install root dependencies and the isolated Season 4 SDK with their existing
lockfiles. First build the protected baseline under an allowed review context:

```sh
CONTEXT=branch-deploy node settlement-integration/build-review.mjs
node --test settlement-integration/garden/*.test.mjs
node settlement-integration/garden/build.mjs
python -m pip install playwright==1.65.0
python -m playwright install chromium
python settlement-integration/garden/browser.py
python settlement-integration/garden/browser.py --live
```

The dedicated builder checks all **112** baseline assets against the authenticated
December 7 publication, copies them unchanged to `../garden-integration-preview`,
and adds only `garden-review.html`, `garden-journey.mjs`, and `garden-journey.css`.
It is deliberately absent from Netlify's dispatcher and production settings.
Serve that directory locally and open `/garden-review.html`. Browser tests run a
temporary loopback server themselves. No Netlify deployment is part of this step.

## Fixtures

`fixtures/claimed.json` records public GraphQL request/response pairs captured
December 10, 2026. `fixtures/watered.json` replays the December 8 pre-claim snapshot
and its actual start, plant and water receipts with the matching event-history
candidates; no claim event is present. These files are test evidence, not live
network status. Tests fix their observation time and prohibit transaction writes.

The verified claim is `8pAM66UghxheQTwjLzpZ7r1uXw5cka5mtq23T382Dqi4`:
24 GP processed, 7,000,000 MIST paid, 1,575,051 MIST gas, 5,424,949 MIST net.
The post-claim Seed is marked processed and the remaining reward pool is zero.

Implementation follows the current MystenLabs/skills README, `sui-sdks`,
`frontend-apps`, and `accessing-data` guidance, using installed SDK 3.1.1 docs for
receipt decoding and the existing GraphQL reader for indexed history. Root SDK
and historical runtime bundles stay pinned.
