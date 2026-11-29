# FlagProof

**A read-only check that tells you when not to trust a Flagsmith experiment result.**

Flagsmith joins exposures and conversion events per identity, so a purchase must be sent with the same identifier that saw the variant ([Flagsmith setup guide](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent)). If sign-in changes that identifier, exposures stay balanced while conversions disappear from one arm. The experiment result can then look decisive and still be wrong. FlagProof reads the result from Flagsmith's API, reconciles it order by order with your own order ledger, and returns **BLOCK**, **WAIT** or **PASS** before anyone acts on it. It never writes to Flagsmith, picks a winner or deploys anything.

Toggle Wars 2026 · Track 02: AI Agents and Feature Flags · Demo video: [`demo/FlagProof-demo-80s.mp4`](demo/FlagProof-demo-80s.mp4)

## Same Flagsmith result, different decision

| Case | Flagsmith A / B | Flagsmith's own readout for B | Order ledger A / B | FlagProof |
|---|---:|---|---:|---|
| ID changes at sign-in | 25 / 5 | −80% lift, 0% chance to win | 25 / 25 | **BLOCK**: 20 orders arrive under a new ID |
| Clean difference (scripted) | 25 / 5 | −80% lift, 0% chance to win | 25 / 5 | **PASS**: identity check only, not a winner |
| Stable IDs | 25 / 25 | 0% lift, 50% chance to win | 25 / 25 | **PASS**: identity check only |
| Two order IDs swapped | 25 / 25 | 0% lift, 50% chance to win | 25 / 25 | **BLOCK**: totals match, 2 links are wrong |
| Stale result (control) | stable capture | — | 25 / 25 | **WAIT**: the result predates the ledger cutoff |

The first four rows are real Flagsmith API responses, captured from a self-hosted instance with synthetic identities and orders, 100 exposures per arm. Exposures are 100/100 in every run, so a sample-ratio check has nothing to flag. The fifth row reuses the stable capture with a later ledger cutoff; it is not another run.

## Try it in two minutes: no account, no install, no network

```bash
git clone https://github.com/michalex93/flagproof-toggle-wars && cd flagproof-toggle-wars
node judge.mjs   # Node 22+. Replays the five cases; exits 0 when every outcome is as expected
node --test      # 25 tests
```

Open `FlagProof-offline.html` in any browser, from your clone or after downloading the file. GitHub's Raw view shows the source instead of the page. Click through the five cases, expand **Show a misattributed order**, and download the receipt. `npm start` serves the same page at `http://127.0.0.1:3417`. Only `npm run live` needs `npm ci`.

## How FlagProof uses Flagsmith

- **Results API, read-only** (`gate.mjs`, `check.mjs --api`): `GET /api/v1/environments/{environment}/experiments/{id}/results/`. FlagProof reads the exposed and converted identities per variant (`n`, `sum`), `as_of` and `last_error_at`. It makes only this GET request, refuses redirects and never sends your ledger to Flagsmith.
- **Experiments, flags and events, in the QA harness only** (`live.mjs`, `npm run live`): on a disposable self-hosted instance bound to 127.0.0.1, the script creates a multivariate flag, an occurrence metric and four experiments. It assigns identities and sends exposures and purchases with the official Node SDK (`getIdentityFlags`, `trackExposureEvent`, `trackEvent`), then reads the official results. This is the only code that writes, and it refuses any other host.
- **What FlagProof adds:** Flagsmith never sees your order system. FlagProof joins each order to the identity that was exposed, then checks Flagsmith's counts against that ledger. Balanced exposures cannot reveal the sign-in break, and matching totals cannot reveal swapped links; the per-order join can.

## Where the person decides

FlagProof returns an outcome and an aggregate receipt; the release owner decides what ships. BLOCK and WAIT cannot be cleared from the screen. On PASS, **Record human review** adds a local, unsigned note to the downloaded receipt. It is not an approval, a signature or a release action. In CI, exit code 2 (BLOCK) or 3 (WAIT) stops the step, and deploying stays behind your existing human approval.

## Scorecard map

| Judging item | Where to see it |
|---|---|
| Use of Flagsmith | Results API in `gate.mjs`; SDK and Experiments API in `live.mjs`; captured responses in `evidence/*-snapshot.json` |
| Impact | Broken case: Flagsmith reports B at −80% with 0% chance to win, while B sold as much as A |
| Creativity | The same 25/5 gives BLOCK or PASS, and the same 25/25 gives PASS or BLOCK, depending on per-order identity |
| Demo video | [`demo/FlagProof-demo-80s.mp4`](demo/FlagProof-demo-80s.mp4) |
| Track 02: API, human approval, clear output | GET only; exit codes 0/2/3; review only on PASS; receipt without raw IDs |
| Track 02: time saved | One command replaces joining 200 exposure rows to 50 order rows by hand. `node judge.mjs` checks the five cases in about 0.2 s; we have not timed a manual review, so we claim no minutes saved |

## Run against Flagsmith

Use an isolated self-hosted Flagsmith instance with PostgreSQL, experimentation enabled and the test API bound to 127.0.0.1. Start with a disposable empty instance or reuse only the test administrator created by the script. The script deliberately refuses non-loopback hosts and creates a new isolated QA organisation, project, metric and four experiments with separate fresh identity cohorts. It sends only fake QA IDs and purchases through the official Node SDK. Run it only on a test service you control. Do not point it at production.

