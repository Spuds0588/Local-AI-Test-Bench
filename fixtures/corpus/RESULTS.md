# Extraction accuracy corpus — results

Forty deterministic documents run through the real bench: Tesseract OCR, the VLM draft, deterministic
OCR anchoring, then the deterministic verdict. No document was dropped, no field was removed from a
golden extraction, and the unaided model score is reported separately from the final score.

- **Corpus v4:** `fixtures/corpus/manifest.json`, rendered by `tools/gen-extraction-corpus.py` with a
  fixed bitmap font and fixed noise seeds. The first ten are the original corpus; 11–20 are the v2 batch,
  21–30 the v3 batch and 31–40 the v4 batch. Every document carries a `split` (`regression` / `dev` /
  `heldout`) and a `class`.
- **Model:** SmolVLM-500M-Instruct, `q8` ONNX via Transformers.js, CPU/WASM (the available WebGPU
  adapter lacks `shader-f16`). The live hard-ten run used `maxTokens: 200`, one pass.
- **Scoring:** every leaf in the document's golden extraction — `vendor`, `invoice_number`,
  `invoice_date`, `currency` where printed, `subtotal`, `tax`, `total`. `line_items` are scored in
  their own column, against the nested array, and are **not** part of the headline score.
- **Model draft** is scored immediately after the model's reply, before any OCR anchoring. **Final** is
  scored after anchoring. **Anchored** counts fields replaced or seeded by a high-confidence OCR
  candidate (printed label or value shape).
- **Verdict** is deterministic: required fields, schema/math checks, OCR grounding, ≥80% anchor coverage
  and OCR confidence ≥50%. The model's own verdict is only a fallback.

## Summary

| Measurement | Documents | Fields | Mean | ≥90% | Verified |
|-------------|-----------|--------|------|------|----------|
| Previous grounding layer (`HEAD`, v2), offline replay | 40 | 279 | 95.0% | 30/40 | 35/40 |
| **Current deterministic layer, offline replay** | 40 | 279 | **100.0%** | 40/40 | 40/40 |
| **Current page, browser OCR-only sweep** | 40 | — | **100.0%** | 40/40 | 40/40 approved |
| Previous layer, full harness, hard ten (live, v2 run) | 10 | 70 | 98.6% | 9/10 | 10/10 |

- Current splits: **regression 100.0%**, **dev 100.0%**, **heldout 100.0%** — 279/279 golden leaves.
- The current layer gains **+5.0 points** over `HEAD` on the same forty captures and fixes five documents
  that previously finished in review.
- Final equals OCR-only on every document in every run: the model draft is weak, and OCR grounding
  carries the result. That is the intended division of labour for a 500M VLM on an OCR task.

## First-shot generalisation

Each new batch was scored once with the then-current layer, before any change was made for it. The
first-shot number is the honest out-of-sample figure; the post-fix number is what this corpus now measures.

| Batch | Documents | First-shot mean | First-shot verified | Gaps it exposed |
|-------|-----------|-----------------|---------------------|-----------------|
| 21–30 (v3) | 10 | 97.1% (68/70) | 9/10 | slash-heavy invoice id truncated at the first segment; a printed currency glyph lost by OCR; an inferred subtotal flagged by grounding |
| 31–40 (v4) | 10 | 88.6% (62/70) | 7/10 | Italian/Dutch/Spanish labels; a decimal comma lost or read as a space; space thousands separator; an `ITEM/QTY/PRICE/TOTAL` table header; repeated trailing header debris |
| After the fixes, all forty | 40 | **100.0% (279/279)** | 40/40 | — |

Because the fixes were informed by those batches, the 100% is a measured result on this corpus, not an
unbiased estimate of accuracy on arbitrary documents. The first-shot rows are the better guide to
behaviour on a genuinely new document class.

## Deterministic layer — 40 documents

`npm run corpus:replay` / `npm run corpus:baseline`, using the committed Tesseract captures. No model
is loaded.

