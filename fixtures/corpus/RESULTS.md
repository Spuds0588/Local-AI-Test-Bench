# Extraction accuracy corpus — results

Twenty deterministic documents run through the real bench: Tesseract OCR, the VLM draft, deterministic
OCR anchoring, then the deterministic verdict. No document was dropped or narrowed. The unaided model
score is reported separately from the final score.

- **Corpus v2:** `fixtures/corpus/manifest.json`, rendered by `tools/gen-extraction-corpus.py` with a
  fixed bitmap font and fixed noise seeds. The first ten documents are the original corpus; the v2 ten
  add the failure modes the easy corpus could not expose. Every document carries a `split`
  (`regression` / `dev` / `heldout`) and a `class`.
- **Model:** SmolVLM-500M-Instruct, `q8` ONNX via Transformers.js, CPU/WASM (the available WebGPU
  adapter lacks `shader-f16`). The live hard-ten run used `maxTokens: 200`, one pass.
- **Scoring:** every leaf in the document's golden extraction — `vendor`, `invoice_number`,
  `invoice_date`, `currency` where printed, `subtotal`, `tax`, `total`. `line_items` are reported in
  their own column and are **not** part of the headline score, because the label-free documents cannot
  ground them.
- **Model draft** is scored immediately after the model's reply, before any OCR anchoring. **Final** is
  scored after anchoring. **Anchored** counts fields replaced or seeded by a high-confidence OCR
  candidate (printed label or value shape).
- **Verdict** is deterministic: required fields, schema/math checks, OCR grounding, ≥80% anchor coverage
  and OCR confidence ≥50%. The model's own verdict is only a fallback.

## Summary

| Measurement | Documents | Mean | ≥90% | Verified |
|-------------|-----------|------|------|----------|
| Previous grounding layer (`HEAD`), offline replay | 20 | 91.4% | 14/20 | 17/20 |
| **Current deterministic layer, offline replay** | 20 | **99.3%** | 19/20 | 20/20 |
| **Current full harness, hard ten** (real Tesseract + SmolVLM-500M q8) | 10 | **98.6%** | 9/10 | 10/10 |
| Current full harness, original ten (committed v1 runs) | 10 | 100% | 10/10 | 10/10 |

- Current splits: **regression 100.0%**, **dev 97.6%**, **heldout 100.0%**.
- The deterministic layer gains **+7.9 points** over `HEAD` on the same twenty captures.
- Final equals OCR-only on every document in this run: the model draft is weak, and OCR grounding
  carries the result. That is the intended division of labour for a 500M VLM on an OCR task.

## Deterministic layer — 20 documents

`npm run corpus:replay` / `npm run corpus:baseline`, using the committed Tesseract captures. No model
is loaded.

| # | Document | Split | OCR conf. | OCR-only | Anchored | Verdict | Missed |
|---|----------|-------|-----------|----------|----------|---------|--------|
| 01 | `01-hardware-labeled` | regression | 93% | 100.0% | 7 | ✅ verified | — |
| 02 | `02-cafe-labeled` | regression | 92% | 100.0% | 7 | ✅ verified | — |
| 03 | `03-consulting-labeled` | regression | 93% | 100.0% | 7 | ✅ verified | — |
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
| 16 | `16-hard-degraded` | dev | 65% | **85.7%** | 7 | ✅ verified | `vendor` |
| 17 | `17-bare-four` | heldout | 94% | 100.0% | 7 | ✅ verified | — |
| 18 | `18-table-wrapped` | heldout | 92% | 100.0% | 7 | ✅ verified | — |
| 19 | `19-no-currency` | heldout | 94% | 100.0% | 6 | ✅ verified | — |
| 20 | `20-french-labels` | dev | 91% | 100.0% | 7 | ✅ verified | — |

The only shortfall is `16-hard-degraded` at **85.7%**: six of seven fields are exact, but the vendor
line is OCR-read as `| IRONWOOD ELECTRIC oo |` instead of `Ironwood Electric`. The border pipes and
trailing `oo` are scan noise, not a wrong business value. It still verifies because all six required
fields are anchored and OCR confidence (65%) clears the 50% gate; `vendor` is not one of the required
fields. This is a genuine below-90% document class, so it is reported rather than dropped.

## Full harness — hard ten

Live headed-Chromium run, 2026-12-01T15:25:54Z, model `vl-smolvlm-500m`, `maxTokens: 200`,
`maxPasses: 1`, all ten v2 documents. Raw export: `fixtures/corpus/runs/v2-hard-full.json`.

