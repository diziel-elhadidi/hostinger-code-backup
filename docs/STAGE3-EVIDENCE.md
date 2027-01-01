# Stage 3 — Offer & Pricing: release-snapshot evidence

Items whose proof is a test that ships with the release snapshot (`589d105`) rather than a commit on this branch.
The snapshot came as a tarball with no history, so `git log --diff-filter=A -- <test file>` resolves every one of
these files to `589d105` itself. There is no feature commit in this branch to cite — the evidence is the test file
plus its pass count at the head of `instinct/journey-3-offer`.

Run any row with: `node <test file>` and read the `النتيجة: نجح N · فشل M` line.

| Item | Test file | Result |
|---|---|---|
| `PRICE-POLICY-ROWS-PRINTS-JS` | `test/PRICE-POLICY-ROWS-PRINTS-JS.test.js` | 8 pass · 0 fail |
| `UI-125` | `test/ui-125-unit-price-optional.test.js` | 4 pass · 0 fail |
| `PORTAL-PRICE-FIELDS-WRITABLE` | `test/portal-price-fields-writable.test.js` | 18 pass · 0 fail |
| `UI-199` | `test/UI-199.test.js` + `test/ui-199-price-range-or-on-request.test.js` | 7 · 0 and 9 · 0 |
| `UI-021` | `test/UI-021-CALCULATOR-RANGE.test.js` + `test/ui-022.test.cjs` | pass |
| `UI-022` | `test/ui-022.test.cjs` | pass |
| `CLIENT-CALCULATOR` | `test/client-calculator-2652.test.js` | 16 pass · 0 fail |
| `QUOTE-CANCEL-120-VS-15` | `test/ujv-quote-cancel-default.test.cjs` + `test/uj-quote-cancel-window.test.js` | 4 · 0 and 5 · 0 |
| `COMM-BASE-GUARD` | `test/barrier-COMM-BASE-GUARD.test.js` | 6 pass · 0 fail |
| `COMMISSION-BASE` | `test/uj-commission-base.test.js` | 16 pass · 0 fail |

## Items closed by a commit on this branch

| Item | Commit | Test file | Result |
|---|---|---|---|
| `UJ-ADMIN-04` | `37bf1f3` | `test/model-rates-settings-20270101.test.js` | 18 pass · 0 fail |
| `PERMS-2-AXLE` | `72923ef` | `test/PERMS-2-AXLE.test.js` | 9 pass · 0 fail |
| `UJ-DEP-20` | `72923ef` | `test/UJ-DEP-20-REOPEN.test.js` | 13 pass · 0 fail |
| `UJ-DEP-18` | `72923ef` | `test/UJ-DEP-18-CLIENT-COUNTER.test.js` | 10 pass · 0 fail |
| `UJ-PRICE-03` | `e11beb5` | `test/UJ-PRICE-03-MISSING-DATA.test.js` | 9 pass · 0 fail |
| `UJ-PRICE-04` | `e11beb5` | `test/UJ-PRICE-04-UNIT.test.js` | 14 pass · 0 fail |
| `UJ-PRICE-05` | `e11beb5` | `test/UJ-PRICE-05-QTY.test.js` | 11 pass · 0 fail |
| `UJ-PRICE-18` | `e11beb5` | `test/UJ-PRICE-18-CLIENT-REMIND.test.js` | 6 pass · 0 fail |
| `UJ-DEP-26` | `e11beb5` | `test/uj-dep-26-move-gate.test.js` + `test/p03-UJ-DEP-26-MOVE-WIRING.test.js` | all pass · 4 · 0 |
| `UJ-UNIT-CALC` | `b87002b` | `test/DEF-337-PORTAL-UNIT-MISMATCH.test.js` | 13 pass · 0 fail |
| `OFFER-SAVE-SILENT-FAIL` | `7c07846` | `test/offer-save-silent-fail.test.js` | 9 pass · 0 fail |
| `PRICE-BASIS-REJECTED-1222` + `PRICE-JUMBO-PER-KM` | `28fa79a` | `test/PRICE-BASIS-KM.test.js` | 15 pass · 0 fail |

## Tests that print their own count

The harness prints `النتيجة: نجح N · فشل M`. Tests that count with their own `ok()` helper must hand the counter to
the harness — `H.done(null, { pass, fail })` — otherwise the harness reports its internal zero and the run looks empty
even when the test passed. All test files authored on this branch do this now.
