# Accuracy history and the limits of this approach

This file records how the document-extraction accuracy work evolved, what the numbers mean, and where
the approach stops paying off. It is meant to be shared with the corpus and the results tables so the
next person can see both the gains and their cost.

Measured with the deterministic OCR grounding layer (`EXTRACT_BLOCK` in `index.html`) against committed
Tesseract 5.1.1 captures. No VLM is involved. Commands and provenance are at the end.

## Timeline

| Date | Corpus | First shot | After tuning | Notes |
|---|---|---:|---:|---|
| 2026-12-01 | Synthetic 40 documents (279 fields) | — | **100.0%** | Rendered text, fixed seeds; remains the regression backtest |
| 2026-12-01 | Real 11 documents (50 fields) | 28.8% mean, 16/50 | **90.2% mean, 45/50** | CFPB mortgage, title, DD-214, pay stubs, bank statements, SSA, judgment |
| 2026-12-01 | Real 12 more documents (59 fields) | 37.4% mean, 26/59 | **83.5% mean, 51/59** | Second wave: HUD-1, URLA, deed, second DD-214, more pay stubs, W-2, CIBC/BofA, federal judgment |
| 2026-12-01 | **Real 23 documents (109 fields)** | **62.6% mean, 71/109** | **86.7% mean, 96/109 (88.1%)** | 15/23 at ≥90%; 19/23 pass the schema/anchor verdict |

The synthetic corpus never moved: 40/40 verified, 279/279 fields, including after every rule added for
the real documents. That is the backtest working as intended — the new rules are gated on fields that
only appear in record schemas (employer, account holder, grantor, W-2 boxes, statement periods), so
invoices cannot accidentally take those paths.

## What the two rounds changed

Round 1 (11 documents) produced the groundwork: currency-space collapse, first-value-in-merged-cell,
running-balance repair, word-boundary aliases, form-item labels, spaced/military dates, percentages and
masked identifiers, and record-shaped fallbacks.

Round 2 (12 documents) exposed a different set of failures, all layout rather than vocabulary:

1. **Statement periods.** `For May 1 to May 31, 2024` and `1 November 2024 - 30 November 2024` are the
   statement date on bank statements, but the old label pass took `as of July 3, 2024` (the issue date)
   or the period's start date. New `extractStatementPeriod` returns the closing date; schemas opt in
   with `"pick": "period_end"` because some statements have a separate statement date.
2. **Unlabelled header names.** Employers, account holders and lenders often lead the page with no
   label. `extractOrgName` matches a legal suffix (Inc, LLC, University, District, Bank), and
   `extractAddressOwner` reads the name above a street-address block.
3. **Party names printed above their labels.** A federal judgment prints `CCQ, LLC` then `Plaintiff`,
   and `Salt City Construction Management, LLC` then `Defendants`. `extractPartyBefore` reads upwards,
   skipping `vs.`, `and …` and court captions; `extractPartySameLine` preserves the older
   `DEFENDANT: Dale Dallas, et al` layout and trims the procedural suffix.
4. **Multi-line court captions.** `UNITED STATES DISTRICT COURT` + `NORTHERN DISTRICT OF NEW YORK` are
   one court name; `extractCourtCaption` joins the second line when it is a district/division line.
5. **W-2 box pairs.** Boxes 1 and 2 put their labels on one line and their values on the next
   (`44629.35 7631.62`). `extractW2Boxes` assigns by position instead of letting the first label claim
   both amounts.
6. **Pay-stub header rows.** `Employee Info | SSN | Pay Period | Pay Date` with values on the following
   line; the old pass read the header words as the employee name and `STS081` as the SSN.
   `extractPayeeName`, `extractPayDate`, `extractMaskedSsn` and the summary-bar reader take the row.
7. **HUD-1 column flattening.** OCR turns three columns into one line
   (`John F. Doe and Joe S. Title Bank of Roanoke`). `extractHudBlocks` uses the borrower's trailing
   `and`, the lender's `Bank of …` phrase and the settlement-agent name to cut the values apart.
8. **Deeds name their parties in a sentence.** `extractDeedParties` reads the grantor before `GRANTOR`
   and the grantee after `grant(s) to`, so the words "undersigned grantor(s) declare(s)" are not a name.
9. **Currency repair stopped eating the next number.** The OCR repair for `$21 1 ,000` also merged
   `$6,495.66 24 hours` into `6495.6624` and then rejected the token. It now collapses spaces only in
   the integer part, leaving the decimals and the following number alone.
10. **Closing balance with `=` after the date.** `Closing balance on May 31, 2024 = $6,495.66` now
    reads the last amount on the closing line before falling back to the running-balance column.

## Where the numbers come from

