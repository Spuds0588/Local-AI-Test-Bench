# Real-world extraction corpus — results

Twenty-three publicly published documents, 109 golden fields, scored by the deterministic OCR
grounding layer (`EXTRACT_BLOCK` in `index.html`) against committed Tesseract 5.1.1 captures.
No VLM is involved in these numbers: this is the floor the model has to improve on.

Measured 2026-12-01 with `node tools/extraction-replay.mjs --corpus real`. The tuning history and
the limits of the approach are in [`history.md`](../../history.md).

## Headline

| | Mean per document | Fields | Documents ≥90% | Verified |
|---|---:|---:|---:|---:|
| First shot, all 23 | **62.6%** | 71/109 (65.1%) | 10/23 | 12/23 |
| Current, all 23 | **86.7%** | 96/109 (88.1%) | 15/23 | 19/23 |
| First shot, second wave (12 new docs) | 37.4% | 26/59 (44.1%) | 1/12 | 3/12 |
| Current, second wave | 83.5% | 51/59 (86.4%) | 7/12 | 8/12 |
| Current, held-out only (20 docs) | 86.3% | 82/93 (88.2%) | 13/20 | 17/20 |

"Verified" means every required field is present, anchored to OCR text, and passes the schema and
coverage gates. It does **not** compare the values with the document; the field score is the accuracy
measure. A document can be verified with wrong values (see the judgment note below).

With the source-quality gate applied, 11 and 17 stop before the model draft (11 is red-ink at 300 DPI;
17 is a low-quality redacted scan). The 21 resolvable documents score **93.7% mean, 95/102 fields**, while
the raw 86.7% remains the headline. The gate and its calibration are documented in
[`ocr-quality-gate.html`](../../ocr-quality-gate.html) and [`history.md`](../../history.md).

The first-shot run is the honest baseline: the twenty-three documents were captured and run once,
then the failures were used to change the grounding layer. The first eleven were seen during round 1;
the twelve new documents were unseen for their first shot and only then used for tuning.

## Per document

| # | Document | Class | Split | Fields | First shot | Current | Fields correct | Verdict |
|---|---|---|---:|---:|---:|---:|---:|---|
| 01 | Loan Estimate (CFPB H-24(C)) | mortgage_disclosure | dev | 6 | 66.7% | 66.7% | 4/6 | review |
| 02 | Closing Disclosure (CFPB H-25(B)) | mortgage_disclosure | heldout | 7 | 100% | 100% | 7/7 | verified |
| 03 | Periodic mortgage statement (CFPB) | mortgage_servicing | dev | 5 | 100% | 100% | 5/5 | verified |
| 04 | Title commitment, Schedule A | title_commitment | heldout | 4 | 100% | 100% | 4/4 | verified |
| 05 | DD Form 214 (Virginia sample) | military_discharge | heldout | 4 | 100% | 100% | 4/4 | verified |
| 06 | California itemized wage statement | payroll | dev | 5 | 100% | 100% | 5/5 | verified |
| 07 | UNC Chapel Hill pay stub | payroll | heldout | 3 | 100% | 100% | 3/3 | verified |
| 08 | UK example bank statement | bank_statement | heldout | 4 | 100% | 100% | 4/4 | verified |
| 09 | US dummy bank statement (scan) | bank_statement | heldout | 4 | 100% | 100% | 4/4 | verified |
| 10 | SSA benefit/award letter (scan) | benefit_letter | heldout | 4 | 100% | 100% | 4/4 | verified |
| 11 | California writ of execution | court_judgment | heldout | 4 | 25.0% | 25.0% | 1/4 | review |
| 12 | Loan Estimate fixed-rate (H-24(B)) | mortgage_disclosure | heldout | 6 | 83.3% | 83.3% | 5/6 | review |
| 13 | Closing Disclosure refinance (H-25(E)) | mortgage_disclosure | heldout | 7 | 100% | 100% | 7/7 | verified |
| 14 | HUD-1 settlement statement | mortgage_settlement | heldout | 5 | 40.0% | 100% | 5/5 | verified |
| 15 | Uniform Residential Loan Application | mortgage_application | heldout | 4 | 50.0% | 75.0% | 3/4 | verified |
| 16 | Grant deed (California sample) | title_deed | heldout | 4 | 25.0% | 100% | 4/4 | verified |
| 17 | DD Form 214 (Air Force example) | military_discharge | heldout | 3 | 0% | 0% | 0/3 | review |
| 18 | Earnings statement (GMU sample) | payroll | heldout | 6 | 0% | 83.3% | 5/6 | verified |
| 19 | School district pay stub (NUSD) | payroll | heldout | 5 | 40.0% | 100% | 5/5 | verified |
| 20 | Form W-2 (Pitt sample) | tax_form | heldout | 5 | 20.0% | 100% | 5/5 | verified |
| 21 | CIBC account statement | bank_statement | heldout | 5 | 40.0% | 80.0% | 4/5 | verified |
| 22 | Bank of America business statement | bank_statement | heldout | 4 | 50.0% | 100% | 4/4 | verified |
| 23 | Federal default judgment | court_judgment | heldout | 5 | 0% | 80.0% | 4/5 | verified |