| # | Document | Split | OCR conf. | OCR-only | Anchored | Verdict | Missed |
|---|----------|-------|-----------|----------|----------|---------|--------|
| 01 | `01-hardware-labeled` | regression | 93% | 100.0% | 7 | ✅ verified | — |
| 02 | `02-cafe-labeled` | regression | 92% | 100.0% | 7 | ✅ verified | — |
| 03 | `03-consulting-labeled` | regression | 93% | 100.0% | 8 | ✅ verified | — |
| 04 | `04-eu-labeled` | regression | 92% | 100.0% | 7 | ✅ verified | — |
| 05 | `05-credit-note-labeled` | regression | 95% | 100.0% | 7 | ✅ verified | — |
| 06 | `06-bistro-labeled` | regression | 93% | 100.0% | 7 | ✅ verified | — |
| 07 | `07-bare-receipt` | regression | 94% | 100.0% | 7 | ✅ verified | — |
| 08 | `08-bare-eu` | regression | 93% | 100.0% | 7 | ✅ verified | — |
| 09 | `09-bare-credit` | regression | 93% | 100.0% | 7 | ✅ verified | — |
| 10 | `10-degraded-scan` | regression | 60% | 100.0% | 7 | ✅ verified | — |
| 11 | `11-label-above` | dev | 94% | 100.0% | 7 | ✅ verified | — |
| 12 | `12-decoy-totals` | dev | 94% | 100.0% | 7 | ✅ verified | — |
| 13 | `13-swiss-separators` | dev | 88% | 100.0% | 7 | ✅ verified | — |
| 14 | `14-trailing-minus` | heldout | 93% | 100.0% | 7 | ✅ verified | — |
| 15 | `15-ambiguous-date` | dev | 95% | 100.0% | 7 | ✅ verified | — |
| 16 | `16-hard-degraded` | dev | 65% | 100.0% | 7 | ✅ verified | — |
| 17 | `17-bare-four` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 18 | `18-table-wrapped` | heldout | 92% | 100.0% | 8 | ✅ verified | — |
| 19 | `19-no-currency` | heldout | 94% | 100.0% | 6 | ✅ verified | — |
| 20 | `20-french-labels` | dev | 91% | 100.0% | 7 | ✅ verified | — |
| 21 | `21-eu-german` | heldout | 89% | 100.0% | 7 | ✅ verified | — |
| 22 | `22-uk-vat` | heldout | 93% | 100.0% | 7 | ✅ verified | — |
| 23 | `23-credit-parens` | heldout | 89% | 100.0% | 7 | ✅ verified | — |
| 24 | `24-long-vendor` | heldout | 93% | 100.0% | 7 | ✅ verified | — |
| 25 | `25-tax-exempt` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 26 | `26-degraded-strong` | heldout | 62% | 100.0% | 7 | ✅ verified | — |
| 27 | `27-month-date` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 28 | `28-canadian-hst` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 29 | `29-total-below` | heldout | 91% | 100.0% | 7 | ✅ verified | — |
| 30 | `30-inferred-subtotal` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 31 | `31-spanish-labels` | heldout | 93% | 100.0% | 7 | ✅ verified | — |
| 32 | `32-italian-labels` | heldout | 90% | 100.0% | 7 | ✅ verified | — |
| 33 | `33-dutch-labels` | heldout | 89% | 100.0% | 7 | ✅ verified | — |
| 34 | `34-amount-due-code` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 35 | `35-table-item-header` | heldout | 94% | 100.0% | 8 | ✅ verified | — |
| 36 | `36-date-ymd-slash` | heldout | 90% | 100.0% | 7 | ✅ verified | — |
| 37 | `37-french-space-thousands` | heldout | 88% | 100.0% | 7 | ✅ verified | — |
| 38 | `38-degraded-third` | heldout | 70% | 100.0% | 7 | ✅ verified | — |
| 39 | `39-us-plain-2` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 40 | `40-uk-ambiguous` | heldout | 93% | 100.0% | 7 | ✅ verified | — |

The degraded documents still carry real OCR damage (`26-degraded-strong` has 62% OCR confidence and
`38-degraded-third` 70%), and all of them extract and verify. There is no below-90% document left.

## Line items

`line_items` are scored separately because the label-free documents cannot ground them.

