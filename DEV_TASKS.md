# Dev Task List — Local AI Test Bench

Live at: https://spuds0588.github.io/Local-AI-Test-Bench/

## Completed
- [x] Multi-engine side-by-side bench (Needle 2 WASM, Transformers.js, WebLLM, Chrome Built-in AI) — `index.html`
- [x] Wizard-style 3-step flow with smart model filtering by test mode / engine availability / readiness
- [x] Settings tab: display manager (hide/show models) + pre-download manager with live progress
- [x] Download-readiness persistence hardened against refresh/restart (cache reconciliation + resume affordance)
- [x] README, LICENSE, THIRD_PARTY_NOTICES, GitHub Pages CI workflow, vendored Needle 2 engine
- [x] **Vision capability** — 6 image-understanding models on a `Transformers.js (Vision)` engine (SmolVLM-256M/500M/2B, LFM2.5-VL-450M, Moondream2*, Phi-3.5-vision). The three smallest run on CPU/WASM; verified end-to-end through the real UI. (*Moondream2 is experimental — Transformers.js has no `moondream1` class yet.)
- [x] **Evaluation scoring** — keyword and tool-call grading (`✅ pass / ⚠️ partial / ❌ fail`), aggregate scoreboard, scores in the side-by-side table and CSV export; unit-tested against the shipped functions.
- [x] **Capability-based organisation** — `CAPABILITIES` registry (💬 chat / 🛠️ tool / 👁️ vision) drives a capability picker in step 1; the model picker groups by capability (active one selectable, others collapsed read-only previews with a *Test this instead* switch); Settings groups both lists by primary capability with per-row capability badges. Models outside the active capability can't be selected.
- [x] **Context-length sweep** — a fourth run shape runs one prompt padded to growing context sizes (2K–32K presets), one card per model per size, with a dedicated **Context Sweep** report, CSV/print wiring and `localStorage` persistence. Context-window guard skips (and reports) targets a model's window can't hold. `npm run check` covers the padding + guard helpers.
- [x] **Per-stage timings** — TTFT split out from decode, with prefill (prompt ~tok/s) and decode ~tok/s surfaced on the cards, summary table, history and CSV.
- [x] **Device-fit advisory** — self-reported cores/RAM/VRAM in Settings → This Device; models the reported hardware likely can't carry are greyed with a `⚠️ likely too heavy` note (advisory only — still selectable and runnable).
- [x] **OCR-anchored extraction** — deterministic label/value candidates are read straight from the OCR text, shown in every prompt, and re-applied after each patch pass. Printed labels cover English and German invoice vocabulary; label-free documents fall back to value shapes (money across US/EU separators, ISO/DMY/month-name dates, document ids, currency markers, header vendor, and a subtotal/tax/total triple from `a + b = c`). A high-confidence match is authoritative, so a tiny VLM cannot lose a decimal point the OCR saw; the trace records each override and the model's own score before anchoring. `extractOcrCandidates` / `extractGroundDraft` are unit-tested. Also fixes the loop's start state (`pending`, not `review`) so verify passes actually execute.
- [x] **Deterministic verdict** — five checklist items (required fields, math/schema checks, OCR grounding, ≥80% anchor coverage, OCR confidence ≥50%) approve a fully anchored extraction as **verified from OCR evidence** without waiting for the VLM to emit an audit; a model verdict is the fallback. This closes the case where a correct extraction could only ever end as "needs review" because SmolVLM-500M could not produce the 3-item audit JSON.
- [x] **10-document accuracy corpus** — committed, deterministic `fixtures/corpus/` with a generator (`tools/gen-extraction-corpus.py`), golden extractions and a one-click **Run 10-document corpus** bench. Covers 10 vendors/layouts, US/EU number formats, negative amounts, abbreviated/day-first dates, USD/EUR/GBP, two line-item tables, three label-free receipts and a skewed/low-contrast/speckled scan. Results (per-doc OCR confidence, model draft, final, anchored count) in `fixtures/corpus/RESULTS.md`; two consecutive full runs report overall and per-document final accuracy with the model's unaided draft scored separately.
- [x] **20-document corpus v2** — ten additional deterministic documents covering label-above-value layouts, decoy totals, Swiss/CHF separators, trailing-minus credits, locale-resolved ambiguous dates, a harder degraded scan, a four-amount label-free receipt, a wrapped line-item table, a no-currency document and French labels. Every document carries `split` (`regression`/`dev`/`heldout`) and `class`; table documents carry line-item goldens. Static checks enforce the split and class coverage. Measured 2026-12-01: deterministic/offline **99.3%** over 20 (19/20 ≥90%, 20/20 verified) versus **91.4%** at `HEAD`; live full harness **98.6%** on the hard ten, with the one shortfall at `16-hard-degraded` (85.7%, vendor carries scan-border noise). The model's unaided draft is **7.1%** over the eight hard documents that returned parseable JSON (two returned none); line items score 0 on the wrapped table and remain a separate, reported gap. Full table and raw export in `fixtures/corpus/RESULTS.md`.
- [x] **40-document corpus v4 + 100% deterministic layer** — twenty more deterministic documents: German/UK/Canadian/Spanish/Italian/Dutch/French layouts, credit notes with parenthesized negatives, tax-exempt and missing-subtotal arithmetic, stronger degraded scans, three more line-item tables (including `ITEM/QTY/PRICE/TOTAL`), space thousands separators and ambiguous-date locale resolution. New heuristics: degraded header cleanup, slash-heavy ids, candidate-aware grounding, unprinted tax/subtotal inference, decimal-separator recovery from `subtotal + tax`, space thousands, CAD and Spanish/Italian/Dutch aliases, and a deterministic line-item reader. Measured 2026-12-01: **100.0% over 40 documents (279/279 fields, 40/40 verified)** versus **95.0%** at `HEAD` (+5.0); browser OCR-only sweep **40/40 at 100%**; both line-item documents **100%**. First-shot on the newest ten held-out documents was **88.6%**, and on the v3 ten **97.1%**; the fixed layer then scored 100%. The 95% lower bound for 279/279 is 98.7%, so 99.9% is not yet statistically established. Details in `fixtures/corpus/RESULTS.md`.
- [x] **Source-quality gate + user-supplied document sets** — the extraction harness now stops when half or fewer required fields have OCR evidence, retries OCR once when confidence and coverage are both thin, caps verify passes on partial evidence, and never retries a field with no candidate. The thresholds are explained in `ocr-quality-gate.html` and unit-tested. The extraction panel accepts multiple PDFs/images, renders PDF pages locally with pdf.js, OCRs all pages (vision model sees page one), supports an optional filename → golden map, scores each file, and downloads the run as JSON. Calibration note: two synthetic degraded scans read at 60–62% OCR confidence yet score 100%, so confidence is a retry trigger, not a hard stop; coverage is the stop signal. Current corpus: raw 86.7% (96/109), gated 93.7% over 21 resolvable documents.
- [x] **Real-world corpus (23 public documents, 109 fields)** — two waves: CFPB mortgage disclosures and servicing, a HUD-1, a completed Form 1003, an ALTA title commitment and a grant deed, two DD-214s, four pay stubs, a W-2, UK/US/Canadian bank statements, an SSA award letter, and California/federal judgments, each with its own schema and provenance. Wave 1 went **28.8% → 90.2%** (50 fields); the twelve unseen documents in wave 2 went **37.4% → 83.5%**, for **86.7% mean / 96/109 fields (15/23 ≥90%, 19/23 verified)** overall. The synthetic 40 stayed at **100%** as a regression backtest. Remaining misses are mostly OCR (red ink, a low-quality redacted DD-214, a `4%` read as `49%`, a missing scan name). Tables in `fixtures/real/RESULTS.md`; the tuning history and the effort/accuracy limits are in [`history.md`](history.md).
- [x] **Offline extraction replay** — `tools/extraction-replay.mjs` captures Tesseract OCR once into `fixtures/corpus/captures.json`, then evaluates the shipped `EXTRACT_BLOCK` helpers against it with no browser or model. `npm run corpus:replay` / `corpus:baseline` measure the deterministic layer in seconds; the same tool produces the per-field JSON used by the results tables.
- [x] **Grounding v2** — next-line label/value pairing, decoy-total exclusion, French aliases, CHF and Swiss apostrophe separators, trailing-minus credits, a math-inferred lost total sign, locale-aware ambiguous dates (USD month-first, EUR/GBP/CHF day-first), four-digit EU amounts, and unknown-key pruning before validation. The deterministic verdict's coverage and OCR-confidence gates are now configurable for calibration.
- [x] **Browser lab + OCR-only sweep** — `window.__extractionLab` (`run`, `ocrOnly`, `status`, `last`, `download`, `abort`) drives the corpus without wizard clicks; the **⚡ OCR-only sweep** finishes all twenty documents in seconds and the **⬇️ Run JSON** export carries per-field results. The full harness reports OCR-only, model-draft and final scores separately.
- [x] **Document extraction harness** — fifth run shape: Tesseract OCR baseline, VLM JSON draft, deterministic validation (schema + subtotal/tax/total), checklist-audited targeted patch passes, an approval gate that refuses thin audits and failed checks, patch-cycle detection by draft hash and a 1–3 pass cap. Field-level golden scoring, full per-model trace, history/CSV wiring and `npm test` coverage of the loop helpers.

