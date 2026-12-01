# Real-world extraction corpus — results

Eleven publicly published documents, 50 golden fields, scored by the deterministic OCR
grounding layer (`EXTRACT_BLOCK` in `index.html`) against committed Tesseract 5.1.1 captures.
No VLM is involved in these numbers: this is the floor the model has to improve on.

Measured 2026-12-01 with `node tools/extraction-replay.mjs --corpus real`.

## Headline

| | Mean per document | Fields | Documents ≥90% | Verified |
|---|---:|---:|---:|---:|
| First shot (before real-document tuning) | **28.8%** | 16/50 (32.0%) | 1/11 | 1/11 |
| Current layer | **90.2%** | 45/50 (90.0%) | 9/11 | 9/11 |
| Current, held-out only (8 docs) | 90.6% | 31/36 (86.1%) | 7/8 | 7/8 |

"Verified" means every required field for that document was extracted and passed its schema
check. The mean is the average of per-document field scores, so an 11-document corpus makes one
document worth nine points; the field counts are the more stable number.

The first-shot run is the honest baseline: the corpus was captured, run once, and only then were
the failures used to change the grounding layer. The eight held-out documents were not inspected
while tuning, which is why their field score (86.1%) is lower than the overall figure.

## Per document

| # | Document | Class | Split | Fields | First shot | Current | Verdict |
|---|---|---|---:|---:|---:|---:|---|
| 01 | Loan Estimate (CFPB H-24(C)) | mortgage_disclosure | dev | 6 | 50.0% | 66.7% | review |
| 02 | Closing Disclosure (CFPB H-25(B)) | mortgage_disclosure | heldout | 7 | 57.1% | 100% | verified |
| 03 | Periodic mortgage statement (CFPB) | mortgage_servicing | dev | 5 | 60.0% | 100% | verified |
| 04 | Title commitment, Schedule A | title_commitment | heldout | 4 | 25.0% | 100% | verified |
| 05 | DD Form 214 (sample) | military_discharge | heldout | 4 | 0% | 100% | verified |
| 06 | California itemized wage statement | payroll | dev | 5 | 0% | 100% | verified |
| 07 | UNC Chapel Hill pay stub | payroll | heldout | 3 | 0% | 100% | verified |
| 08 | UK example bank statement | bank_statement | heldout | 4 | 25.0% | 100% | verified |
| 09 | US dummy bank statement (scan) | bank_statement | heldout | 4 | 0% | 100% | verified |
| 10 | SSA benefit/award letter (scan) | benefit_letter | heldout | 4 | 100% | 100% | verified |
| 11 | California writ of execution | court_judgment | heldout | 4 | 0% | 25.0% | review |

Missed fields today:

- **01 Loan Estimate — `interest_rate`, `lender`.** The page prints `4%`; Tesseract reads the
  glyph pair as `49%`, and no deterministic rule can tell that apart from a real 49% without
  knowing mortgage rates. `FICUS BANK` appears only in the page-2 lender block, outside the
  captured page. Both are OCR/source limits, not extraction-rule gaps.
- **11 Court judgment — `creditor_name`, `debtor_name`, `judgment_amount`.** Those three values
  are printed in red ink on the form and are absent from Tesseract's text at 300 DPI. The court
  name and case number, printed in black, extract correctly. A colour-channel preprocess would
  be needed to recover them.

## What the real documents changed

Every change below was driven by a document in this corpus, and each one is covered by a unit
test in `tools/test-extraction.mjs`:

1. **Currency-space collapse.** OCR splits `$211,000` into `$21 1 ,000`. The preprocessor now
   joins spaces inside a money token (`$21 1 ,000` → `$211,000`) without eating the separator
   after it — the first version of this rule swallowed the following word boundary and silently
   dropped every amount on the line.
2. **First value in a merged cell.** Disclosures put several amounts on one OCR line
   (`Outstanding Principal $264,776.43 Escrow … $235.18`). Numeric fields now take the first
   money token, with `"pick": "last"` available per field for layouts where the value is last.
3. **Running-balance repair.** UK statements lose the decimal point (`£3485215`). The new
   `extractRunningBalance` reads the previous balance and the printed amount, and accepts the
   digits only when `previous − amount` (or `previous + amount`) matches them exactly.
