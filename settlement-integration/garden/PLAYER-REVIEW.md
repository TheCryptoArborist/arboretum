# Player preview after Season 6

Open /player-review.html in the local Garden preview. Public play stays closed.
The preview supports account sharing and disconnection. Never approve a signature
or payment to use it. No owner action links are included.

My Garden shows the current season and directly held NFTrees, 20 per page.
Select a tree to read the Registry planting index at the same checkpoint.
A matching ID means the tree has already been used in that season, even after
transfer. An unused tree does not guarantee eligibility. Custodied assets
are outside this view. Rewards shows all Seed receipts for the selected wallet.
Totals include only verified payments before gas. Practice is independent of
wallet data and saves only the sample step in session storage.

## Evidence and limits

The December 16, 2026 public replay in fixtures/player-six.json covers checkpoint
356712217, six paid receipts, 88 claimed GP and 0.042 SUI gross. An independent
read at 356713027 checked an unused tree and the actual Season 6 planted tree.
Browser tests cover desktop and mobile, a simulated empty second wallet,
declined connection, recovery, account isolation, two NFT pages, practice reload
and offline clearing. The older four-season fixture remains in use by unit tests.
Run the commands below under Verification for the current suite.

Before opening gameplay, verify a separate real non-admin account, including
switching back to the owner and disconnecting. A full separate-player transaction
cycle still requires approval. Review the intended collection policy before
launch. The generic NFTree argument in contract-payout/source/settlement.move
(plant_seed_with_nftree) only requires key and the function does not check the
collection type. Client filtering cannot enforce NFTree exclusivity. Review
the deployed package and the production inventory boundary with the owner.
The archive and event reads still have a 2,000-item safety limit. Scope/index
these reads before scaling beyond the controlled population.

## Earlier connection review

This next boundary replaces the fixed owner identity with the selected Wallet
Standard account, using the installed dApp Kit Core 1.6.1 and SDK 2.19.0. It is
a local/CI connection and inventory review, **not a transaction-enabled player
release**. The existing Season 4 page and all production assets remain unchanged.

The new `/player-review.html` page retains the original Garden artwork and
header, and provides My Garden, Rewards, wallet selection, account selection,
disconnect and automatic reconnection. Mainnet inventory is checkpoint-pinned,
paginated, and scoped to the selected account and exact test Registry. It supports
multiple Seeds and matching season archives. A successful indexed transaction and
matching reward event must agree with the frozen settlement before displaying a
paid amount. Missing receipts show processed with an unknown payment, never zero.
This general indexed read is distinct from the owner page's exact transaction-byte
validation. Other registries are excluded; malformed data fails closed.

Account/network changes and disconnect invalidate outstanding reads immediately.
Late results cannot repaint another account, and failed/stale reads clear all
amounts. No signing action, transaction builder, spending control, or admin action
is connected to the page. Its JavaScript is isolated from the legacy game scripts.
The reviewed public flags, Netlify dispatcher/settings/functions, contracts and
historical runtime assets are unchanged.

## Verification

`fixtures/player.json` records eight public mainnet reads on December 10, 2026,
checkpoint 354513124. The owner has four processed test Seeds. Season 4 is ended,
with 24 GP claimed and 0.007 SUI paid; Seasons 1–3 each show 10 GP and 0.007 SUI.
No new season was configured, funded, signed or submitted.

```sh
node --test settlement-integration/garden/*.test.mjs
node settlement-integration/garden/build-player.mjs
python settlement-integration/garden/player-browser.py
```

The builder verifies the unchanged 112-file baseline and adds two files to the
existing sibling local preview directory. Browser tests use the real dApp Kit
with a synthetic Wallet Standard wallet whose signing methods always fail.
Desktop and phone scenarios cover connection, reload/reconnection, Rewards,
switching to a synthetic empty account and back, failed-read clearing and
disconnect. No real wallet connection is automated. Unit checks additionally
cover wrong network/owner, missing archives, invalid receipts, partial pagination,
late responses, deduplicated refresh and expiry. Full existing checks remain in CI.

Peter's December 10 review of the preceding owner page confirmed the Garden after
refresh, matching Rewards, expanded receipt history, and the correct successful
claim transaction. This is post-claim acceptance; the historical pre-claim refresh
was not observed by Peter and remains separately documented.

## Next live boundary

Peter can connect Slush on the local player page, choose an account, review its
inventory, refresh and disconnect. Connecting requires only account sharing,
not a transaction signature. An account with no test Seeds should show an empty
test Garden, never the owner's receipts. Reconnect after granting another account
if the wallet has not exposed it to this origin.

Plant/water/claim approvals for an ordinary player still require a reviewed test
cycle, eligible NFTree inventory, prepared transaction validation and user-approved
live tests. The current Registry is version-1 test inventory; the production
inventory isolation/pricing transition remains separate. This page does not
remove fixed-owner checks from historical validators or enable production gameplay.
