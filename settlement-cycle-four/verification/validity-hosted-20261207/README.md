# Season 4 readiness compatibility release

Published source: `0310a8878fcf43d8001e26c8d26d1a2e9d1d7bc0`.
Deploy: `6b1779117714d4fb49692adf`.
Verified address: https://www.treegrow.xyz/admin/season-four/

Both required settlement CI runs passed (push 47978625753, PR 47978634449).
The Season 4 suite passed 155 tests, including captured Validity decoding and
synthetic plant 10 -> water 24 -> recover receipt -> claim. The complete required
workflow also passed the historical transaction and release tests and protected build.
Unrelated legacy workflows are outside this release gate; this is not a claim
that every repository workflow is green.

All 112 authenticated deployed assets matched the candidate. Only
`admin/season-four/admin.mjs` changed; 111 assets, backend source, function bundle,
root dependencies, configuration, contracts and the original site remain unchanged.
27 hosted HTTP checks passed. Desktop 1440px and mobile 390px browser tests
reached Ready for your review with live unsigned mainnet simulation and a mock
wallet whose signing methods throw. Refresh retained verified status.

No real wallet connection, signature or transaction was made. At verification,
Season 3 remained settled and Season 4 had not begun. The real owner-approved
plant/water/refresh/claim test remains outstanding.

Next owner action: reload the page, select the owner, check Start Season 4,
review the fee, acknowledge and approve Start Season 4 in Slush. Plant promptly
once the start receipt is verified; save the watering reminder after planting.