## Backlog (priority order)

### 1. Agentic harness mode (next big feature)
- [ ] Promote "Agentic" to a first-class capability in `CAPABILITIES` (the registry is already built for this — one entry + tags)
- [ ] Single tool schema defined once; mock runtime executes tool calls and feeds results back
- [ ] Multi-turn loop (configurable N steps): model emits tool call → harness executes → result appended → repeat until conclusion or step cap
- [ ] Needle 2 / FunctionGemma use native structured tool calls; chat models parse strict-JSON output
- [ ] Score the *sequence* of calls + final answer against expected traces (more meaningful than single-turn accuracy)
- [ ] Render the step-by-step trace per model in the results card (call → result → next call)

### 2. Document extraction improvements
- [ ] Extraction input coverage: multi-page PDFs and phone-photo perspective correction
- [ ] Expand the label aliases beyond invoices/receipts (purchase orders, statements, delivery notes) and add a field-alias editor in Settings
- [ ] Use per-word OCR confidence (not just the document average) to decide when a degraded vendor/total candidate should stay advisory so the model can correct it
- [ ] Use OCR word boxes to snap a candidate value to the label's right-hand column instead of the next number on the line
- [ ] Optional OCR alternatives (TrOCR / doc-specific ONNX) to compare baselines, not just VLMs
- [ ] Show patched field bounding boxes over the source image using OCR word boxes