| Document | Header | Line items |
|----------|--------|------------|
| `18-table-wrapped` | `DESCRIPTION QTY RATE AMOUNT` | **100.0%** (wrapped description continued onto its row) |
| `35-table-item-header` | `ITEM QTY PRICE TOTAL` | **100.0%** |
| Both | — | **2/2 exact** |

The table reader takes a row's own quantity, rate and amount, continues a wrapped description, and stops
at the totals block. The browser runner now scores line items against the nested array rather than the
whole draft.

## Full harness

Live headed-Chromium runs, model `vl-smolvlm-500m`, `maxTokens: 200`, `maxPasses: 1`.

- **v2 run, hard ten:** **98.6%** final, 10/10 verified, model draft 7.1% over the eight parseable replies
  (4/70 fields; 5.7% if the two no-JSON replies count as zero). Raw export:
  `fixtures/corpus/runs/v2-hard-full.json`.
- **v3 ten (21–30):** a full-model run was started against the updated page but did not complete in this
  session — SmolVLM-500M on CPU/WASM advanced at roughly one document every several minutes. No result is
  claimed for it. The final accuracy it would report is the deterministic OCR-only path below, which is
  what the browser sweep measured directly.

## Browser end-to-end sweep

`window.__extractionLab.ocrOnly({})` in a headed Chromium tab, 2026-12-01T17:05:11Z, all forty documents:
**40/40 documents, 100.0% field accuracy, 40/40 approved**, including both line-item documents at 100%.
This runs the shipped page, real Tesseract and the real corpus files, with no model loaded.

## What 100% on this corpus does and does not prove

- 279 of 279 golden fields matched, so the measured field accuracy is **100.0%**.
- With zero misses, the 95% two-sided Clopper–Pearson lower bound for 279/279 is **98.7%**. At the
  document level, 40/40 gives a lower bound of **91.2%**.
- A 99.9% lower bound with zero misses needs roughly **3,000 fields** (about 430 documents); a 99% lower
  bound needs about **367 fields** (about 53 documents). This corpus therefore establishes 100% measured
  accuracy and at least 98.7% at 95% confidence; it does not, on its own, establish 99.9%.
- The next meaningful step is not more variants of the same synthetic layouts but a larger batch of
  independently produced documents (ideally real scans), scored first-shot before any tuning.

## What changed in this pass

- **Grounding v3:** degraded header cleanup (box artefacts and repeated trailing debris), slash-heavy
  invoice ids, candidate-aware grounding so arithmetically inferred values are not flagged, missing
  tax/subtotal inferred from the other two printed amounts, a decimal comma recovered from
  `subtotal + tax` when OCR loses or spaces it, space thousands separators, `CAD`, and localised aliases
  for Spanish, Italian and Dutch (plus more date/vendor labels).
- **Line items:** a deterministic table reader (description, quantity, rate, amount, wrapped rows) that
  handles `DESCRIPTION/QTY/RATE/AMOUNT` and `ITEM/QTY/PRICE/TOTAL` headers, exposed as a high-confidence
  `line_items` candidate; the browser runner scores it against the nested golden array.
- **Corpus v4:** twenty additional documents (21–40) across German, British, Canadian, Spanish, Italian,
  Dutch, French and US layouts, credit notes, tax-exempt and inferred-subtotal arithmetic, three degraded
  scans, four line-item tables and a no-subtotal document.

## Reproduce

```bash
# deterministic layer: no browser, no model download
npm run corpus:replay
npm run corpus:baseline   # HEAD vs current, same captures

# one split or one document
npm run corpus:replay -- --split heldout --json
npm run corpus:replay -- --only 16-hard-degraded,32-italian-labels --json

# full harness in a browser
python3 -m http.server 3000
# open http://localhost:3000 -> Document extraction -> select SmolVLM-500M-Instruct
# -> Run extraction corpus

# autonomous equivalent from the page console
window.__extractionLab.ocrOnly({})
window.__extractionLab.run({ maxTokens: 200, maxPasses: 1, captureOcr: true })
```

`npm test` covers the grounding heuristics, the deterministic verdict, the JSON salvage and the
container-shape coercion; `npm run check -- --offline` additionally verifies the 40-document manifest,
the split/class coverage and the runner wiring.