## Remaining misses (13 fields, 9 documents)

These are reported, not dropped.

| Document | Missed field | Why |
|---|---|---|
| 01 Loan Estimate | `interest_rate` | The page prints `4%`; Tesseract reads `49%`. No rule can distinguish that from a real 49% without a rate prior. |
| 01, 12 Loan Estimate | `lender` | `FICUS BANK` appears only in the page-2 lender block, outside the captured page. |
| 11 Court judgment | `creditor_name`, `debtor_name`, `judgment_amount` | Parties and the $5,000 total are printed in red ink and absent from Tesseract's text at 300 DPI. Court and case number (black) extract. The black "1. Total Judgment" line reads `$95.00`, which is a different line, not the writ total. |
| 15 URLA | `borrower_name` | OCR renders `SUE V. SUMMER` as `SUEV.SUMMER`; the value is present but the spacing is gone. |
| 17 DD-214 (Air Force) | `branch`, `character_of_service`, `primary_specialty` | Low-quality scan with heavy redaction; OCR confidence 55%. `sRwy/aRNG` is not recoverable as `ARMY/ARNG`. |
| 18 Pay stub (GMU) | `pay_date` | The page prints `Feb 26, 2020`; OCR reads `Feb 24, 2020`. |
| 21 CIBC statement | `account_holder` | `JOHN DOE` is visible but absent from the OCR text (the name is inside a graphic block). |
| 23 Federal judgment | `creditor_name` | OCR reads `ccqQ, LLC` for `CCQ, LLC`; the extra/mis-cased `Q` cannot be corrected honestly. |

Every remaining miss is an OCR or source limitation (red ink, redaction, page coverage, a lost space,
a misread date or a mangled glyph) rather than a layout rule that has not been written yet.

## What the real documents changed

Round 1 (11 documents) produced: currency-space collapse, first-value-in-a-merged-cell, running-balance
decimal repair, word-boundary aliases, form-item labels (`2.`, `24.`, `b.`), spaced/military dates with
OCR digit repair, percentage parsing, masked/long identifiers, and record-shaped fallbacks.

Round 2 (12 documents) added:

1. **Statement periods** — `For May 1 to May 31, 2024` returns the closing date; schemas opt in with
   `"pick": "period_end"`.
2. **Unlabelled header names** — `extractOrgName` (legal suffix) and `extractAddressOwner` (name above
   the street address).
3. **Parties above their labels** — `extractPartyBefore` / `extractPartySameLine`, with `vs.`, `and …`
   and court captions skipped and `et al.` trimmed.
4. **Multi-line court captions** — `UNITED STATES DISTRICT COURT` + `NORTHERN DISTRICT OF NEW YORK`.
5. **W-2 box pairs** — labels on one line, values on the next, assigned by position.
6. **Pay-stub header rows** — employee name, masked SSN, pay date and the six-amount summary bar.
7. **HUD-1 column flattening** — borrow the trailing `and`, the lender's `Bank of …`, the settlement agent
   to split the flattened three-column line.
8. **Deed conveying sentences** — grantor before `GRANTOR`, grantee after `grant(s) to`.
9. **Currency repair fixed** — collapse spaces only in the integer part, so `$6,495.66 24 hours` stays
   one amount plus one number instead of becoming `6495.6624`.
