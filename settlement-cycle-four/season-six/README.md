# Season 6 controlled Garden

Build from the repository root with node settlement-cycle-four/season-six/build.mjs.
Serve ../garden-integration-preview on 127.0.0.1 port 8766. Open /garden-six.html.
The existing Season 5 page remains at /garden-test.html. Separate local journals
keep the receipts apart. No production route or Netlify setting is changed.

The public reads at checkpoint 355608934 bind the Season 5 payout to 10 GP,
7,000,000 MIST, five processed Seeds and the owner ending 45c4. The protocol
permits reset at 1797223363538 ms. The page requires fresh checks and manual
Slush approval. Start only when ready to plant promptly.

After planting, import the calendar file and verify notifications. The first
event rounds up to the next minute after eligibility. A second event four
hours before cutoff is included if at least one hour separates the alerts.
Calendar events are static. Ignore the backup after a verified watering.
Refresh before claiming to confirm 24 GP persisted, then verify the payout.
The live cycle and calendar delivery require user action.

The integration workflow runs offline transaction tests and simulated browser
flows. The browser harness shortens only the synthetic indexing timeout and
requires receipt verification. Run browser.py --live during the predecessor
window for a separate read-only check without wallet or simulation.