```bash
npm ci
read -s FLAGPROOF_TEST_PASSWORD
export FLAGPROOF_TEST_PASSWORD
FLAGPROOF_ORIGIN=http://127.0.0.1:8317 npm run live
unset FLAGPROOF_TEST_PASSWORD
```

Use a long disposable password, at least 20 characters. See the [official isolated Flagsmith setup](https://docs.flagsmith.com/getting-started/run-locally-with-a-coding-agent) and [experiment event documentation](https://docs.flagsmith.com/experimentation/run-an-experiment). The script uses the documented local PostgreSQL event store. Cohorts are capped per arm after remote assignment; this is deterministic QA, not a population A/B inference. Do not compare the QA runs statistically.

## Verified results in this package

`evidence/provider-results.json` contains four actual Flagsmith API receipts and their independently constructed synthetic order-ledger audit. It contains no keys or real orders. Verified on official Flagsmith source tag v2.295.2 (commit `5369ece3ff3aefbd021d2496f82a7ce0e9cd04d6`), with Node SDK 9.1.0, an isolated PostgreSQL event warehouse, and separate experiments (IDs 9 to 12). The counts are **synthetic QA counts**, not a claimed lift from customers.

The page reads and checks the saved API responses at startup. If the file is missing, it shows only **synthetic local replay**. A mismatched receipt fails the startup validation instead of being labeled verified. The page performs no Flagsmith writes.

To inspect a separate ledger, use `node audit-file.mjs ledger.json`. Input format: `{"exposures":[{"id":"opaque-alpha","arm":"A"}],"conversions":[{"order":"order-alpha","sourceId":"opaque-alpha","id":"opaque-alpha"}]}`. `sourceId` is the identity your order system recorded at exposure; `id` is the identity sent to Flagsmith with the purchase. This is the application-side occurrence metric for exactly two arms; it assumes input has already been restricted to a single experiment and a matching time window. Do not feed in personal identifiers.

## Use it on your own experiment

```sh
node check.mjs --snapshot evidence/broken-ledger.json evidence/broken-snapshot.json   # exit 2, BLOCK
node check.mjs --snapshot evidence/clean-ledger.json evidence/clean-snapshot.json     # exit 0, PASS
```

The direct audit emits aggregate JSON and exits 0 (PASS), 2 (BLOCK), 3 (WAIT), or 1 (input/transport error). Nonzero outcomes stop a CI step. **A pass is not approval to roll out**; leave the deployment action behind your normal human approval. No LLM, flag write, result refresh, or rollout takes place in the gate.

For an existing Flagsmith experiment, use `node check.mjs --api ledger.json` with `FLAGPROOF_API_TOKEN` provisioned as a secret. Set `FLAGPROOF_API_ORIGIN` in trusted workflow configuration; do not read an origin from a ledger. Configure the environment key in the private ledger file supplied locally. Use an explicitly trusted provider hostname and a credential with only the permissions needed to read the experiment. The check makes only a GET request, refuses redirects, and never sends the app ledger to Flagsmith. The disposable `npm run live` setup is separate: it **does write** test flags, experiment settings and synthetic events on an isolated loopback instance. Cloud mode has not been integration-tested.

Sample ledger (format only; this tiny cohort would not pass):

```json
{
  "environmentKey": "your-dev-environment-key",
  "experimentId": 42,
  "metricId": 99,
  "buckets": {"A":"control","B":"b"},
  "minimumExposures": 50,
  "scope": {"wholeExperiment":true,"ledgerComplete":true,"through":"2026-11-27T16:00:00Z"},
  "exposures": [{"id":"opaque-1","arm":"A"}],
  "conversions": [{"order":"opaque-order-1","sourceId":"opaque-1","id":"opaque-1"}]
}
```

Scope this to one completed experiment or a paused, consistently exported test and the same complete occurrence-metric window as the provider result. `through` is the last time covered by the ledger; a provider result older than that cannot pass. The application must independently bind an opaque order ID to the exposure identity and mark coverage truthfully; the gate cannot verify the export window or reconstruct identities. Prefer opaque run-scoped identifiers and do not commit real ledgers, environment config, or credentials. The shareable receipt contains no raw identifiers. The demo's trace panel shows only fictional IDs.

### CI example

Make the check a required step in a workflow that is already read-only with respect to Flagsmith. Only a separately protected job can deploy. Provide the scoped ledger export as a private CI artifact; do not pass attacker-controlled origin configuration from pull requests to a job with provider secrets.

```sh
# From a trusted workflow, with FLAGPROOF_API_TOKEN injected as a secret:
node check.mjs --api /path/to/private-ledger.json > flagproof-receipt.json
```

A human should inspect the separate release approval after reviewing the receipt. Count agreement is not proof of per-person identity at the provider; it only corroborates the app-side audit for the matched scope. For WAIT, verify that the ledger window and provider refresh overlap before running again.

## Limits

Supports exactly two variant keys and an **occurrence** metric (unique converted identities, not order revenue or total order count). It does not infer causal lift, fix attribution history, or validate experiment design. The exposure minimum is an operational guard, not a statistical sample-size calculation. If the order ledger has the same identity error as the events, or no independent order-to-exposure link exists, FlagProof cannot recover the truth. The signed-in vs anonymous problem is well known; the contribution here is a reusable, non-mutating cross-check against Flagsmith results before anyone rolls out. FlagProof is a prototype, not a general-purpose PII or identity-resolution product.
