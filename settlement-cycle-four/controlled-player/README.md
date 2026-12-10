# Controlled Garden: Season 5

Prepared for Peter's explicitly selected wallet ending 45c4, reusing its verified
NFTree. The local entrance is `http://127.0.0.1:8766/garden-test.html`. It combines
the original Garden header/artwork with one controlled 48-hour lifecycle. The
ordinary player's plant, water and claim transactions contain no AdminCap; the
separate setup step uses the owner's capability to archive Season 4 and start 5.
This is still a single-wallet test, not public gameplay or general production
inventory activation. No contract, production setting or historical source changes.

## Independently verified prerequisite

December 10, 2026 public mainnet reads at checkpoint 354519323 verify the complete
Season 4 claim bytes, digest, successful effects, inputs/outputs, events, gas and
balance accounting. Digest `8pAM66UghxheQTwjLzpZ7r1uXw5cka5mtq23T382Dqi4` processed
24 GP and paid 7,000,000 MIST, with 1,575,051 MIST gas and 5,424,949 MIST net.
The current Registry exactly matches its paid output: no remaining pool, one
processed Season 4 entitlement, four historical processed Seeds and the same NFTree.
Raw reads and owner-table fields are under `verification/mainnet/`.

The retained protocol requires the reset review interval after the cutoff.
The earliest reset/start is **December 10, 2026, 9:33:09.327 PM America/Chicago**
(`1796959989327`). The live observation is `rollover-wait`; no successful mainnet
start simulation or transaction is claimed. The page rechecks live network time
and predecessor proof before enabling readiness. It never uses a browser timer
alone to authorize an action. A later start shifts the full 48-hour cycle later.

## User-controlled sequence

1. After eligibility, select Slush, explicitly select the account ending 45c4,
   and check **Start Season 5**. Review the fresh unsigned simulation and fees,
   acknowledge it, then choose to approve the atomic reset/start in Slush.
2. Select the existing NFTree and check planting. Charge: **0.01 SUI plus gas**.
   The exact prior owner growth record changes from 24 to 10; old Seeds remain.
3. Download/import the receipt-bound watering reminder. Water opens 21 hours
   36 minutes after the actual planting, strictly before the growing cutoff.
4. Review and approve one watering; verify 10 → 24 GP. Refresh and observe 24 GP
   before claiming. This observation is a required acceptance item for this cycle.
5. After the 48-hour cutoff, review the receipt-bound claim and approve in Slush.
   Verify 24 GP processed and the actual payment/net amount. The claim deadline
   is seven days after cutoff. No automatic approval or submission is provided.

Every request has a fresh read, exact transaction-kind validation, checked
simulation, fee review, acknowledgement, final recheck and per-origin cross-tab
lock. Ambiguous wallet errors remain locked until the original receipt is
verified. Typed rejection and verified gas-only failure have distinct recovery.
Receipts are reverified after refresh; the Season 5 journal is independent of all
earlier journals. The page never silently retries a possibly executed transaction.

## Isolation and validation

The protocol files are a deliberately separate specialization of the reviewed
Season 4 boundary. They bind Season 5 to the exact Season 4 24-GP predecessor,
four processed historical Seeds, the known NFTree and this wallet. Historical
files are byte-preserved. The local builder starts by verifying/copying all 112
published baseline assets and adds the controlled HTML, CSS and bundle only to
the sibling local preview, outside `dist`. The Netlify dispatcher is unchanged.

All imports of `@mysten/sui`, including dApp Kit's wallet-result decoder, are
resolved to the existing locked SDK 3.1.1 in this isolated bundle. A build assertion
rejects a root SDK 2 decoder. This is necessary for wallet responses containing
the newer `Validity` expiration variant; validator-only upgrades are insufficient.
Root dependencies and archived bundles remain untouched.

```sh
node --test settlement-cycle-four/controlled-player/*.test.mjs
node settlement-cycle-four/controlled-player/build.mjs
node settlement-cycle-four/controlled-player/browser-fixtures.mjs
python settlement-cycle-four/controlled-player/browser.py
python settlement-cycle-four/controlled-player/browser.py --live
```

The 148 protocol/controller cases include exact predecessor verification,
synthetic future lifecycle and adversarial receipt/effect/fee/identity cases.
The inherited unchanged-10-GP positive cases remain in the historical Season 4
suite; this cycle instead rejects omission of the required 24 → 10 owner-field
update. Browser fixtures are generated outside the repository and never copied
to the preview or website. The fake wallet returns fabricated BCS effects only
to exercise dApp Kit decoding; chain confirmation is separately validated using
the full synthetic effects. No synthetic result is evidence of live execution.

Mysten skills README, frontend-apps, ptbs and installed version-matched SDK docs
guided the work. No real wallet signature, transaction execution, new cycle, or
Netlify deployment was performed by development or tests.

Peter's preceding player-page acceptance: real Slush connection, account-scoped
inventory, browser refresh/reconnection and disconnect all passed on December 10.