10. **Closing balance with `=`** — read the last amount on the closing line before the balance column.

## What this corpus does and does not prove

- **It is small.** 23 documents and 109 fields. The 95% confidence interval on 96/109 is roughly ±6
  points; one document moves the mean by 4.3 points. A 86.7% score is a direction, not a population
  estimate.
- **It is single-engine and single-page.** All captures are Tesseract 5.1.1 at 200–300 DPI, one page per
  document. A different engine, a phone photo or a multi-page form will produce different errors.
- **Redacted fields are not scored.** The DD-214 sources redact name, rank and SSN; the SSA letter
  redacts amounts; the BofA statement redacts the account number. A perfect score on those documents
  covers only the printed fields. SSN coverage is the masked SSN on pay stubs and the W-2; there is no
  dedicated SSN card in the corpus.
- **"Verified" is not "correct".** The verdict checks presence, anchoring and coverage. The red-ink
  judgment can satisfy the schema with wrong values; the field score is what catches that. Treat the
  verdict as a pipeline gate, not an accuracy claim.
- **Goldens involve schema choices.** Multi-line addresses are scored as street-only for the URLA and
  deed; the HUD-1 joins two borrowers with "and". A different but defensible representation would
  change the score.
- **The synthetic backtest stayed at 100%.** 40/40 documents and 279/279 fields after every rule. That
  proves the new record-shaped rules did not regress invoices; it does not prove real-world accuracy.
- **The deterministic layer is all that is measured.** The VLM draft and anchoring path are measured by
  the browser harness; these numbers are its floor.

## Provenance and licensing

`fixtures/real/sources.json` is the machine-readable record (publisher, URL, page, DPI, crop, license
note, SHA-256 of the downloaded PDF). Summary:

| # | Publisher | License note |
|---|---|---|
| 01–03, 12–13 | Consumer Financial Protection Bureau | U.S. Government work, public domain |
| 04 | Wayne County Title (ALTA sample form) | Published sample; ALTA form copyright remains with ALTA |
| 05 | Virginia Department of Human Resource Management | Public sample form; identifiers redacted in the source |
| 06 | California Labor Commissioner's Office | State-published example wage statement |
| 07 | UNC Chapel Hill Finance | Public university sample pay stub (fictional data) |
| 08 | University of Exeter | Published example statement (fictional account) |
| 09 | Impact Bank | Published dummy statement (fictional account) |
| 10 | City of Cranston, RI | Public sample SSA letter; amounts redacted in the source |
| 11 | LA County / California judicial forms | Published sample-forms packet |
| 14 | Covenant Real Estate Services | Published completed HUD-1 sample (public form) |
| 15 | Freddie Mac / Fannie Mae | Sample Form 1003 distributed for illustration |
| 16 | DeedNetwork / uDeed | Sample deed package (fictional parties) |
| 17 | SUNY Schenectady | Public VA education packet with a DD-214 example |
| 18 | George Mason University OIPS | Public sample pay stub (fictional data) |
| 19 | Newark Unified School District | Public sample pay stub (fictional employee) |
| 20 | University of Pittsburgh Payroll | Public sample W-2 (fictional data) |
| 21 | CIBC (sample distributed by a lender) | Published sample statement (fictional account) |
| 22 | Bank of America (customer-published) | Published statement; account number redacted in the source |
| 23 | U.S. District Court, N.D.N.Y. (GovInfo) | U.S. Government work, public domain |

All documents contain fictional or redacted personal data. They are committed as extraction fixtures,
not as a redistribution of the publishers' forms; the source URLs remain the canonical copies.

## Regenerating

```bash
python3 tools/fetch-real-docs.py --check     # verify the committed PNGs are present
python3 tools/fetch-real-docs.py             # re-download and re-render (needs network)
npm run corpus:real:capture                  # recapture Tesseract OCR into captures.json
npm run corpus:real                          # score the current grounding layer
```

The fetched PDFs live in `fixtures/real/src/` (git-ignored); only the rendered PNGs, the captures,
the lock file and the manifest are committed.
