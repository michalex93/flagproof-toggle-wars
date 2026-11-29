# Toggle Wars / Track 02: FlagProof

**Balanced exposure is not proof of clean attribution.**

FlagProof is a read-only release check for Flagsmith experiments. It catches a concrete mistake: a shopper sees one checkout variant while signed out, then the purchase is reported under a different identifier after sign-in. Flagsmith can show balanced traffic and a decisive result while undercounting the arm with more identity churn.

Four results captured from a self-hosted Flagsmith API, 100 synthetic exposures per arm:

| Replay | Flagsmith A / B | Flagsmith's readout for B | Independent ledger A / B | Audit |
|---|---|---|---|---|
| ID changes at sign-in | 25 / 5 | −80% lift, 0% chance to win | 25 / 25 | BLOCK |
| Stable experiment IDs | 25 / 25 | 0% lift, 50% chance to win | 25 / 25 | PASS, identity only |
| Two ID links swapped | 25 / 25 | 0% lift, 50% chance to win | 25 / 25 | BLOCK despite identical totals |
| Scripted clean difference | 25 / 5 | −80% lift, 0% chance to win | 25 / 5 | PASS, identity only |

**Watch:** `demo/FlagProof-demo-80s.mp4` (80 s, captions, no audio). **Try it:** open `FlagProof-offline.html` or run `node judge.mjs`. The last line in the terminal (STALE RESULT, WAIT) rechecks the stable capture with a later ledger cutoff to show what happens when results are not ready. It is not a fifth live experiment. The audit does not change flags, choose a winner or replace the release owner. See the README for using the read-only CLI with your own exports.