### 3. Expand model coverage
- [ ] Add LFM2.5-230M ONNX (`onnx-community/LFM2.5-230M-ONNX` — verify exists; fallback: 350M only)
- [ ] Add Qwen2.5-1.5B ONNX (currently WebLLM-only) if a working onnx-community repo exists
- [ ] Consider SmolLM2-1.7B ONNX once onnx-community publishes it (currently WebLLM-only)
- [ ] Verify Gemma-2-2B ONNX variant feasibility
- [ ] Find a supported browser VLM > 2B (SmolVLM-Instruct 2B / Phi-3.5-vision) and confirm a WebGPU run end-to-end

### 4. Validate WebGPU path end-to-end
- [ ] Actually run WebLLM models (Qwen3-0.6B, Gemma-3-1B, SmolLM2-1.7B) through the bench
- [ ] Confirm WebGPU device detection chips are accurate and inference produces output
- [ ] Check WebLLM model-library shards reconcile correctly in `reconcileCacheReadiness()`

### 5. CI / tooling cleanup
- [ ] Bump `actions/checkout`, `actions/configure-pages`, `actions/deploy-pages`, `actions/upload-artifact` to Node 24-compatible versions to clear the deprecation warnings

### 6. Bench polish & verification
- [ ] Add cold-run vs warm-run comparison (first load vs cached weights) to the results table
- [ ] Track and display memory footprint (`navigator.deviceMemory`, rough WASM/WebGPU heap)
- [ ] Verify CSV/PDF export correctness with multi-iteration + multi-model batches
- [ ] Test conversational (multi-turn) mode with tool-calling models end-to-end
- [ ] Add a `?cap=vision&models=...` deep-link so hosted runs are shareable