The real corpus is split into `dev` (3 documents, inspected while tuning) and `heldout` (20 documents).
The first-shot figure is the score before any rule was added for that wave. The current figure is after
tuning. Both are committed in `fixtures/real/captures.json` and reproduced by:

```bash
npm run corpus:real            # deterministic layer, all 23 documents
npm run corpus:synthetic       # the 40-document regression backtest
npm test                       # 212 unit tests, including the record-shape helpers
npm run check                  # static checks over the page, manifest and aliases
```

## The tuning parabola (why this is close to the useful end)

The first ten rules took the real corpus from 28.8% to 90.2% on eleven documents. The next ten rules
took a *harder* twelve-document wave from 37.4% to 83.5%, and the combined set to 86.7%. That looks like
progress, but the shape underneath is:

- **Most remaining misses are no longer extraction bugs.** All 13 are OCR or source limits: red ink
  absent from the text (three fields on `11-court-judgment`), a name the scan never produced
  (`21-bank-cibc`), `4%` read as `49%` and a lender that only exists on an uncaptured page
  (`01`/`12-loan-estimate`), a low-quality redacted DD-214 (`17`), and a pay date OCR misread as
  `Feb 24` when the page prints `Feb 26` (`18-paystub-gmu`). Two more are OCR artifacts: a lost space
  (`SUEV.SUMMER` in `15-urla-1003`) and a case-mangled party name (`ccqQ, LLC` in `23`).
- **Each new form wants its own rule.** The HUD-1 column reader, W-2 box pairing, deed conveying
  sentence and pay-stub header row are form-specific. They do not generalize to the next title company,
  the next payroll provider, or a different court's caption. A long tail of forms means a long tail of
  readers, and each one is worth less than the last.
- **The easy general rules are gone.** Labels, money tokens, dates and ids are done. What remains is
  layout reconstruction from flattened OCR, which needs positional information the text capture does
  not carry.
- **The marginal return is now below the measurement noise.** One document is 4.3% of the mean and one
  field is 0.9% of the field score. A rule that fixes one document moves the mean by less than the
  confidence interval of a 23-document sample.

This is the parabola: the first fixes are cheap and broad, the later ones are expensive and narrow.
Further tuning of the deterministic layer is likely to overfit the corpus rather than improve real-world
accuracy. That is the point to shift effort to the inputs (image preprocessing, multi-page capture,
per-word confidence) and to the model-assisted path.

## Limitations of this approach

These are expected, not defects to hide. They should travel with any accuracy claim.

1. **Small sample.** 23 documents, 109 fields. The 95% confidence interval on 96/109 is roughly ±6
   points. A 86.7% mean is a direction, not a population estimate. One document moves the mean by 4.3
   points; one field by 0.9.
2. **Hand-transcribed goldens.** Every expected value was read from the rendered page. For multi-line
   blocks the schema chooses a representation (street-only for the URLA and deed addresses, two
   borrowers joined with "and" for the HUD-1). A different but defensible schema choice would change the
   score.
3. **Redacted and blank fields are not scored.** The DD-214 samples redact name, rank, SSN and most
   dates; the SSA letter redacts amounts; the BofA statement redacts the account number. A 100% score on
   those documents covers only the printed fields. There is still no dedicated SSN card in the corpus:
   SSN handling is covered by masked SSNs on pay stubs and a W-2.
4. **"Verified" is not "correct".** The verdict means every required field is present, anchored to OCR
   text, and passes the schema and coverage gates. It does not compare values to the document. An early
   run of `11-court-judgment` returned the court name as both parties and `95` as the amount and still
   passed the verdict; that is why party/amount readings were tightened to report missing rather than
   guess, but the general gap remains. The score, not the verdict, is the accuracy measure.
5. **Single OCR engine.** All captures are Tesseract 5.1.1 at 200–300 DPI. A different engine, a browser
   build, or a phone photo will produce different errors. Nothing here measures engine variance.
6. **No image preprocessing.** Red ink, coloured highlights, low-contrast scans and perspective are not
   corrected. The judgment's red values and the Air Force DD-214's low-quality scan are the direct cost.
   A green-channel/threshold preprocess is the obvious next experiment, but it changes the fixture and
   was deliberately not folded in silently.
7. **Single-page only.** The URLA, HUD-1 and W-2 are multi-page or multi-copy forms; the corpus captures
   one page. Borrower name and loan amount on the URLA live on different pages, so the fixture uses the
   page that carries Section 4 plus the footer name. Multi-page stitching is not tested.
8. **Held-out discipline is imperfect.** The first 11 documents were all inspected before tuning. The
   second 12 were unseen for their first shot, then used to design the rules above, so they are no
   longer held out. A genuinely honest next measurement needs a third wave that is not inspected until
   after the run.