| # | Document | OCR conf. | OCR-only | Model draft | Final | Line items | Anchored | Verdict |
|---|----------|-----------|----------|-------------|-------|------------|----------|---------|
| 11 | `11-label-above` | 94% | 100.0% | 0.0% | **100.0%** | — | 7 | ✅ verified |
| 12 | `12-decoy-totals` | 94% | 100.0% | 42.9% | **100.0%** | — | 4 | ✅ verified |
| 13 | `13-swiss-separators` | 88% | 100.0% | — | **100.0%** | — | 7 | ✅ verified |
| 14 | `14-trailing-minus` | 93% | 100.0% | 0.0% | **100.0%** | — | 7 | ✅ verified |
| 15 | `15-ambiguous-date` | 95% | 100.0% | 0.0% | **100.0%** | — | 7 | ✅ verified |
| 16 | `16-hard-degraded` | 65% | 85.7% | 0.0% | **85.7%** | — | 7 | ✅ verified |
| 17 | `17-bare-four` | 94% | 100.0% | 14.3% | **100.0%** | — | 6 | ✅ verified |
| 18 | `18-table-wrapped` | 92% | 100.0% | 0.0% | **100.0%** | 0.0% | 7 | ✅ verified |
| 19 | `19-no-currency` | 94% | 100.0% | — | **100.0%** | — | 6 | ✅ verified |
| 20 | `20-french-labels` | 91% | 100.0% | 0.0% | **100.0%** | — | 7 | ✅ verified |

- **Final: 98.6%** (10 documents, 9/10 at 100%).
- **OCR-only: 98.6%**; final and OCR-only are identical because anchoring resolves every field it can
  prove and the model does not improve the remaining one.
- **Model draft: 7.1% mean over the eight documents that produced a parseable draft** (4/70 fields,
  5.7%, if the two no-JSON replies count as zero). Documents 13 and 19 returned no parseable JSON
  object at all; document 13's raw reply (prose) is preserved in `runs/parser-check-doc13.json`. The
  500M model is not the source of the final accuracy.
- **Line items:** the wrapped `18-table-wrapped` table scores 0.0% on line items. This is a known gap,
  reported separately and excluded from the headline number.
- Every document finished `verified`; none ended in `needs review`.

### Post-edit browser check

After adding the JSON-reply salvage and the `rawReply` export, the page was reloaded and
`13-swiss-separators` was run alone: **final 100.0%, OCR-only 100.0%, model draft —**. The raw reply was
plain prose with no JSON, so there was nothing for the salvage to parse; the deterministic layer still
finished the document. The export (`fixtures/corpus/runs/parser-check-doc13.json`) confirms the edited
page runs end-to-end and preserves the raw reply.

## What changed in this pass

- **Ten-document v2 corpus** with `split` and `class` tags. New cases: label-above-value, decoy
  previous-balance totals, Swiss/CHF apostrophe separators, trailing-minus credit, locale-resolved
  ambiguous date, a harder degraded scan, four bare amounts with no labels, a wrapped line-item table,
  a no-currency document and French labels.
- **Grounding v2:** next-line label/value pairing, decoy-total exclusion, French aliases, CHF and Swiss
  separators, trailing-minus credits, a math-inferred lost total sign, locale-aware ambiguous dates,
  four-digit EU amounts, and unknown-key pruning. The deterministic verdict's coverage and OCR
  confidence gates are configurable.
- **Offline replay:** `tools/extraction-replay.mjs` captures Tesseract once and evaluates the shipped
  `EXTRACT_BLOCK` helpers without a browser or model. It produced the 91.4% → 99.3% comparison in
  seconds and regenerates `captures.json` only when asked.
- **Browser lab:** `window.__extractionLab` (`run`, `ocrOnly`, `status`, `last`, `download`, `abort`)
  plus **⚡ OCR-only sweep** and **⬇️ Run JSON** make a full pass autonomous and reproducible without
  wizard clicks.
- **JSON reply salvage:** the parser now chooses the largest outermost object in a reply instead of the
  first balanced one, so an empty `{}` prefix cannot discard a real extraction. This was added after the
  measured hard-ten run; it is unit-tested, and the two hard-run no-JSON replies (13, 19) contain
  nothing for it to salvage.

## Reproduce

```bash
# deterministic layer: no browser, no model download
npm run corpus:replay
npm run corpus:baseline   # HEAD vs current, same captures

# one split only
npm run corpus:replay -- --split heldout --json

# full harness in a browser
python3 -m http.server 3000
# open http://localhost:3000 -> Document extraction -> select SmolVLM-500M-Instruct
# -> Run extraction corpus

# autonomous equivalent from the page console
window.__extractionLab.run({ maxTokens: 200, maxPasses: 1, captureOcr: true })
window.__extractionLab.run({
  ids: ['11-label-above','12-decoy-totals','13-swiss-separators','14-trailing-minus',
        '15-ambiguous-date','16-hard-degraded','17-bare-four','18-table-wrapped',
        '19-no-currency','20-french-labels'],
  maxTokens: 200, maxPasses: 1, captureOcr: true
})
```

`npm test` covers the grounding heuristics, the deterministic verdict, the JSON salvage and the
container-shape coercion; `npm run check -- --offline` additionally verifies the 20-document manifest,
the split/class coverage and the runner wiring.
