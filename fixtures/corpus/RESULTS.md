# Extraction accuracy corpus — results

Two consecutive full runs of the committed 10-document corpus through the real bench: Tesseract OCR,
the VLM draft, deterministic OCR anchoring, then the deterministic verdict. No document was dropped or
narrowed, and the unaided model score is reported separately from the final score.

- **Model:** SmolVLM-500M-Instruct, `q8` ONNX via Transformers.js 4.2.0, CPU/WASM (the available WebGPU
  adapter lacks `shader-f16`).
- **Corpus:** `fixtures/corpus/manifest.json`, rendered by `tools/gen-extraction-corpus.py` with a fixed
  bitmap font and a fixed noise seed. Regenerating writes byte-identical PNGs and manifest.
- **Scoring:** every leaf in the document's golden extraction — `vendor`, `invoice_number`,
  `invoice_date`, `currency` where printed, `subtotal`, `tax`, `total`. `line_items` appear in two
  documents but are not scored, because the label-free documents cannot ground them.
- **Model draft** is scored immediately after the model's reply, before any OCR anchoring. **Final** is
  scored after anchoring. **Anchored** counts fields replaced or seeded by a high-confidence OCR
  candidate (printed label or value shape).
- **Verdict** is deterministic: required fields, schema/math checks, OCR grounding, ≥80% anchor
  coverage and OCR confidence ≥50%. The model's own verdict is only a fallback.

## Run 1 — 2026-11-26T17:32:38Z

| # | Document | Class | OCR conf. | Model draft | Final | Anchored | Verdict |
|---|----------|-------|-----------|-------------|-------|----------|---------|
| 01 | `01-hardware-labeled` | US invoice, thousands separator, line-item table, `$` totals | 93% | 28.6% | **100%** | 5 | ✅ verified |
| 02 | `02-cafe-labeled` | Receipt, abbreviated month, USD | 92% | 14.3% | **100%** | 6 | ✅ verified |
| 03 | `03-consulting-labeled` | Services invoice, line-item table, zero tax, USD | 93% | 0.0% | **100%** | 7 | ✅ verified |
| 04 | `04-eu-labeled` | German invoice, dotted date, decimal comma, EUR | 92% | — | **100%** | 7 | ✅ verified |
| 05 | `05-credit-note-labeled` | Credit note, negative amounts in parentheses | 95% | 0.0% | **100%** | 7 | ✅ verified |
| 06 | `06-bistro-labeled` | GBP bistro bill, dash-separated date | 93% | 0.0% | **100%** | 7 | ✅ verified |
| 07 | `07-bare-receipt` | **Label-free** receipt: header, id, date, three bare amounts | 94% | 0.0% | **100%** | 7 | ✅ verified |
| 08 | `08-bare-eu` | **Label-free** EU receipt: comma decimals, EUR | 93% | 0.0% | **100%** | 7 | ✅ verified |
| 09 | `09-bare-credit` | **Label-free** credit: negative totals, values only | 93% | 28.6% | **100%** | 5 | ✅ verified |
| 10 | `10-degraded-scan` | **Degraded** scan: 1.2° skew, 0.72 contrast, speckle | 60% | 42.9% | **100%** | 4 | ✅ verified |

- **Overall final accuracy: 100.0%** (70/70 scored fields).
- **Lowest document: 100%.** No class fell short of 95%.
- **Model draft (unaided): 11.4% mean**, 0/70 fields on six documents, before anchoring.

## Run 2 — 2026-11-26T17:52:29Z

| # | Document | Class | OCR conf. | Model draft | Final | Anchored | Verdict |
|---|----------|-------|-----------|-------------|-------|----------|---------|
| 01 | `01-hardware-labeled` | US invoice, thousands separator, line-item table, `$` totals | 93% | 28.6% | **100%** | 5 | ✅ verified |
| 02 | `02-cafe-labeled` | Receipt, abbreviated month, USD | 92% | 14.3% | **100%** | 6 | ✅ verified |
| 03 | `03-consulting-labeled` | Services invoice, line-item table, zero tax, USD | 93% | 0.0% | **100%** | 7 | ✅ verified |
| 04 | `04-eu-labeled` | German invoice, dotted date, decimal comma, EUR | 92% | — | **100%** | 7 | ✅ verified |
| 05 | `05-credit-note-labeled` | Credit note, negative amounts in parentheses | 95% | 0.0% | **100%** | 7 | ✅ verified |
| 06 | `06-bistro-labeled` | GBP bistro bill, dash-separated date | 93% | 0.0% | **100%** | 7 | ✅ verified |
| 07 | `07-bare-receipt` | **Label-free** receipt: header, id, date, three bare amounts | 94% | 0.0% | **100%** | 7 | ✅ verified |
| 08 | `08-bare-eu` | **Label-free** EU receipt: comma decimals, EUR | 93% | 0.0% | **100%** | 7 | ✅ verified |
| 09 | `09-bare-credit` | **Label-free** credit: negative totals, values only | 93% | 28.6% | **100%** | 5 | ✅ verified |
| 10 | `10-degraded-scan` | **Degraded** scan: 1.2° skew, 0.72 contrast, speckle | 60% | 42.9% | **100%** | 4 | ✅ verified |

- **Overall final accuracy: 100.0%** (70/70 scored fields).
- **Lowest document: 100%.** No class fell short of 95%.
- **Model draft (unaided): 11.4% mean**, identical to run 1.

## What the numbers mean

The final result is correct on every document class, including the three label-free receipts and the
degraded scan. It is also *attributable*: the 500M model's unaided draft is weak (11.4% mean, 0/70 on
most documents), and every document is carried by deterministic OCR grounding. That is the intended
division of labour for a 500M VLM on an OCR task — Tesseract is authoritative for characters, the model
contributes layout and fields that grounding cannot reach — not evidence that the VLM alone extracts
these documents.

The degraded scan is the closest to the edge: OCR confidence 60% (above the 50% approval gate), 4 of 6
required fields grounded directly, with the remaining values grounded by the amount triple. Every run
still finishes **approved (deterministic)**, never `needs review`.

## Reproduce

```bash
# regenerate the corpus (byte-identical output)
python3 -m venv .venv && .venv/bin/pip install pillow
.venv/bin/python tools/gen-extraction-corpus.py

# run the bench
python3 -m http.server 3000
# open http://localhost:3000 → Document extraction → Run 10-document corpus
```

`npm test` covers the grounding heuristics, the deterministic verdict and the container-shape coercion;
`npm run check` additionally verifies the corpus manifest, the label-free/degraded coverage and the
runner wiring.