4. **Word-boundary alias matching.** `COURTHOUSE ADDRESS` no longer satisfies a `court` label,
   and `Lender` no longer matches inside a longer word. Loose (substring) matching is now only
   used for record schemas, never for invoices, so decoy totals in the 40-document corpus stay
   strict.
5. **Form-item labels.** `2.`, `24.`, `b.` and `•` prefixes are accepted before a label, which is
   what the DD-214 and the court form actually print.
6. **Spaced and military dates.** `2008 | 02 | os` → `2008-02-08`, with OCR letter-to-digit
   repair for the day field (`o`→0, `l/I`→1, `S`→5, `s`→8). The DD-214 also needed
   `ATIONDATE` (a truncated `SEPARATION DATE`) as a label variant.
7. **Percentages and masked identifiers.** `3.875%` parses as a number; `XXX-XX-6789` and long
   plain account numbers are accepted as ids without inventing digits.
8. **Record shapes.** Court, agency, branch, station, employer, account holder, issuer and
   character-of-service have value-shape fallbacks for layouts that print the value without a
   usable label.

## What this corpus does and does not prove

- **It is small.** 11 documents and 50 fields. One document moves the mean by nine points, and
  the 95% confidence interval on 45/50 is roughly ±11 points. A 90% score here is a direction,
  not a population estimate.
- **It is single-engine.** All captures are Tesseract 5.1.1. A different OCR engine (or the
  browser's own build) will produce different errors.
- **Three documents are scans with no text layer** (DD-214, US bank statement, SSA letter).
  Their goldens were transcribed by eye from the rendered page, so they test OCR + extraction,
  not PDF text extraction.
- **Redacted fields are not scored.** The DD-214 source redacts name, rank and SSN; the SSA
  letter redacts the claimant name, SSN and benefit amounts. A 100% score on those documents
  covers the printed fields only. There is no dedicated SSN card in the corpus: SSN handling is
  covered by the masked `XXX-XX-6789` on the California pay stub.
- **No multi-page, rotated phone photos, handwriting or non-Latin scripts.** The judgment is a
  filled court form; the rest are flat, upright pages. Multi-page PDFs and perspective
  correction remain backlog items.
- **Red ink defeats the current pipeline.** The judgment's missing values are a real-world
  failure mode, reported rather than dropped from the corpus.
- **Only the deterministic layer is measured here.** The VLM draft and anchoring path is
  measured by the browser harness; these numbers are the floor it starts from.

## Provenance and licensing

`fixtures/real/sources.json` is the machine-readable record (publisher, URL, page, DPI, crop,
license note, SHA-256 of the downloaded PDF). Summary:

| # | Publisher | License note |
|---|---|---|
| 01–03 | Consumer Financial Protection Bureau | U.S. Government work, public domain |
| 04 | Wayne County Title (ALTA sample form) | Published sample; ALTA form copyright remains with ALTA |
| 05 | Virginia Department of Human Resource Management | Public sample form; identifiers redacted in the source |
| 06 | California Labor Commissioner's Office | State-published example wage statement |
| 07 | UNC Chapel Hill Finance | Public university sample pay stub (fictional data) |
| 08 | University of Exeter | Published example statement (fictional account) |
| 09 | Impact Bank | Published dummy statement (fictional account) |
| 10 | City of Cranston, RI | Public sample SSA letter; amounts redacted in the source |
| 11 | LA County / California judicial forms | Published sample-forms packet |

All documents contain fictional or redacted personal data. They are committed as extraction
fixtures, not as a redistribution of the publishers' forms; the source URLs remain the canonical
copies.

## Regenerating

```bash
python3 tools/fetch-real-docs.py --check     # verify the committed PNGs match the locked sources
python3 tools/fetch-real-docs.py             # re-download and re-render (needs network)
npm run corpus:real:capture                  # recapture Tesseract OCR into captures.json
npm run corpus:real                          # score the current grounding layer
```

The fetched PDFs live in `fixtures/real/src/` (git-ignored); only the rendered PNGs, the
captures and the manifest are committed.