9. **Synthetic backtest is not a proxy for real accuracy.** The 40-document corpus is rendered text with
   fixed fonts and seeds. 100% there says the rules did not regress; it says nothing about scans,
   handwriting, skew or colour.
10. **Deterministic layer only.** The VLM draft, anchoring and patch passes are not measured here. These
    numbers are the floor the model starts from, not the accuracy of the full harness.
11. **No cross-field validation on records.** Invoice arithmetic (subtotal + tax = total) is checked;
    mortgage, payroll and bank records are not reconciled (e.g. principal balance vs payment, gross −
    deductions = net). A wrong but well-formed value can still pass the schema.
12. **Legal/financial meaning is out of scope.** A extracted judgment amount, SSN or balance is a
    transcription, not a verified fact. Redaction, identity and eligibility checks belong to the
    consuming system.

## Source-quality gate (2026-12-01)

The harness now stops when the source cannot support the schema instead of looping. The calibration is
itself a finding: **a hard OCR-confidence floor would have been wrong.** Two synthetic degraded scans read
at 60% and 62% OCR confidence but score 100% because every required field is evidenced; the real corpus's
only 0% document reads at 55% with 0/2 required fields (0/3 scored), and the 25% judgment reads at 90%
with only 2/4 fields.
The stop signal is therefore **required-field coverage**, not mean confidence:

| Condition | Action |
|---|---|
| Required-field coverage ≤ 50% | Stop before the model draft (`insufficient_evidence`; `source_unreadable` if OCR is also <65%) |
| OCR <72% and coverage <75% | One preprocessing retry (2×, grayscale, contrast); stop if still below |
| OCR <65% but coverage ≥75% | Proceed (`low_confidence_complete`) — evidence wins |
| Coverage 50–75% | Proceed with at most one verify pass |
| A field has no OCR candidate | Report it missing; never retry that field |
| Budget | 2 OCR passes, 1 model draft, 1 JSON repair, 1 partial-evidence verify pass |

On the committed corpus this stops 17 (55%, 0/2 required) and 11 (90%, 2/4): raw **86.7%** over 23 becomes
**93.7%** over the 21 resolvable documents (95/102 fields, 88.1% → 93.1% field accuracy). The raw number
remains the headline; the gated number is a coverage-adjusted view, not a replacement. Document 11 is a
red-ink legibility failure at 300 DPI, not a low-resolution scan, so it is reported separately from 17.

Limits of the gate: the thresholds come from 23 real + 40 synthetic documents and are Tesseract-version
dependent; a doc with complete field coverage but wrong values still proceeds (the score catches it); and
page-coverage failures (a lender on page 2) look like missing evidence, not like a bad scan. The right
calibration is a resolution ladder on clean pages (300 → 100 DPI with blur/noise), not more tuning on this
set. The user-facing explanation and the per-status guidance are in `ocr-quality-gate.html`.

## What would actually move the needle next

Ranked by expected value, not by ease:

1. **Image preprocessing before OCR** (channel selection for red ink, adaptive threshold, deskew). This
   is the only way to recover the judgment fields and the low-quality DD-214, and it is a general
   improvement rather than a per-form rule.
2. **Multi-page documents** with a page-role map, so forms like the URLA and HUD-1 are read as one
   document instead of one page.
3. **Per-word OCR confidence routing.** Send low-confidence fields to the VLM or a human instead of
   guessing; the current pipeline uses only the document average.
4. **Positional OCR (TSV/hOCR) for flattened tables.** Most of the remaining layout rules exist because
   plain text loses columns; word boxes would replace several heuristics with one general reader.
5. **A third, untouched wave** of real documents to measure whether the rules generalize or merely fit.
6. **A resolution ladder** to calibrate the gate's 50%/72% boundaries on degraded renders rather than on
   the 23-document corpus.

Not worth doing next: more alias entries for the same forms, more per-document special cases, or
chasing the last redacted fields with string heuristics. Those are the flat part of the curve.

## Provenance and reproduction

- `fixtures/real/sources.json` — publisher, URL, page, DPI, license note and SHA-256 for all 23 sources.
- `fixtures/real/manifest.json` — per-document schema, split and goldens.
- `fixtures/real/RESULTS.md` — current per-document table and what each miss means.
- `fixtures/real/captures.json` — committed Tesseract captures; `npm run corpus:real:capture` refreshes.
- `tools/fetch-real-docs.py` — re-downloads and re-renders the PNGs; `--check` verifies presence.

All documents are public samples, government works, or published fictional statements. Personal data is
fictional or redacted. They are extraction fixtures, not a redistribution of the publishers' forms.
